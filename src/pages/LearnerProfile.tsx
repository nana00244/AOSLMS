import { Handover } from '../learnerProfile/Handover';
import { DecisionHistory } from '../interventions/Coordination';
import type { Decision } from '../interventions/decisions';
import { PendingEvidence } from '../recovery/PendingEvidence';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, RefreshCw, BookOpen, ClipboardList, Users, GraduationCap } from 'lucide-react';
import { useStore } from '../store';
import { Button, Field, PageHeader } from '../components/ui';
import { classSubjects, today, type Student, type User } from '../data';
import { isAccessDenied } from '../backend';
import { profileAccess, visibleRecord } from '../learnerProfile/permissions';
import { skillById, skills, title } from '../recovery/content';
import { Skills } from '../learnerProfile/Skills';
import { Assessments } from '../learnerProfile/Assessments';
import { Family } from '../learnerProfile/Family';
import { skillSummary } from '../learnerProfile/skillsModel';
import { combineFamily, type FamilyEntry } from '../learnerProfile/familyModel';
import {
  cacheProfile,
  clearProfile,
  fetchProfile,
  pendingFamily,
  queueFamily,
  readProfile,
  syncFamily,
  type EvidenceSet,
} from '../learnerProfile/api';
import '../learnerProfile/profile.css';

