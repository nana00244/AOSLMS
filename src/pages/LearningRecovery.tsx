import { useState, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ClipboardList, Users, UserRound, CalendarCheck, RefreshCw, Send } from 'lucide-react';
import { Button, Field, PageHeader } from '../components/ui';
import { canTeach } from '../backendAccess';
import { today, type User, type Student } from '../data';
import { useStore } from '../store';
import type { PlanRecord } from '../studyApi';
import type { HubSnapshot } from '../learningHub/types';
import { EvidenceHistory, SyncPanel } from '../recovery/Evidence';
import { useRecovery } from '../recovery/useRecovery';
import { displayHubLevel, compareHubLevels } from '../learningHub/displayOrder';
import {
  lessonDraft,
  skills,
  skillById,
  title,
  prerequisite,
  type Skill,
} from '../recovery/content';
import {
  evidenceKey,
  exposures,
  validResult,
  effectivePlans,
  isIntervention,
  latestEvidence,
  suggestGroups,
  addDays,
  pendingPractice,
  nextStep,
  percentage,
  type Evidence,
} from '../recovery/model';
import { Criteria } from '../recovery/Criteria';
import { Worksheet, Score, ScoreForm } from '../recovery/Worksheet';
import { Groups, FollowUp } from '../recovery/Interventions';
import '../recovery/recovery.css';

const tabs = [
  ['Diagnostic', ClipboardList],
  ['Learner profiles', UserRound],
  ['Groups', Users],
  ['Follow-up', CalendarCheck],
] as const;
type Tab = (typeof tabs)[number][0];
const subjects = Array.from(new Set(skills.map((s) => s.subject))).sort((a, b) =>
  a === 'Mathematics' ? -1 : b === 'Mathematics' ? 1 : a.localeCompare(b),
);
const errorMessage = (err: unknown) =>
  err instanceof Error
    ? err.message
    : 'Could not save changes. Refresh to confirm the latest records.';

export function LearningRecovery() {
  const { user } = useStore();
  if (!user?.active || !['Teacher', 'Administrator'].includes(user.role))
    return <p>Only teaching staff can view recovery plans.</p>;
  return <Centre key={user.id} user={user} />;
}

