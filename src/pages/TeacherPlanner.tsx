import { researchLessons, missingSources } from '../planner/research';
import { useSearchParams } from 'react-router-dom';
import { ReviewQueue, SubmittedTerm, type Decision } from '../planner/TermReview';
import { TermPlanner } from '../planner/TermPlanner';
import { lessonSchema, type SavedScheme, type TermScheme } from '../planner/validation';
import { titleFor } from '../planner/weeklyPlan';
import { Weekly } from '../interventions/Weekly';
import { PendingEvidence } from '../recovery/PendingEvidence';
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ClipboardCheck, Files, Users, RefreshCw, Plus } from 'lucide-react';
import { Button, PageHeader } from '../components/ui';
import { useStore } from '../store';
import { canTeach } from '../backendAccess';
import type { User } from '../data';
import { invokeBackend } from '../backend';
import { listPlans, type PlanRecord } from '../studyApi';
import { loadHub, type OfflineHubSnapshot } from '../learningHub/api';
import { skills } from '../recovery/content';
import { Cards, Schedule, Scheme, Exam } from '../planner/Scheme';
import { Editor } from '../planner/Editor';
import { reteaching } from '../planner/suggestions';
import { copyLesson, createLesson, nextSlot } from '../planner/model';
import type { Plan, Lesson, Operation } from '../planner/types';
import '../planner/planner.css';

const subjects = [...new Set(skills.map((s) => s.subject))].sort((a, b) =>
  a === 'Mathematics' ? -1 : b === 'Mathematics' ? 1 : a.localeCompare(b),
);
const tabs = [
  ['Scheme of learning', CalendarDays],
  ['Examination', Files],
  ['Shared library', Users],
  ['Headteacher review', ClipboardCheck],
] as const;
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Could not complete the request. Check your connection.';
type Change = Extract<Operation, { action: 'planner-change' }>;
export default function TeacherPlanner() {
  const { user, data } = useStore();
  if (!user?.active || !['Administrator', 'Teacher'].includes(user.role))
    return <p>Teaching staff only.</p>;
  return <Planner user={user} key={user.id + data.settings.year} />;
}

