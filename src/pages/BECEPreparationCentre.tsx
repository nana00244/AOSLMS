import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BookOpenCheck,
  CalendarDays,
  GraduationCap,
  ClipboardCheck,
  Play,
  RefreshCw,
} from 'lucide-react';
import { useStore } from '../store';
import { Button, PageHeader } from '../components/ui';
import { canTeach } from '../backendAccess';
import type { User } from '../data';
import { attemptsFor } from '../studyApi';
import { papers, paperFor } from '../bece/bank';
import { restore, start, type Draft } from '../bece/model';
import { Runner } from '../bece/Runner';
import { Report, Review, Score, Print } from '../bece/Reports';
import { Pathways } from '../bece/Pathways';
import type { Attempt, SubjectBank } from '../bece/types';
import '../bece/bece.css';

const tabs = [
  ['Practice', BookOpenCheck],
  ['Results', ClipboardCheck],
  ['Readiness', CalendarDays],
  ['School choices', GraduationCap],
] as const;
export default function BECEPreparationCentre() {
  const { user } = useStore();
  if (!user?.active || !['Administrator', 'Student', 'Teacher'].includes(user.role))
    return <p>BECE preparation is unavailable for this account.</p>;
  return <Centre key={user.id + user.studentId} user={user} />;
}
function Centre({ user }: { user: User }) {
  const { data, notify } = useStore();
  const staff = user.role !== 'Student';
  const key = 'aos.bece.v1.' + user.id + '.' + (user.studentId ?? 'preview');
  const [draft, setDraft] = useState(() => restore(key));
  const [params] = useSearchParams();
  const target =
    staff &&
    data.students.find(
      (s) =>
        s.id === params.get('student') &&
        (user.role === 'Administrator' || canTeach(user, s.classId)),
    );
  const direct = useRef(
    target
      ? { id: target.id, attempt: params.get('attempt'), subject: params.get('subject') }
      : undefined,
  );
  const [tab, switchTab] = useState(target ? 'Results' : 'Practice');
  const [paper, select] = useState(papers[0]);
  const [rows, save] = useState<Attempt[]>([]);
  const recent = useRef(new Map<string, Attempt>());
  const [choice, pick] = useState(target ? target.id : '');
  const [selected, show] = useState<Attempt>();
  const [refresh, reload] = useState(0);
  const [error, fail] = useState('');
  const [busy, loading] = useState(true);
  const [pending, filter] = useState(false);
  const learners = data.students
    .filter((s) => user.role === 'Administrator' || canTeach(user, s.classId))
    .sort((a, b) => a.name.localeCompare(b.name));
  const name = (id: string) =>
    staff ? (learners.find((s) => s.id === id)?.name ?? 'Teacher preview') : user.name;
  const learner = staff ? choice : user.studentId;
  const history = rows.filter((r) => !learner || r.studentId === learner);
  const queue = history.filter((a) => a.mode === 'written' && !a.marks);
  const visible = pending ? queue : history;
  const change = (next: string) => {
    direct.current = undefined;
    show(undefined);
    switchTab(next);
    filter(false);
  };
  useEffect(() => {
    let active = true;
    recent.current.clear();
    loading(true);
    fail('');
    attemptsFor(user.id)
      .then((list) => {
        const link = direct.current;
        if (active && link) {
          show(
            list.find(
              (a) => a.studentId === link.id && a.id === link.attempt && a.subject === link.subject,
            ),
          );
          direct.current = undefined;
        }
        // A resumed mock may expire while the initial history request is still in flight.
        if (active)
          save(
            [...recent.current.values(), ...list.filter((a) => !recent.current.has(a.id))].sort(
              (x, y) => y.submittedAt.localeCompare(x.submittedAt),
            ),
          );
      })
      .catch((e) => {
        if (active) fail(e instanceof Error ? e.message : 'Could not load results.');
      })
      .finally(() => {
        if (active) loading(false);
      });
    return () => {
      active = false;
    };
  }, [user.id, refresh]);
  function record(a: Attempt) {
    if (a.studentId) recent.current.set(a.id, a);
    if (a.studentId)
      save((old) =>
        [a, ...old.filter((r) => r.id !== a.id)].sort((x, y) =>
          y.submittedAt.localeCompare(x.submittedAt),
        ),
      );
    show(a);
  }
  if (draft)
    return (
      <main className="bc bc-stack">
        <Runner
          initial={draft}
          storageKey={key}
          owner={user.id}
          preview={staff}
          onClose={(a) => {
            setDraft(undefined);
            if (a) {
              change('Results');
              record(a);
            }
          }}
        />
      </main>
    );
  return (
    <div className="bc bc-stack">
      <PageHeader
        title="BECE preparation"
        description={
          staff
            ? 'Preview papers, mark written work and plan revision with each learner.'
            : 'Practise a topic, take a timed paper and plan your next week of revision.'
        }
        actions={
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              show(undefined);
              reload(refresh + 1);
            }}
          >
            <RefreshCw size={15} />
            Refresh results
          </Button>
        }
      />
      <nav className="bc-tabs" aria-label="BECE preparation">
        {tabs.map(([title, Icon]) => (
          <button key={title} aria-pressed={title === tab} onClick={() => change(title)}>
            <Icon size={17} />
            {title === 'Results' && staff ? 'Results & marking' : title}
          </button>
        ))}
      </nav>
      {error && <div role="alert">Results unavailable · {error}</div>}
      {tab === 'Practice' && (
        <div className="bc-stack">
          <div className="bc-card bc-stack">
            <div className="bc-row">
              <h2>Choose a subject</h2>
              <span>
                {papers.length} subjects · {papers.reduce((n, p) => n + p.objective.length, 0)}{' '}
                objective · {papers.reduce((n, p) => n + p.written.length, 0)} written
              </span>
            </div>
            <div className="bc-subjects">
              {papers.map((p) => (
                <button key={p.subject} aria-pressed={paper === p} onClick={() => select(p)}>
                  {p.subject}
                </button>
              ))}
            </div>
          </div>
          <Launch key={paper.subject} p={paper} staff={staff} begin={setDraft} />
        </div>
      )}
      {tab === 'School choices' && <Pathways />}
      {(tab === 'Results' || tab === 'Readiness') && !selected && (
        <>
          {staff && (
            <label className="bc-hide">
              Learner
              <select
                value={choice}
                onChange={(e) => {
                  direct.current = undefined;
                  pick(e.target.value);
                }}
              >
                <option value="">{tab === 'Results' ? 'All learners' : 'Select a learner'}</option>
                {learners.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.classId}
                  </option>
                ))}
              </select>
            </label>
          )}
          {busy ? (
            <p role="status">Loading results…</p>
          ) : (
            !error &&
            tab === 'Readiness' &&
            learner && (
              <Report
                rows={history}
                name={name(learner)}
                practice={(s, t) => setDraft(start(paperFor(s)!, 'drill', t))}
              />
            )
          )}
          {tab === 'Results' && !busy && !error && (
            <section className="bc-card bc-stack">
              {staff && choice && (
                <Link to={'/learner-profile?student=' + encodeURIComponent(choice)}>
                  View learner profile
                </Link>
              )}
              <div className="bc-row">
                <h2>Practice history</h2>
                {staff && (
                  <Button
                    variant="secondary"
                    aria-pressed={pending}
                    onClick={() => filter(!pending)}
                  >
                    {pending ? 'Show all' : 'Awaiting marking · ' + queue.length}
                  </Button>
                )}
              </div>
              {!visible.length && (
                <p>
                  {pending
                    ? 'No written work is waiting for a mark.'
                    : 'No saved results yet. Submitted practice will appear here.'}
                </p>
              )}
              {visible.map((a) => (
                <div key={a.id} className="bc-row bc-line">
                  <div>
                    <strong>
                      {name(a.studentId)} · {a.subject}
                    </strong>
                    <p>
                      {a.submittedAt.slice(0, 10)} · {a.mode}
                    </p>
                  </div>
                  <Score a={a} />
                  <Button variant="secondary" onClick={() => show(a)}>
                    {staff && a.written.length && !a.marks ? 'Mark response' : 'Review'}
                  </Button>
                </div>
              ))}
            </section>
          )}
        </>
      )}
      {tab === 'Results' && selected && (
        <>
          <div>
            <Button variant="secondary" onClick={() => show(undefined)}>
              Back to results
            </Button>
          </div>
          <Review
            key={selected.id}
            a={selected}
            name={name(selected.studentId)}
            staff={staff}
            owner={user.id}
            update={(a) => {
              record(a);
              notify('Mark saved.');
            }}
          />
        </>
      )}
    </div>
  );
}
function Launch({
  p,
  staff,
  begin,
}: {
  p: SubjectBank;
  staff: boolean;
  begin: (d: Draft) => void;
}) {
  const topics = [...new Set(p.objective.map((q) => q[0]))];
  const [topic, choose] = useState(topics[0]);
  const [task, select] = useState(0);
  const [extra, setExtra] = useState(false);
  return (
    <>
      <section className="bc-card bc-stack">
        <div className="bc-row">
          <div>
            <h2>{p.subject}</h2>
            <p>
              40 objective questions · {p.minutes * (extra ? 1.5 : 1)} minutes · Unanswered
              questions score zero.
            </p>
          </div>
          <Button onClick={() => begin(start(p, 'mock', '', 0, extra))}>
            <Play size={16} />
            {staff ? 'Preview timed mock' : 'Start timed mock'}
          </Button>
        </div>
        <label className="bc-row bc-check">
          <input type="checkbox" checked={extra} onChange={(e) => setExtra(e.target.checked)} />
          Allow 50% extra time for accessibility
        </label>
        <p>
          The timer continues if you leave. This browser holds your draft until submission or
          discard. Return here to finish. An internet connection is required to save results.
        </p>
        {staff && <strong>Preview mode · Your practice will stay out of learner records.</strong>}
      </section>
      <div className="bc-cols">
        <section className="bc-card bc-stack">
          <h2>Topic practice</h2>
          <label>
            Focus area
            <select value={topic} onChange={(e) => choose(e.target.value)}>
              {topics.map((t) => (
                <option key={t} value={t}>
                  {t} · {p.objective.filter((q) => q[0] === t).length}
                </option>
              ))}
            </select>
          </label>
          <p>Untimed questions from the mock, with explanations after submission.</p>
          <Button variant="secondary" onClick={() => begin(start(p, 'drill', topic))}>
            Practise topic
          </Button>
        </section>
        <section className="bc-card bc-stack">
          <h2>Written practice</h2>
          <label>
            Exercise
            <select value={task} onChange={(e) => select(Number(e.target.value))}>
              {p.written.map(([t, , m], i) => (
                <option value={i} key={i}>
                  {i + 1}. {t} · {m} marks
                </option>
              ))}
            </select>
          </label>
          <p>One short task for teacher marking. This is a sample of Paper 2 skills.</p>
          <Button variant="secondary" onClick={() => begin(start(p, 'written', '', task))}>
            Open written task
          </Button>
        </section>
      </div>
      {staff && (
        <details className="bc-card">
          <summary>Teacher review and marking guides · {p.subject}</summary>
          <Print />
          {p.objective.map(([t, q, a, b, c, d, why], i) => (
            <article key={q} className="bc-line">
              <b>
                {i + 1}. {t}
              </b>
              <p dir="auto" className="bc-text">
                {q}
              </p>
              <p>{[a, b, c, d].join(' · ')}</p>
              <strong>{a}</strong>
              <p>{why}</p>
            </article>
          ))}
          {p.written.map(([t, q, m, r], i) => (
            <article className="bc-line" key={q}>
              <b>
                Written {i + 1}. {t} · {m} marks
              </b>
              <p dir="auto">{q}</p>
              <p>{r}</p>
            </article>
          ))}
        </details>
      )}
      <small>
        Original practice material for school review. One objective paper per subject, with shuffled
        options. Ghanaian Language covers Twi. French listening uses device audio or a transcript.
        These are unofficial practice scores. See the{' '}
        <a href="https://waecgh.org/wp-content/uploads/2024/05/2024-BECE-GUIDELINES-SCHEME-AND-STRUCTURE.pdf">
          WAEC paper structure
        </a>{' '}
        and{' '}
        <a href="https://waecgh.org/wp-content/uploads/2026/03/BECESCPC_TIMETABLE.pdf">
          2026 timetable
        </a>
        .
      </small>
    </>
  );
}
