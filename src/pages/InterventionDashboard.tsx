import { useMemo, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  BookOpen,
  LifeBuoy,
  ListChecks,
  MessagesSquare,
  Printer,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { Button, Field, PageHeader } from '../components/ui';
import { useStore } from '../store';
import { today, type User } from '../data';
import { profileAccess } from '../learnerProfile/permissions';
import {
  dashboard,
  labels,
  learnerCount,
  type Action,
  type Category,
} from '../interventions/model';
import { useDashboard } from '../interventions/useDashboard';
import '../interventions/dashboard.css';

const icons = {
  all: ListChecks,
  immediate: LifeBuoy,
  gap: BookOpen,
  overdue: CalendarClock,
  family: MessagesSquare,
  review: RotateCcw,
};
const categories = Object.keys(labels) as Category[];

export default function InterventionDashboard() {
  const { user, data, allowedClasses } = useStore();
  if (!user?.active || !['Administrator', 'Teacher'].includes(user.role))
    return <p>Teaching staff access required.</p>;
  const rooms = allowedClasses.filter((room) => profileAccess(user, room));
  if (!rooms.length) return <p>No teaching classes assigned.</p>;
  const cacheKey = JSON.stringify([
    'learner',
    user.id,
    'interventions-v1',
    user.role,
    rooms,
    user.classAllowedSubjects,
    data.settings.year,
  ]);
  return <Board key={cacheKey} {...{ user, rooms, cacheKey }} />;
}

const count = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's');
function Board({ user, rooms, cacheKey }: { user: User; rooms: string[]; cacheKey: string }) {
  const { data } = useStore();
  const { snapshot, busy, refresh, warning, connected, pending } = useDashboard(user.id, cacheKey);
  const [params, setParams] = useSearchParams();
  const [printing, print] = useState(false);
  const [limit, show] = useState(30);
  const day = today();
  const year = data.settings.year;
  const result = useMemo(
    () => snapshot && dashboard(user, data.students, snapshot, pending, day, year),
    [user, data.students, snapshot, pending, day, year],
  );
  const actions = result?.actions ?? [];
  const courses = [...new Set(actions.map((a) => a.subject))].sort();
  const category = categories.find((k) => params.get('view') === k) ?? 'all';
  const room = params.get('class') ?? '';
  const subject = params.get('subject') ?? '';
  const search = params.get('q') ?? '';
  const query = search.trim().toLowerCase();
  const scoped = actions.filter(
    (a) =>
      (!room || room === a.student.classId) &&
      (!subject || subject === a.subject) &&
      [a.student.name, a.student.id, a.topic, a.subject].some((value) =>
        value.toLowerCase().includes(query),
      ),
  );
  const rows = scoped.filter((a) => a.categories.includes(category));
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    show(30);
  }
  function checklist() {
    flushSync(() => print(true));
    try {
      window.print();
    } finally {
      print(false);
    }
  }
  const asOf =
    snapshot &&
    new Date(snapshot.asOf).toLocaleString('en-GB', { timeZone: 'Africa/Accra' }) + ' GMT';
  return (
    <div className="iv-board">
      <PageHeader
        title="Intervention dashboard"
        description="Review learning gaps, plan support and follow up with families across your classes."
        actions={
          <>
            <Button variant="secondary" onClick={refresh} disabled={busy || !connected}>
              <RefreshCw size={16} />
              Refresh
            </Button>
            <Button disabled={!rows.length} onClick={checklist}>
              <Printer size={16} />
              Print checklist
            </Button>
          </>
        }
      />
      <div className="iv-status" role="status">
        {busy && <span>Checking records…</span>}
        {warning && <strong>{warning}</strong>}
        {result && (
          <span>
            Skill evidence for {result.checked} of {count(result.covered, 'active learner')} ·
            Updated {asOf}
          </span>
        )}
        {!!result?.missing && (
          <strong>
            {count(result.missing, 'active learner')} missing from this snapshot. Refresh school
            records.
          </strong>
        )}
        {!!result?.pending && (
          <strong>{count(result.pending, 'family change')} waiting to sync on this device.</strong>
        )}
      </div>
      {!snapshot && !busy && (
        <p>No dashboard records available. Reconnect and refresh to load your classes.</p>
      )}
      {snapshot && (
        <>
          <div className="iv-filters">
            <Field label="Class">
              <select value={room} onChange={(e) => change('class', e.target.value)}>
                <option value="">All classes</option>
                {rooms.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Subject">
              <select value={subject} onChange={(e) => change('subject', e.target.value)}>
                <option value="">All subjects</option>
                {[...new Set([...courses, ...(subject ? [subject] : [])])].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Search">
              <input
                type="search"
                placeholder="Learner, ID or skill"
                value={search}
                onChange={(e) => change('q', e.target.value)}
              />
            </Field>
            <Button
              variant="secondary"
              disabled={!params.size}
              onClick={() => {
                setParams({}, { replace: true });
                show(30);
              }}
            >
              Clear filters
            </Button>
          </div>
          <div className="iv-tiles" role="group" aria-label="Filter actions by priority">
            {categories.map((k) => {
              const Icon = icons[k];
              const total = learnerCount(scoped, k);
              return (
                <button
                  key={k}
                  type="button"
                  data-category={k}
                  aria-pressed={category === k}
                  onClick={() => change('view', k === 'all' ? '' : k)}
                >
                  <span>
                    <b>
                      {total} <small>{total === 1 ? 'learner' : 'learners'}</small>
                    </b>
                    <Icon size={19} />
                  </span>
                  {labels[k]}
                </button>
              );
            })}
          </div>
          <details>
            <summary>How priorities work and how learners are counted</summary>
            <p>
              Each learner counts once per category and may need several actions. The latest
              recorded skill score below 80% indicates a gap. Below 50% suggests immediate
              reteaching. Missing results are excluded.
            </p>
            <p>
              Overdue checks come first. A taught lesson needs reassessment, then a retention check.
              Only dates before today count as overdue. A home activity stays open until a linked
              family reply is recorded.
            </p>
            <p>
              Review the approach when the latest plan shows no gain from baseline or retention
              drops after reassessment. A higher latest score or a score of at least 80% clears this
              flag. Teachers decide how to respond. No messages are sent automatically.
            </p>
          </details>
          <section className="iv-queue" aria-labelledby="iv-title">
            <header>
              <h2 id="iv-title">{labels[category]}</h2>
              <span aria-live="polite">
                {count(learnerCount(rows), 'learner')} · {count(rows.length, 'action')}
              </span>
            </header>
            {!rows.length && (
              <p>
                {params.size
                  ? 'No actions match these filters.'
                  : !result?.checked
                    ? 'No skill checks or open activities found.'
                    : 'No open actions in the available records.'}{' '}
                <Link to="/learning-recovery">Open learning recovery</Link>
              </p>
            )}
            {rows.slice(0, limit).map((a) => (
              <Task key={a.key} action={a} day={day} />
            ))}
            {limit < rows.length && (
              <Button variant="secondary" onClick={() => show(limit + 30)}>
                Show more actions
              </Button>
            )}
          </section>
          {printing &&
            createPortal(
              <article className="iv-print">
                <h1>{data.settings.name} · Intervention checklist</h1>
                <p>
                  Staff only · {labels[category]} · {room || 'All classes'} ·{' '}
                  {subject || 'All subjects'} · {count(rows.length, 'action')} · Records as of{' '}
                  {asOf}
                </p>
                {rows.map((a) => (
                  <div key={a.key}>
                    □ <b>{a.student.name}</b> · {a.student.classId} · {a.subject} · {a.topic} ·{' '}
                    {a.stage} {a.due && (a.stage === 'Teach' ? 'approved ' : 'due ') + a.due}{' '}
                    {a.detail && ' · Review approach'}
                  </div>
                ))}
              </article>,
              document.body,
            )}
        </>
      )}
    </div>
  );
}

function Task({ action: a, day }: { action: Action; day: string }) {
  const late = a.due && a.due < day && a.stage !== 'Teach';
  return (
    <article>
      <div>
        <Link className="iv-name" to={a.profile}>
          {a.student.name}
        </Link>
        <small>
          {a.student.classId} · {a.student.id}
        </small>
      </div>
      <div>
        <strong>{a.subject}</strong>
        <span>{a.topic}</span>
        <small>{a.evidence}</small>
      </div>
      <div>
        <strong className={late ? 'iv-urgent' : ''}>
          {a.stage} {late ? '· Overdue' : a.due === day ? '· Today' : ''}
        </strong>
        {a.due && (
          <span>
            {a.stage === 'Teach' ? 'Approved ' : 'Due '}
            {a.due}
          </span>
        )}
        {a.categories.includes('immediate') ? (
          <small className="iv-urgent">Immediate support</small>
        ) : a.categories.includes('gap') ? (
          <small>Guided practice</small>
        ) : null}
        {a.detail && <small className="iv-urgent">Review approach · {a.detail}</small>}
      </div>
      <div className="iv-links">
        <Link className="btn btn-secondary" to={a.href}>
          {a.action}
          <ArrowRight size={15} />
        </Link>
        <Link to={a.profile}>View profile</Link>
      </div>
    </article>
  );
}
