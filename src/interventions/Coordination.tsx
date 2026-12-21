import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, Field } from '../components/ui';
import { today, type Student } from '../data';
import { useStore } from '../store';
import { profileAccess } from '../learnerProfile/permissions';
import { queueDecision } from '../recovery/offline';
import { nextSchoolDay, schoolDay, addDays, skillLabels } from '../recovery/outcomes';
import {
  decisionSchema,
  routes,
  ageLimit,
  approach,
  type Coverage,
  type Decision,
} from './decisions';
import type { Action } from './model';
import './coordination.css';

export function DecisionHistory({ rows }: { rows: Decision[] }) {
  const { data, user } = useStore();
  if (!rows.length) return null;
  return (
    <details className="coord-history">
      <summary>Decision history · {rows.length}</summary>
      {rows.map((p) => {
        const d = p.document;
        return (
          <p key={p.id}>
            <strong>
              {skillLabels.get(d.skillId)?.code} · {d.route}
            </strong>{' '}
            ·{' '}
            {d.ownerId === user?.id
              ? 'You'
              : (data.users.find((u) => u.id === d.ownerId)?.name ?? 'Assigned staff')}{' '}
            · {d.start} · Review {d.review}
            <br />
            {d.reason}
          </p>
        );
      })}
    </details>
  );
}