function Planner({ user }: { user: User }) {
  const { data, allowedClasses, notify } = useStore();
  const head = user.role === 'Administrator';
  const school = data.settings.name;
  const year = data.settings.year;
  const [params] = useSearchParams();
  const target = params.get('notice');
  const pendingNotice = useRef(target);
  const startTerm = Number(params.get('term'));
  const [term, setTerm] = useState(
    target && [1, 2, 3].includes(startTerm) ? startTerm : data.settings.term,
  );
  const [tab, select] = useState<string>(tabs[0][0]);
  const [room, setRoom] = useState('');
  const [course, setCourse] = useState('');
  const classId = allowedClasses.includes(room) ? room : allowedClasses[0];
  const allowed = subjects.filter((s) => head || canTeach(user, classId, s));
  const subject = allowed.includes(course) ? course : allowed[0];
  const ctx = { classId, subject, term, year };
  const [schemes, setSchemes] = useState<SavedScheme[]>([]);
  const [rows, setRows] = useState<Plan[]>([]);
  const [revision, refresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, reject] = useState('');
  const [progress, report] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [evidence, results] = useState<{ hub: OfflineHubSnapshot; checks: PlanRecord[] }>();
  const [info, hint] = useState('Checking recent learner results…');
  const [outline, setOutline] = useState<SavedScheme | null>();
  const [schedule, prepare] = useState(false);
  const [editor, edit] = useState<{ initial: Lesson; plan?: Plan }>();
  const [search, find] = useState('');
  const top = useRef<HTMLDivElement>(null);
  const call = (input: Operation) => invokeBackend('learning-hub', input, user.id);
  useEffect(() => {
    let active = true;
    setLoading(true);
    reject('');
    setRows([]);
    setSchemes([]);
    call({ action: 'planner-list', year, term, withSchemes: true })
      .then(({ plans, schemes }: { plans: Plan[]; schemes: SavedScheme[] }) => {
        if (active) {
          setRows(plans);
          setSchemes(schemes);
          const id = pendingNotice.current;
          if (id) {
            pendingNotice.current = null;
            const plan = plans.find((p) => p.id === id);
            const scheme = schemes.find((s) => s.id === id);
            const item = scheme ?? plan;
            if (item) {
              setRoom(item.classId);
              setCourse(item.subject);
              if (head && item.owner !== user.id && item.status === 'submitted') select(tabs[3][0]);
              if (scheme && scheme.owner === user.id) setOutline(scheme);
              if (plan) open(plan);
            } else {
              if (head) select(tabs[3][0]);
              notify('This submission is no longer available for review.');
            }
          }
        }
      })
      .catch((e) => {
        if (active) reject(message(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.id, term, year, revision]);
  useEffect(() => {
    let active = true;
    results(undefined);
    hint('Checking recent learner results…');
    Promise.all([loadHub(undefined, false, user.id), listPlans(user.id)])
      .then(([hub, checks]) => {
        if (!active) return;
        if (hub.offline) throw new Error();
        results({ hub, checks });
        hint('');
      })
      .catch(() => {
        if (active)
          hint(
            'Learner results unavailable. Reconnect and refresh to check for reteaching suggestions.',
          );
      });
    return () => {
      active = false;
    };
  }, [user.id, revision]);
  const local = rows
    .filter((p) => p.classId === classId && p.subject === subject && (head || p.owner === user.id))
    .sort((a, b) => a.week - b.week || a.date.localeCompare(b.date));
  const submissions = schemes.filter((s) => s.status === 'submitted' && s.owner !== user.id);
  const review = rows.filter(
    (p) => !p.reviewSchemeId && p.status === 'submitted' && p.owner !== user.id,
  );
  const shared = rows.filter(
    (p) =>
      p.shared &&
      p.subject === subject &&
      [p.author, p.notes.objective, titleFor(p), p.skillId, ...p.resources.map((r) => r.title)]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const students = data.students.filter((s) => s.classId === classId);
  const priorities = evidence
    ? reteaching(students, subject, evidence.hub.attempts, evidence.checks)
    : [];
  const slot = nextSlot(local);
  const scroll = () => requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }));
  function back() {
    edit(undefined);
    prepare(false);
    fail('');
    scroll();
  }
  function open(plan: Plan) {
    edit({ initial: copyLesson(plan, plan), plan });
    prepare(false);
    fail('');
    scroll();
  }
  function newLesson(initial: Lesson) {
    prepare(false);
    edit({ initial });
    select(tabs[0][0]);
    fail('');
    scroll();
  }
  function remember(p: Plan) {
    setRows((old) => [p, ...old.filter((v) => v.id !== p.id)]);
  }
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    fail('');
    try {
      await work();
    } catch (e) {
      fail(message(e));
      scroll();
    } finally {
      report('');
      setBusy(false);
    }
  }
  function researchNotice(lessons: Lesson[]) {
    return lessons.some((l) => missingSources(l).length)
      ? ' Some topics have no online sources. Open the draft to retry.'
      : '';
  }
  async function create(lessons: Lesson[]) {
    await run(async () => {
      lessons = await researchLessons(lessons, user.id, report);
      if (lessons.length === 1) {
        newLesson(lessons[0]);
        return;
      }
      let count = 0;
      try {
        for (const lesson of lessons) {
          const p: Plan = await call({ action: 'planner-save', lesson });
          remember(p);
          count++;
        }
        back();
        notify('Saved ' + count + ' weekly drafts.' + researchNotice(lessons));
      } catch (e) {
        if (count) {
          back();
          throw Error(
            'Saved ' +
              count +
              ' drafts. Check the scheme before adding remaining weeks. ' +
              message(e),
          );
        }
        throw e;
      }
    });
  }
  function save(lesson: Lesson, submit: boolean) {
    void run(async () => {
      const plan: Plan = await call({
        action: 'planner-save',
        lesson,
        id: editor?.plan?.id,
        updatedAt: editor?.plan?.updatedAt,
      });
      remember(plan);
      if (submit) {
        try {
          const submitted: Plan = await call({
            action: 'planner-change',
            transition: 'submit',
            id: plan.id,
            updatedAt: plan.updatedAt,
          });
          remember(submitted);
          notify('Lesson sent for headteacher review.');
        } catch (e) {
          open(plan);
          throw Error('Draft saved. Check the review status before retrying. ' + message(e));
        }
      } else notify('Draft saved.');
      back();
    });
  }
  function change(transition: Change['transition'], feedback?: string, taughtOn?: string) {
    const p = editor?.plan;
    if (!p) return;
    void run(async () => {
      const result = await call({
        action: 'planner-change',
        transition,
        id: p.id,
        updatedAt: p.updatedAt,
        feedback,
        taughtOn,
      });
      if (transition === 'delete') {
        setRows((old) => old.filter((r) => r.id !== p.id));
        back();
        notify('Draft deleted.');
        return;
      }
      remember(result);
      if (
        ['share', 'unshare', 'comment', 'review-comment', 'withdraw', 'teach'].includes(transition)
      )
        open(result);
      else back();
      notify('Lesson updated.');
    });
  }
  const decide: Decision = (transition, groups, feedback) => {
    void run(async () => {
      const version = ({ id, updatedAt }: { id: string; updatedAt: string }) => ({ id, updatedAt });
      await call({
        action: 'planner-review',
        transition,
        feedback,
        items: groups.map(({ scheme, plans }) => ({
          ...version(scheme),
          plans: plans.map(version),
        })),
      });
      setOutline(undefined);
      back();
      refresh((v) => v + 1);
      notify(
        {
          submit: 'Scheme and weekly plans submitted for review.',
          withdraw: 'Term withdrawn for editing.',
          approve: 'Selected schemes and pending lessons approved.',
          return: 'Revision requests sent.',
          comment: 'Private term feedback saved.',
        }[transition],
      );
    });
  };
  function loadTerm() {
    void run(async () => {
      const result: SavedScheme | null = await call({ action: 'planner-scheme', ...ctx });
      setOutline(result);
      scroll();
    });
  }
  function persist(scheme: TermScheme, lessons: Lesson[], show?: Plan | true) {
    void run(async () => {
      if (JSON.stringify(outline?.scheme) !== JSON.stringify(scheme)) {
        const next: SavedScheme = await call({
          action: 'planner-scheme',
          ...ctx,
          scheme,
          updatedAt: outline?.updatedAt,
        });
        setOutline(next);
      }
      if (show && show !== true) {
        open(show);
        return;
      }
      let saved = 0;
      lessons = await researchLessons(lessons, user.id, report);
      for (const lesson of lessons) {
        try {
          const plan: Plan = await call({
            action: 'planner-save',
            lesson: lessonSchema.parse(lesson),
          });
          remember(plan);
          saved++;
          if (show === true) open(plan);
        } catch (e) {
          throw Error(
            'Scheme saved. ' +
              saved +
              ' new drafts saved. Week ' +
              lesson.week +
              ' could not be confirmed. Refresh the planner before retrying. ' +
              message(e),
          );
        }
      }
      notify(
        saved
          ? 'Saved ' +
              saved +
              ' weekly ' +
              (saved === 1 ? 'draft.' : 'drafts.') +
              researchNotice(lessons)
          : 'Term scheme saved.',
      );
    });
  }
  const focus = !!editor || schedule || outline !== undefined;
  return (
    <div className="tp tp-stack" ref={top}>
      <PageHeader
        title="Teacher planner"
        description={
          focus
            ? outline !== undefined && !editor
              ? 'Set the term dates, arrange indicators and prepare weekly drafts.'
              : 'Review lesson details and assessment before sharing.'
            : 'Plan the term, prepare weekly lessons and turn approved assessments into papers.'
        }
        actions={
          !focus && (
            <>
              <Button
                variant="secondary"
                disabled={loading || busy}
                onClick={() => {
                  fail('');
                  refresh((v) => v + 1);
                }}
              >
                <RefreshCw size={16} />
                Refresh
              </Button>
              <Button
                disabled={loading || !!loadError || !subject || !classId}
                onClick={() => {
                  select(tabs[0][0]);
                  prepare(true);
                  fail('');
                  scroll();
                }}
              >
                <Plus size={17} />
                New lesson
              </Button>
            </>
          )
        }
      />
      <PendingEvidence room={classId} subject={subject} />
      {classId && subject && term === data.settings.term && tab === tabs[0][0] && (
        <Weekly
          students={students}
          subject={subject}
          records={
            evidence ? { plans: evidence.checks, attempts: evidence.hub.attempts } : undefined
          }
        />
      )}
      {error && <div role="alert">{error}</div>}
      {busy && (
        <div className="tp-saving" role="status">
          {progress || 'Saving changes…'}
        </div>
      )}
      <fieldset className="tp-stack" disabled={busy}>
        {editor ? (
          <Editor
            key={editor.plan?.updatedAt ?? editor.initial.skillId}
            {...editor}
            {...{ school, head, back, save, change }}
            userId={user.id}
            research={(lesson, finish) =>
              void run(async () => {
                const [next] = await researchLessons([lesson], user.id, report, false);
                finish(next);
              })
            }
            copy={(p) => {
              const target =
                allowedClasses.find(
                  (c) => (head || canTeach(user, c, p.subject)) && c === classId,
                ) ?? allowedClasses.find((c) => head || canTeach(user, c, p.subject));
              if (!target) {
                fail('Choose a class with access to this subject.');
                return;
              }
              const next = nextSlot(
                rows
                  .filter(
                    (r) => r.classId === target && r.subject === p.subject && r.owner === user.id,
                  )
                  .sort((a, b) => a.week - b.week),
              );
              setRoom(target);
              setCourse(p.subject);
              newLesson(
                copyLesson(
                  p,
                  { ...ctx, classId: target, subject: p.subject },
                  next.week,
                  next.date,
                ),
              );
            }}
            assign={(date, skillId) =>
              void run(async () => {
                const lesson = editor.initial;
                const studentIds = data.students
                  .filter((s) => s.classId === lesson.classId && s.status === 'Active')
                  .map((s) => s.id);
                if (!studentIds.length) throw Error('This class has no active learners.');
                const clash = evidence?.hub.assignments.some(
                  (a) =>
                    a.lessonId === skillId &&
                    a.classId === lesson.classId &&
                    (!a.studentIds.length || studentIds.every((id) => a.studentIds.includes(id))) &&
                    a.dueDate === date,
                );
                if (clash) throw Error('Class practice is already assigned for this date.');
                if (
                  !confirm(
                    'Assign Learning Hub practice to ' + lesson.classId + ' for ' + date + '?',
                  )
                )
                  return;
                const a = await invokeBackend(
                  'learning-hub',
                  {
                    action: 'assign',
                    lessonId: skillId,
                    classId: lesson.classId,
                    studentIds,
                    dueDate: date,
                  },
                  user.id,
                );
                results(
                  (old) =>
                    old && {
                      ...old,
                      hub: { ...old.hub, assignments: [a, ...old.hub.assignments] },
                    },
                );
                notify('Class practice assigned.');
              })
            }
          />
        ) : outline && (outline.status === 'submitted' || outline.status === 'approved') ? (
          <SubmittedTerm
            scheme={outline}
            rows={rows}
            school={school}
            back={() => {
              setOutline(undefined);
              back();
            }}
            open={open}
            decide={decide}
          />
        ) : outline !== undefined ? (
          <TermPlanner
            decide={decide}
            ctx={ctx}
            plans={local.filter((p) => p.owner === user.id)}
            school={school}
            teacher={user.name}
            start={term === data.settings.term ? data.settings.termStartedOn : undefined}
            saved={outline}
            back={() => {
              setOutline(undefined);
              back();
            }}
            persist={persist}
            open={open}
          />
        ) : schedule ? (
          <Schedule ctx={ctx} plans={local} back={back} create={create} />
        ) : (
          <>
            <nav className="tp-tabs" aria-label="Planning tools">
              {tabs.map(([name, Icon], i) =>
                i === 3 && !head ? null : (
                  <button
                    key={name}
                    aria-pressed={tab === name}
                    onClick={() => {
                      select(name);
                      fail('');
                    }}
                  >
                    <Icon size={16} />
                    {name}
                    {i === 3 ? ' · ' + (review.length + submissions.length) : ''}
                  </button>
                ),
              )}
            </nav>
            <div className="tp-fields">
              {tab !== tabs[3][0] && (
                <>
                  <label>
                    Class
                    <select value={classId ?? ''} onChange={(e) => setRoom(e.target.value)}>
                      {allowedClasses.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Subject
                    <select value={subject ?? ''} onChange={(e) => setCourse(e.target.value)}>
                      {allowed.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <label>
                Term · {year}
                <select value={term} onChange={(e) => setTerm(+e.target.value)}>
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      Term {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {loading ? (
              <p role="status">Loading weekly plans…</p>
            ) : loadError ? (
              <div role="alert">{loadError} Refresh to retry.</div>
            ) : tab === tabs[3][0] ? (
              <>
                {!!submissions.length && (
                  <ReviewQueue
                    highlight={target}
                    schemes={submissions}
                    rows={rows}
                    school={school}
                    decide={decide}
                  />
                )}
                {(!submissions.length || !!review.length) && (
                  <section className="tp-panel tp-stack">
                    <h2>Submitted for approval</h2>
                    <p>
                      All classes and subjects · Review each teacher’s notes, resources and marking
                      guide. Another administrator must review your own submissions.
                    </p>
                    <Cards
                      rows={review}
                      open={open}
                      empty="No lessons waiting for your review this term."
                    />
                  </section>
                )}
              </>
            ) : !classId || !subject ? (
              <p>No class with a supported curriculum subject is assigned.</p>
            ) : tab === tabs[2][0] ? (
              <section className="tp-panel tp-stack">
                <h2>Shared by colleagues</h2>
                <p>
                  Approved {subject} lessons from across the school. Open a lesson to discuss it or
                  adapt a copy for {classId}.
                </p>
                <label>
                  Find a shared lesson
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => find(e.target.value)}
                    placeholder="Teacher, objective, code or resource"
                  />
                </label>
                <Cards rows={shared} open={open} empty="No matching shared lessons this term." />
              </section>
            ) : tab === tabs[1][0] ? (
              <Exam key={classId + subject + term} ctx={ctx} plans={local} school={school} />
            ) : (
              <Scheme
                termRecord={schemes.find(
                  (s) => s.owner === user.id && s.classId === classId && s.subject === subject,
                )}
                planTerm={loadTerm}
                key={classId + subject + term}
                plans={local}
                school={school}
                priorities={priorities}
                info={info}
                open={open}
                add={() => {
                  prepare(true);
                  scroll();
                }}
                reteach={(r, days) =>
                  void create([createLesson(ctx, r.skill, slot.week, slot.date, days)])
                }
              />
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}