const tabs = [
  ['Skills & support', BookOpen],
  ['Assessments', ClipboardList],
  ['BECE', GraduationCap],
  ['Family', Users],
] as const;
export default function LearnerProfile() {
  const { user, data, allowedClasses } = useStore();
  const [params, navigate] = useSearchParams();
  if (!user?.active || !['Administrator', 'Teacher'].includes(user.role))
    return <p>Teaching staff access required.</p>;
  const roster = data.students.filter(
    (s) => allowedClasses.includes(s.classId) && profileAccess(user, s.classId),
  );
  const target = roster.find((s) => s.id === params.get('student'));
  const room =
    target?.classId ??
    allowedClasses.find((c) => c === params.get('class')) ??
    roster.find((s) => s.status === 'Active')?.classId ??
    allowedClasses[0];
  const choices = roster
    .filter((s) => s.classId === room)
    .sort(
      (a, b) =>
        Number(b.status === 'Active') - Number(a.status === 'Active') ||
        a.name.localeCompare(b.name),
    );
  const student = params.has('student') ? target : choices[0];
  return (
    <div className="lp-page">
      <PageHeader
        title="Learner profile"
        actions={
          <Link className="btn btn-secondary" to="/interventions">
            Intervention dashboard
          </Link>
        }
        description={
          'Learning evidence, support and family participation · ' +
          data.settings.year +
          ' · Term ' +
          data.settings.term
        }
      />
      <div className="lp-select">
        <Field label="Class">
          <select value={room ?? ''} onChange={(e) => navigate({ class: e.target.value })}>
            {allowedClasses.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Learner">
          <select value={student?.id ?? ''} onChange={(e) => navigate({ student: e.target.value })}>
            {!student && <option value="">Choose a learner</option>}
            {choices.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.id}
                {s.status !== 'Active' ? ' · ' + s.status : ''}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {student ? (
        <Profile
          key={JSON.stringify([
            user.id,
            user.role,
            student.id,
            student.classId,
            params.toString(),
            user.classAllowedSubjects?.[student.classId],
            data.settings.year,
          ])}
          student={student}
          user={user}
        />
      ) : (
        <p role="status">
          {params.has('student')
            ? 'This profile is unavailable. Choose a learner in a class you manage.'
            : 'No accessible learners in this class.'}
        </p>
      )}
    </div>
  );
}
function Profile({ student, user }: { student: Student; user: User }) {
  const [params] = useSearchParams();
  const { data, connected, workspaceRevision } = useStore();
  const { classId, id } = student;
  const { year } = data.settings;
  const teacher = user.role === 'Teacher';
  const key = JSON.stringify([
    'learner',
    user.id,
    id,
    classId,
    user.role,
    user.classAllowedSubjects?.[classId],
    year,
  ]);
  const [snapshot, show] = useState<EvidenceSet>();
  const [pending, setPending] = useState<FamilyEntry[]>([]);
  const [loading, busy] = useState(true);
  const [problem, fail] = useState('');
  const [blocked, block] = useState(false);
  const [refresh, reload] = useState(0);
  const initialSkill = skillById.get(params.get('skill') ?? '');
  const [choice, select] = useState(
    initialSkill && profileAccess(user, classId, initialSkill.subject) ? initialSkill.id : '',
  );
  const [tab, go] = useState(params.get('tab') === 'family' ? 3 : 0);
  const [activity, setActivity] = useState(params.get('activity') ?? '');
  const [familyFocus, link] = useState<string>();
  const allowed = (subject: string) => profileAccess(user, classId, subject);
  const visible = (entry: { studentId: string; classId: string; subject: string }) =>
    visibleRecord(user, id, classId, entry);
  useEffect(() => {
    let active = true;
    async function update() {
      busy(true);
      fail('');
      const local = await pendingFamily(user.id).catch(() => []);
      if (!active) return;
      setPending(local);
      try {
        if (!connected) throw Error('Offline');
        const current = await fetchProfile(user.id, id, classId);
        if (!active) return;
        block(false);
        show(current);
        await cacheProfile(key, current).catch(() => {
          if (active) fail('Could not keep a device copy. The latest online records are shown.');
        });
      } catch (e) {
        if (!active) return;
        if (isAccessDenied(e)) {
          block(true);
          show(undefined);
          fail('Access changed. Refresh school records before continuing.');
          await clearProfile(key).catch(() => {});
        } else {
          const cached = await readProfile(key).catch(() => undefined);
          if (!active) return;
          if (cached) show((old) => old ?? cached);
          fail(
            (connected ? 'Could not refresh. ' : 'Offline. ') +
              'Only previously loaded evidence and local changes are available.',
          );
        }
      } finally {
        if (active) busy(false);
      }
    }
    void update();
    if (connected) void syncFamily(user.id).catch(() => {});
    return () => {
      active = false;
    };
  }, [connected, refresh, id, classId, key, user.id, workspaceRevision]);
  useEffect(() => {
    const renew = () => reload((n) => n + 1);
    const check = () => {
      if (navigator.onLine && document.visibilityState === 'visible') renew();
    };
    const timer = setInterval(check, 90000);
    window.addEventListener('focus', check);
    window.addEventListener('aos-family-synced', renew);
    window.addEventListener('aos-recovery-synced', renew);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('aos-family-synced', renew);
      window.removeEventListener('aos-recovery-synced', renew);
    };
  }, []);
  const plans = useMemo(() => snapshot?.plans.filter(visible) ?? [], [snapshot, key]);
  const attempts = useMemo(
    () =>
      snapshot?.attempts.filter(
        (a) => a.studentId === id && allowed(skillById.get(a.lessonId)?.subject ?? ''),
      ) ?? [],
    [snapshot, key],
  );
  const bece = useMemo(() => snapshot?.bece.filter(visible) ?? [], [snapshot, key]);
  const book = classSubjects(classId).filter(allowed);
  const subjects = [...new Set([...book, ...skills.map((s) => s.subject).filter(allowed)])];
  const entries = combineFamily(snapshot?.family.filter(visible) ?? [], pending.filter(visible));
  const waiting = entries.filter(
    (e) => e.kind === 'Activity' && !entries.some((r) => r.replyTo === e.id),
  );
  const summary = useMemo(() => skillSummary(student, plans, attempts), [student, plans, attempts]);
  const focus = choice || summary.firstSkillId;
  const skill = skillById.get(focus);
  async function save(entry: FamilyEntry) {
    if (!visible(entry) || entry.classId !== classId || entry.year !== year)
      throw Error('Choose an assigned class and subject.');
    await queueFamily(user.id, entry);
    setPending((old) => [entry, ...old]);
    reload((n) => n + 1);
  }
  const known = !!snapshot;
  const statuses = [
    known ? summary.gaps + ' to practise' : '—',
    book.length + ' subjects',
    known ? bece.length + ' attempts' : '—',
    known ? waiting.length + ' awaiting reply' : '—',
  ];
  const active = student.status === 'Active';
  return (
    <>
      <div className="lp-line">
        <div>
          <h2>{student.name}</h2>
          <small>
            {classId} · {student.status} ·{' '}
            {teacher ? 'Assigned subjects and current term marks' : 'Current and archived marks'}
          </small>
        </div>
        <Button
          variant="secondary"
          disabled={loading || !connected}
          onClick={() => reload((n) => n + 1)}
        >
          <RefreshCw size={16} />
          Refresh profile
        </Button>
      </div>
      <div className="lp-line lp-info" role="status">
        <span>
          {loading ? 'Checking evidence…' : problem || 'School records connected'}
          {known &&
            ' · Evidence as of ' +
              new Date(snapshot.asOf).toLocaleString('en-GB', { timeZone: 'Africa/Accra' }) +
              ' GMT'}
        </span>
        {entries.some((e) => e.pending) && (
          <strong>Family entries pending sync. Reconnect or refresh to retry.</strong>
        )}
      </div>
      {!blocked && (
        <>
          <PendingEvidence learner={id} />
          <DecisionHistory
            rows={plans.filter((p): p is Decision => p.document.kind === 'decision')}
          />
          <nav className="lp-tabs" aria-label="Learner profile sections">
            {tabs.map(([label, Icon], i) => (
              <button
                key={label}
                aria-pressed={tab === i}
                onClick={() => {
                  if (i === 3) link(focus);
                  go(i);
                }}
              >
                <Icon size={18} />
                <b>{label}</b>
                <span>{statuses[i]}</span>
              </button>
            ))}
          </nav>
          {tab === 0 && (
            <>
              {known ? (
                <>
                  <div className="lp-line lp-summary">
                    <div>
                      <b>
                        {summary.strong} skills on track · {summary.due} support steps due
                      </b>
                      <p>
                        {skill
                          ? 'Focus · ' + title(skill)
                          : 'Start with a curriculum-linked diagnostic.'}
                      </p>
                    </div>
                    {active && (
                      <Button
                        onClick={() => {
                          link(focus);
                          setActivity('');
                          go(3);
                        }}
                      >
                        Plan a home activity <ArrowRight size={16} />
                      </Button>
                    )}
                  </div>
                  <Handover
                    {...{ student, plans, attempts, waiting }}
                    recommendations={snapshot?.recommendations?.filter((r) => allowed(r.subject))}
                  />
                  <Skills {...{ student, plans, attempts, focus }} onFocus={select} />
                </>
              ) : (
                <p>
                  {loading
                    ? 'Loading linked checks…'
                    : 'Reconnect to load skill checks for this learner. Local term marks remain available under Assessments.'}
                </p>
              )}
            </>
          )}
          {(tab === 1 || tab === 2) && (
            <Assessments
              student={student}
              state={data}
              subjects={teacher ? user.classAllowedSubjects?.[classId] : undefined}
              currentTermOnly={teacher}
              attempts={bece}
              years={teacher ? [] : (snapshot?.years ?? [])}
              section={tab === 1 ? 'register' : 'bece'}
            />
          )}
          {tab === 3 && (
            <>
              <div className="lp-line">
                <b>
                  {waiting.filter((e) => e.due && e.due < today()).length} overdue home activities
                </b>
                <Link
                  to={
                    '/learning-recovery?' +
                    new URLSearchParams({
                      student: id,
                      skill: focus,
                      subject: skill?.subject ?? '',
                      tab: 'diagnostic',
                    })
                  }
                >
                  Open a skill check
                </Link>
              </div>
              {activity && !known ? (
                <p>
                  {loading
                    ? 'Opening home activity…'
                    : 'Open this learner’s profile online to load the original home activity.'}
                </p>
              ) : (
                <Family
                  activityId={activity}
                  contactRecord={snapshot?.contact}
                  {...{ student, year, subjects, plans, entries, save }}
                  school={data.settings.name}
                  focus={familyFocus ?? focus}
                />
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