type Target = {
  student: Student;
  subject: string;
  skillId: string;
  purpose: 'Gap' | 'Baseline' | 'Handover';
  previous?: Decision;
  current?: Decision;
  evidenceAt?: string;
  failed?: boolean;
  ownerId?: string;
};
export function Schedule({
  student,
  subject,
  skillId,
  purpose,
  previous,
  current,
  evidenceAt,
  failed,
  ownerId,
}: Target) {
  const { data, user } = useStore();
  const { settings } = data;
  const [open, setOpen] = useState(false);
  const [busy, lock] = useState(false);
  const [notice, say] = useState('');
  if (!user) return null;
  const staff = user;
  const handover = purpose === 'Handover';
  const eligible = [
    ...(handover ? [] : [staff]),
    ...(staff.role === 'Administrator'
      ? data.users.filter((u) => u.role === 'Teacher' && profileAccess(u, student.classId, subject))
      : []),
  ];
  const d = current?.document;
  const baseline = purpose === 'Baseline';
  const start = nextSchoolDay(today(), settings);
  const owner = d?.ownerId ?? ownerId;
  const ownerName = owner === staff.id ? 'You' : data.users.find((u) => u.id === owner)?.name;
  const suggestion = failed ? approach(subject, skillLabels.get(skillId)?.sub_strand ?? '') : '';
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (key: string) => String(form.get(key) ?? '').trim();
    if (
      !schoolDay(get('start'), settings) ||
      get('start') < today() ||
      !schoolDay(get('review'), settings) ||
      get('review') < get('start')
    )
      return say('Choose school days from today, with review on or after the start.');
    const doc = decisionSchema.safeParse({
      kind: 'decision',
      purpose,
      skillId,
      year: settings.year,
      term: settings.term,
      ownerId: get('owner'),
      route: handover ? 'Transfer support' : baseline ? 'Baseline check' : get('route'),
      start: get('start'),
      review: get('review'),
      reason: get('reason'),
      previousId: previous?.id,
      evidenceAt,
    });
    if (!doc.success) return say('Enter a decision and a reason of at least three characters.');
    lock(true);
    try {
      await queueDecision(staff, {
        id: crypto.randomUUID(),
        studentId: student.id,
        classId: student.classId,
        subject,
        document: doc.data,
      });
      say('Saved on this device. Check pending work for sync status.');
      setOpen(false);
    } catch (error) {
      say(error instanceof Error ? error.message : 'Could not save. Try again.');
    } finally {
      lock(false);
    }
  }
  return (
    <div className="coord">
      {owner && <strong>Owner · {ownerName ?? 'Assigned staff'}</strong>}
      {d && (
        <span>
          {d.route} · Start {d.start} · Review {d.review} · {d.reason}
        </span>
      )}
      {failed && !d && (
        <p>Consider another approach. {suggestion} Review the plan or refer to the headteacher.</p>
      )}
      {handover && !eligible.length && (
        <small>
          Assign an active teacher to this class and subject in Users & access before approving the
          handover.
        </small>
      )}
      <button
        disabled={!eligible.length}
        className="coord-toggle"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          say('');
        }}
      >
        {open
          ? 'Cancel'
          : handover
            ? d
              ? 'Change handover'
              : 'Assign new teacher'
            : d
              ? 'Revise decision'
              : baseline
                ? 'Schedule baseline'
                : 'Record decision'}
      </button>
      {open && (
        <form className="coord-fields" onSubmit={save}>
          <Field label="Responsible staff">
            <select
              name="owner"
              defaultValue={eligible.some((t) => t.id === owner) ? owner : staff.id}
            >
              {eligible.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
          {!baseline && !handover && (
            <Field label="Support route">
              <select
                name="route"
                defaultValue={d?.route ?? (failed ? 'Alternative strategy' : 'Individual lesson')}
              >
                {routes
                  .filter((r) => r !== 'Baseline check')
                  .map((r) => (
                    <option key={r}>{r}</option>
                  ))}
              </select>
            </Field>
          )}
          <Field label={baseline ? 'Diagnostic date' : 'Support starts'}>
            <input name="start" type="date" required min={today()} defaultValue={start} />
          </Field>
          <Field label="Review date">
            <input
              name="review"
              type="date"
              required
              min={today()}
              defaultValue={nextSchoolDay(addDays(start, 7), settings)}
            />
          </Field>
          <Field label="Reason and next step">
            <textarea
              name="reason"
              rows={3}
              minLength={3}
              maxLength={500}
              required
              defaultValue={
                baseline ? 'Check this indicator individually before planning support.' : suggestion
              }
            />
          </Field>
          <Button type="submit" disabled={busy}>
            {handover ? 'Approve handover' : 'Approve decision'}
          </Button>
        </form>
      )}
      {notice && <span role="status">{notice}</span>}
    </div>
  );
}
export function GapDecision({ action: a }: { action: Action }) {
  if (!a.skillId || !a.categories.includes('gap')) return null;
  return (
    <div className="coord-gap">
      {a.needsDecision && <strong className="iv-urgent">Decision needed</strong>}
      <Schedule
        key={a.history?.[0]?.id ?? a.event}
        student={a.student}
        subject={a.subject}
        skillId={a.skillId}
        purpose="Gap"
        current={a.decision}
        previous={a.history?.[0]}
        evidenceAt={a.evidenceAt}
        ownerId={a.ownerId}
        failed={a.categories.includes('review')}
      />
      <DecisionHistory rows={a.history ?? []} />
    </div>
  );
}
export function CoveragePanel({ rows }: { rows: Coverage[] }) {
  const [room, setRoom] = useState(''),
    [subject, setSubject] = useState(''),
    [status, filter] = useState('Check needed'),
    [search, find] = useState('');
  const [limit, more] = useState(20);
  const missing = (r: Coverage) => r.state === 'Unassessed' || r.state === 'Stale';
  const scope = rows.filter(
    (r) =>
      (!room || r.student.classId === room) &&
      (!subject || r.subject === subject) &&
      [r.student.name, r.student.id, skillLabels.get(r.skillId)?.code].some((v) =>
        v?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  const selected = scope
    .filter((r) => !status || (status === 'Check needed' ? missing(r) : r.state === status))
    .sort(
      (a, b) =>
        Number(!!b.decision) - Number(!!a.decision) ||
        b.student.enrolled?.localeCompare(a.student.enrolled ?? '') ||
        a.student.name.localeCompare(b.student.name),
    );
  const options = (values: string[]) =>
    [...new Set(values)].sort().map((t) => <option key={t}>{t}</option>);
  const fresh = scope.filter((r) => !missing(r)).length;
  return (
    <details className="coord-panel">
      <summary>Assessment coverage · {rows.filter(missing).length} checks needed</summary>
      <p>
        Start with new learners and indicators marked taught this term. Other subjects show one
        suggested baseline per learner. Evidence before enrolment, the term start or teaching date,
        or older than {ageLimit} days, needs a fresh check. Missing results never count as zero.
      </p>
      <div className="coord-fields">
        <Field label="Coverage class">
          <select value={room} onChange={(e) => setRoom(e.target.value)}>
            <option value="">All classes</option>
            {options(rows.map((r) => r.student.classId))}
          </select>
        </Field>
        <Field label="Coverage subject">
          <select value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">All subjects</option>
            {options(rows.map((r) => r.subject))}
          </select>
        </Field>
        <Field label="Evidence status">
          <select value={status} onChange={(e) => filter(e.target.value)}>
            <option value="">All evidence</option>
            {options(['Check needed', 'Unassessed', 'Stale', 'Needs support', 'On track'])}
          </select>
        </Field>
        <Field label="Learner or indicator">
          <input type="search" value={search} onChange={(e) => find(e.target.value)} />
        </Field>
      </div>
      <p>
        {new Set(scope.map((r) => r.student.id)).size} learners · {fresh} of {scope.length} checks
        current · {scope.filter((r) => r.state === 'Unassessed').length} unassessed ·{' '}
        {scope.filter((r) => r.state === 'Stale').length} stale
      </p>
      {!selected.length && (
        <p>
          No matching checks. Confirm the class level, subject assignments and teaching records.
        </p>
      )}
      {selected.slice(0, limit).map((r) => {
        const skill = skillLabels.get(r.skillId)!;
        const url = new URLSearchParams({
          student: r.student.id,
          skill: r.skillId,
          subject: r.subject,
        });
        return (
          <div key={r.student.id + r.skillId} className="coord-item">
            <div>
              <strong>
                {r.student.name} · {r.student.classId}
              </strong>
              <p>
                {r.subject} · {skill.code} · {skill.sub_strand}
              </p>
              <small>
                {r.source} {r.taught} · {r.state}
                {r.last ? ' · Last checked ' + r.last : ''}
              </small>
            </div>
            <Link to={'/learning-recovery?' + url}>Open diagnostic</Link>
            {missing(r) && (
              <Schedule
                key={r.previous?.id ?? r.skillId}
                student={r.student}
                subject={r.subject}
                skillId={r.skillId}
                purpose="Baseline"
                current={r.decision}
                previous={r.previous}
                evidenceAt={r.recordedAt}
              />
            )}
          </div>
        );
      })}
      {selected.length > limit && (
        <Button onClick={() => more(limit + 20)}>Show more checks</Button>
      )}
    </details>
  );
}