function Centre({ user }: { user: User }) {
  const { data, allowedClasses, notify } = useStore();
  const [params] = useSearchParams();
  const target = data.students.find(
    (s) =>
      s.id === params.get('student') && s.status === 'Active' && allowedClasses.includes(s.classId),
  );
  const [room, setRoom] = useState(target?.classId ?? '');
  const [course, setCourse] = useState(params.get('subject') ?? '');
  const recovery = useRecovery(user, data.students, data.settings.year);
  const { loading, plans, persist, hub } = recovery;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const classId = allowedClasses.includes(room) ? room : allowedClasses[0];
  const options = subjects.filter(
    (s) => user.role === 'Administrator' || canTeach(user, classId, s),
  );
  const subject = options.includes(course) ? course : options[0];
  const students = useMemo(
    () =>
      data.students
        .filter((s) => s.classId === classId && s.status === 'Active')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [classId, data.students],
  );
  async function run(task: () => Promise<string>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      notify(await task());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="lr">
      <PageHeader
        eyebrow="Teaching & learning"
        title="Learning recovery"
        description="Find a skill to revisit, plan small-group teaching and check what learners remember."
        actions={
          <Button variant="secondary" disabled={busy || loading} onClick={recovery.refresh}>
            <RefreshCw size={16} /> Refresh
          </Button>
        }
      />
      <SyncPanel {...{ user, recovery, run }} students={data.students} />
      {recovery.message && <p role="alert">{recovery.message}</p>}
      {error && (
        <div className="lr-error" role="alert">
          {error}
        </div>
      )}
      {loading ? (
        <p role="status">Checking plans and Learning Hub results…</p>
      ) : !hub ? (
        !recovery.message && (
          <p role="alert">
            Connect and refresh Learning recovery once to download your assigned classes and
            evidence on this device. Unsent work is retained.
          </p>
        )
      ) : params.has('student') && !target ? (
        <p role="alert">
          This learner is no longer active in an assigned class.{' '}
          <Link to="/learner-profile">Choose a learner</Link>
        </p>
      ) : !classId ? (
        <p>No classes have been assigned.</p>
      ) : (
        <fieldset className="lr-workspace" disabled={busy} aria-busy={busy}>
          <div className="lr-filters">
            <Field label="Class">
              <select
                value={classId}
                onChange={(e) => {
                  setRoom(e.target.value);
                  setError('');
                }}
              >
                {allowedClasses.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Subject">
              <select
                value={subject ?? ''}
                onChange={(e) => {
                  setCourse(e.target.value);
                  setError('');
                }}
              >
                {options.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <span>{students.length} active learners</span>
          </div>
          {!subject ? (
            <p>No Learning Hub subject is available for this class assignment.</p>
          ) : !students.length ? (
            <p>No active learners in this class.</p>
          ) : (
            hub && (
              <Workspace
                key={JSON.stringify([classId, subject])}
                {...{ classId, subject, students, hub, run, persist }}
                pendingEvidence={recovery.queue.some(
                  (c) => c.plan?.classId === classId && c.plan.subject === subject,
                )}
                reviewer={user.name}
                records={plans.filter(
                  (r) =>
                    r.classId === classId &&
                    r.subject === subject &&
                    students.some((s) => s.id === r.studentId),
                )}
                queuedPractice={recovery.queue.flatMap((c) => (c.practice ? [c.practice.id] : []))}
                onAssign={(studentIds, skill, dueDate) =>
                  recovery.assign(classId, studentIds, skill.id, dueDate)
                }
              />
            )
          )}
        </fieldset>
      )}
      {busy && (
        <div className="lr-saving" role="status">
          Saving…
        </div>
      )}
    </div>
  );
}

type WorkspaceProps = {
  pendingEvidence: boolean;
  classId: string;
  subject: string;
  students: Student[];
  hub: Pick<HubSnapshot, 'attempts' | 'assignments'>;
  queuedPractice: string[];
  reviewer: string;
  records: PlanRecord[];
  run: (task: () => Promise<string>) => Promise<void>;
  persist: (records: PlanRecord[], reason?: string) => Promise<void>;
  onAssign: (ids: string[], skill: Skill, due: string) => Promise<void>;
};
function Workspace({
  pendingEvidence,
  classId,
  subject,
  students,
  hub,
  reviewer,
  records,
  run,
  persist,
  onAssign,
  queuedPractice,
}: WorkspaceProps) {
  const available = useMemo(() => skills.filter((s) => s.subject === subject), [subject]);
  const [params] = useSearchParams();
  const target = students.find((s) => s.id === params.get('student'));
  const initial = target && available.find((s) => s.id === params.get('skill'));
  const [tab, setTab] = useState<Tab>(
    initial && params.get('tab') === 'groups'
      ? 'Groups'
      : initial && params.get('tab') === 'follow-up'
        ? 'Follow-up'
        : 'Diagnostic',
  );
  const [selected, setSelected] = useState(target?.id ?? students[0].id);
  const student = students.find((s) => s.id === selected) ?? students[0];
  const [search, setSearch] = useState('');
  const levels = Array.from(new Set(available.map((s) => s.level))).sort(compareHubLevels);
  const [level, setLevel] = useState(() => {
    if (initial) return initial.level;
    const year = Number(classId.match(/\d+/)?.[0]) + (/JHS/i.test(classId) ? 6 : 0);
    return levels.find((l) => Number(l.match(/\d+/)?.[0]) === year) ?? levels.at(-1)!;
  });
  const options = available.filter(
    (s) =>
      s.level === level &&
      (title(s) + ' ' + s.strand + ' ' + (s.objective || ''))
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  const [skillId, setSkillId] = useState(initial?.id ?? '');
  const skill = options.find((s) => s.id === skillId) ?? options[0];
  const [variant, changeVariant] = useState('');
  const identity = student.id + '~' + skill?.id;
  const seen = exposures(records, student.id, skill?.id ?? '');
  const alternate = variant === identity;
  const plans = effectivePlans(records).filter(isIntervention);
  const latest = latestEvidence(students, subject, hub.attempts, records);
  const groups = suggestGroups(latest, plans);
  const focusGroup =
    initial &&
    target &&
    groups.find(
      (g) => g.skill.id === initial.id && g.students.some((s) => s.studentId === target.id),
    );
  if (focusGroup) groups.unshift(...groups.splice(groups.indexOf(focusGroup), 1));
  const focusPlan =
    initial &&
    target &&
    plans.find(
      (p) =>
        p.id === params.get('plan') &&
        p.studentId === target.id &&
        p.document.skillId === initial.id,
    );
  const due = plans.filter((p) => {
    const step = nextStep(p.document);
    return step.stage !== 'Complete' && step.date <= today();
  });
  const name = (id: string) => students.find((s) => s.id === id)?.name ?? '';
  const check = (target: Skill, id: string) => {
    setSelected(id);
    setSearch('');
    setLevel(target.level);
    setSkillId(target.id);
    setTab('Diagnostic');
  };
  const studentSelector = (
    <Field label="Learner">
      <select value={student.id} onChange={(e) => setSelected(e.target.value)}>
        {students.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </Field>
  );
  const classAssignments = hub.assignments.filter((a) => a.classId === classId);
  const practice = (s: Skill, id: string, dueDate = addDays(today(), 3)) =>
    s.paperOnly ? (
      <small>Teacher-led practice · Use the printable sheet or a classroom demonstration.</small>
    ) : (
      <Practice
        key={s.id + id}
        {...{ run, subject, dueDate }}
        name={name(id)}
        queued={classAssignments.some(
          (a) => queuedPractice.includes(a.id) && a.lessonId === s.id && a.studentIds.includes(id),
        )}
        pending={pendingPractice(classAssignments, hub.attempts, id, s.id, today())?.dueDate}
        onAssign={(date) => onAssign([id], s, date)}
      />
    );
  const current = skill && latest.get(evidenceKey(student.id, skill.id));
  const profile = [...latest.values()]
    .filter((r) => r.studentId === student.id)
    .sort((a, b) => percentage(a) - percentage(b));
  return (
    <>
      <nav className="lr-tabs" aria-label="Learning recovery">
        {tabs.map(([label, Icon]) => (
          <button
            key={label}
            type="button"
            aria-pressed={tab === label}
            onClick={() => setTab(label)}
          >
            <Icon size={17} />
            {label}
            {label === 'Groups' && <span>{groups.length}</span>}
            {label === 'Follow-up' && <span>{due.length}</span>}
          </button>
        ))}
      </nav>
      <Link to={'/learner-profile?student=' + encodeURIComponent(student.id)}>
        View {student.name}’s unified profile
      </Link>
      {tab === 'Diagnostic' && (
        <div className="lr-columns">
          <section className="lr-panel lr-stack">
            <header>
              <h2>Choose a curriculum skill</h2>
              <p>Use the class level or step back to an earlier skill.</p>
            </header>
            <div className="lr-fields">
              <Field label="Level">
                <select
                  value={level}
                  onChange={(e) => {
                    setLevel(e.target.value);
                    setSearch('');
                  }}
                >
                  {levels.map((l) => (
                    <option key={l} value={l}>
                      {displayHubLevel(l)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Search indicators">
                <input
                  type="search"
                  value={search}
                  placeholder="Topic or code"
                  onChange={(e) => setSearch(e.target.value)}
                />
              </Field>
            </div>
            {skill ? (
              <>
                <Field label={'Indicator · ' + options.length + ' available'}>
                  <select value={skill.id} onChange={(e) => setSkillId(e.target.value)}>
                    {options.map((s) => (
                      <option key={s.id} value={s.id}>
                        {title(s)}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="lr-focus">
                  <small>
                    {skill.strand} · {skill.code}
                  </small>
                  <h3>{skill.sub_strand}</h3>
                  <p>{skill.objective}</p>
                  {skill.paperOnly ? (
                    <>
                      <p>
                        Teacher-marked activity · Review for local language and classroom
                        suitability before use.
                      </p>
                      <a href={skill.sourceNotes?.[0]} target="_blank" rel="noreferrer">
                        NaCCA curriculum · PDF page {skill.source_page}
                      </a>
                      <details>
                        <summary>Teaching guidance and differentiation</summary>
                        <p className="lr-lesson">{lessonDraft(skill)}</p>
                      </details>
                    </>
                  ) : (
                    <Link to={'/learning-hub?lesson=' + encodeURIComponent(skill.id)}>
                      Open lesson in Learning Hub
                    </Link>
                  )}
                </div>
                <Worksheet
                  key={identity}
                  seen={seen}
                  alternate={alternate}
                  changeForm={(v) => changeVariant(v ? identity : '')}
                  {...{ skill, classId }}
                  stage="Diagnostic"
                />
              </>
            ) : (
              <p>No indicators match. Try a shorter search or another level.</p>
            )}
          </section>
          <section className="lr-panel lr-stack">
            <header>
              <h2>Check understanding</h2>
              <p>
                Use an independent worksheet or assign digital practice. Refresh after learners
                submit in Learning Hub.
              </p>
            </header>
            {studentSelector}
            {skill && (
              <>
                <Score result={current} />
                <Criteria
                  key={identity}
                  {...{ student, skill, records }}
                  save={async (p) => {
                    await persist([p]);
                  }}
                />
                <Prerequisite {...{ skill, latest, check }} id={student.id} />
                <div className="lr-rule" />
                <h3>Record a worksheet</h3>
                <ScoreForm
                  key={identity + alternate + current?.recordedAt}
                  {...{ seen, alternate }}
                  skill={skill}
                  stage="Diagnostic"
                  onSave={(result) =>
                    run(async () => {
                      if (
                        records.some((p) => {
                          const r = p.document.result;
                          return (
                            p.studentId === student.id &&
                            p.document.skillId === skill.id &&
                            validResult(r) &&
                            r.date === result.date &&
                            r.correct === result.correct &&
                            r.total === result.total
                          );
                        }) &&
                        !window.confirm(
                          'A matching score is already recorded for this learner, indicator and date. Save a separate worksheet attempt?',
                        )
                      )
                        return 'Existing assessment kept.';
                      await persist([
                        {
                          id: crypto.randomUUID(),
                          studentId: student.id,
                          classId,
                          subject,
                          document: { kind: 'check', skillId: skill.id, result },
                        },
                      ]);
                      return 'Diagnostic saved for ' + student.name;
                    })
                  }
                />
                <div className="lr-rule" />
                {practice(skill, student.id)}
              </>
            )}
          </section>
        </div>
      )}
      {tab === 'Learner profiles' && (
        <section className="lr-panel lr-stack">
          <div className="lr-between">
            <header>
              <h2>Individual skill profile</h2>
              <p>
                Latest available check per indicator, including recent Learning Hub results. An
                unchecked skill has no score.
              </p>
            </header>
            {studentSelector}
          </div>
          <EvidenceHistory key={student.id} {...{ records, student, run, persist }} />
          {!profile.length && (
            <p>
              No results for {student.name} in {subject} yet.
            </p>
          )}
          {profile.map((result) => {
            const target = skillById.get(result.skillId)!;
            return (
              <article key={result.skillId} className="lr-row">
                <div className="lr-between">
                  <div>
                    <h3>{title(target)}</h3>
                    <p>{target.objective}</p>
                  </div>
                  <Score result={result} />
                </div>
                <div className="lr-between">
                  <Prerequisite skill={target} latest={latest} check={check} id={student.id} />
                  <Button variant="secondary" onClick={() => check(target, student.id)}>
                    Check skill
                  </Button>
                </div>
              </article>
            );
          })}
          <Button variant="secondary" onClick={() => setTab('Diagnostic')}>
            Choose another diagnostic
          </Button>
        </section>
      )}
      {tab === 'Groups' && (
        <Groups
          focusGroup={focusGroup}
          {...{ plans, groups, name, run, persist, classId, reviewer, latest, check }}
          onSaved={() => setTab('Follow-up')}
        />
      )}
      {tab === 'Follow-up' && (
        <FollowUp
          provisional={pendingEvidence}
          focusPlan={focusPlan?.id}
          {...{ plans, records, name, run, persist, practice, classId, subject }}
          initialSearch={initial ? target?.name : undefined}
        />
      )}
    </>
  );
}

type Check = (skill: Skill, id: string) => void;
function Prerequisite({
  skill,
  id,
  latest,
  check,
}: {
  skill: Skill;
  id: string;
  latest: Map<string, Evidence>;
  check: Check;
}) {
  const previous = prerequisite(skill);
  if (!previous) return <small>No earlier skill mapped for this indicator.</small>;
  const result = latest.get(evidenceKey(id, previous.skill.id));
  return (
    <div className="lr-prior">
      <small>
        {previous.linked ? 'Suggested prerequisite' : 'Related earlier skill'} ·{' '}
        {result
          ? (percentage(result) < 80 ? 'Review needed' : 'On track') +
            ' (' +
            percentage(result) +
            '%)'
          : 'Unchecked'}
      </small>
      <button type="button" onClick={() => check(previous.skill, id)}>
        {title(previous.skill)}
      </button>
    </div>
  );
}

function Practice({
  run,
  name,
  pending,
  queued,
  onAssign,
  dueDate,
}: {
  run: WorkspaceProps['run'];
  name: string;
  subject: string;
  pending?: string;
  queued: boolean;
  dueDate: string;
  onAssign: (date: string) => Promise<void>;
}) {
  if (pending)
    return (
      <p>
        {queued ? 'Practice waiting to sync for' : 'Practice already assigned to'} {name} · due{' '}
        {pending}
      </p>
    );
  return (
    <form
      className="lr-fields"
      onSubmit={(e) => {
        e.preventDefault();
        const date = String(new FormData(e.currentTarget).get('due'));
        run(async () => {
          await onAssign(date);
          return 'Practice saved for ' + name;
        });
      }}
    >
      <Field label="Practice due">
        <input
          type="date"
          name="due"
          min={today()}
          defaultValue={dueDate < today() ? today() : dueDate}
          required
        />
      </Field>
      <Button type="submit" variant="secondary">
        <Send size={16} /> Assign practice
      </Button>
    </form>
  );
}
