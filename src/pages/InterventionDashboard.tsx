import { ImpactCentre } from '../interventions/ImpactCentre';
import { CoveragePanel, GapDecision } from '../interventions/Coordination';
import { PendingEvidence } from '../recovery/PendingEvidence';
import { useState } from 'react';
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
import type { User } from '../data';
import { profileAccess } from '../learnerProfile/permissions';
import { labels, learnerCount, type Action, type Category } from '../interventions/model';
import { StaffActions, type StaffFeed } from '../interventions/StaffActions';
import { standardDays, urgentDays, type Reminder } from '../interventions/reminders';
import '../interventions/reminders.css';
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
  return <StaffActions>{(feed) => <Board {...feed} />}</StaffActions>;
}

const count = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's');
function Board({
  user,
  rooms,
  snapshot,
  busy,
  refresh,
  warning,
  connected,
  result,
  day,
  daily,
  alerts,
  reviewStatus,
  toggle,
}: StaffFeed) {
  const { data } = useStore();
  const [params, setParams] = useSearchParams();
  const [printing, print] = useState(false);
  const [limit, show] = useState(30);
  const head = user.role === 'Administrator';
  const list =
    params.get('list') === 'today'
      ? 'today'
      : head && params.get('list') === 'alerts'
        ? 'alerts'
        : 'all';
  const alertsReady = Array.isArray(snapshot?.gapStarts);
  const reminders = list === 'today' ? daily : list === 'alerts' && alertsReady ? alerts : [];
  const byKey = new Map(reminders.map((r) => [r.item.key, r]));
  const pendingCount = (rows: Reminder[]) => rows.filter((r) => !r.reviewed).length;
  function switchList(next: string) {
    const updates = new URLSearchParams(params);
    updates.delete('view');
    if (next === 'all') updates.delete('list');
    else updates.set('list', next);
    setParams(updates, { replace: true });
    show(30);
  }
  const actions = result?.actions ?? [];
  const courses = [...new Set(actions.map((a) => a.subject))].sort();
  const category = categories.find((k) => params.get('view') === k) ?? 'all';
  const room = params.get('class') ?? '';
  const subject = params.get('subject') ?? '';
  const search = params.get('q') ?? '';
  const owner = params.get('owner') ?? '';
  const query = search.trim().toLowerCase();
  const scoped = actions.filter(
    (a) =>
      (!owner || (owner === 'mine' ? a.ownerId === user.id : a.needsDecision)) &&
      (!room || room === a.student.classId) &&
      (!subject || subject === a.subject) &&
      [a.student.name, a.student.id, a.topic, a.subject].some((value) =>
        value.toLowerCase().includes(query),
      ),
  );
  const matches = new Set(scoped.map((a) => a.key));
  const filtered = reminders.filter((r) => matches.has(r.item.key));
  const rows =
    list === 'all'
      ? scoped.filter((a) => a.categories.includes(category))
      : filtered.map((r) => r.item);
  const heading =
    list === 'today'
      ? 'Daily action list'
      : list === 'alerts'
        ? 'Headteacher alerts'
        : labels[category];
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
      <PendingEvidence />
      {head && snapshot && (
        <ImpactCentre
          snapshot={snapshot}
          refresh={refresh}
          connected={connected}
          busy={busy}
          pending={result?.pending ?? 0}
        />
      )}
      <div className="iv-status" role="status">
        {reviewStatus && <strong>{reviewStatus}</strong>}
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
          <div className="ir-views" role="group" aria-label="Intervention lists">
            <button aria-pressed={list === 'all'} onClick={() => switchList('all')}>
              Dashboard
            </button>
            <button aria-pressed={list === 'today'} onClick={() => switchList('today')}>
              Daily action list <b>{pendingCount(daily)}</b>
            </button>
            {head && (
              <button aria-pressed={list === 'alerts'} onClick={() => switchList('alerts')}>
                Headteacher alerts <b>{alertsReady ? pendingCount(alerts) : '—'}</b>
              </button>
            )}
          </div>
          {list !== 'all' && (
            <div className="ir-guide">
              <strong>{day} · Ghana time</strong>
              <p>
                {list === 'today'
                  ? 'Due and missed checks, lessons ready to teach, unplanned support, changes of approach and family replies due by today.'
                  : 'A gap triggers an alert after ' +
                    standardDays +
                    ' calendar days, or ' +
                    urgentDays +
                    ' days for immediate support or a change of approach. The first low result after the last score of 80% or higher starts the clock. Teacher referrals, missed lessons and overdue decision reviews are also flagged.'}
              </p>
              <p>
                Reviews sync across devices signed in to your account. Unresolved work returns
                tomorrow. Reviewing does not change school records.
              </p>
            </div>
          )}
          {result && list === 'all' && <CoveragePanel rows={result.coverage} />}
          <div className="coord-row" role="group" aria-label="Responsibility">
            <Button
              variant={owner === 'mine' ? undefined : 'secondary'}
              aria-pressed={owner === 'mine'}
              onClick={() => change('owner', owner === 'mine' ? '' : 'mine')}
            >
              Assigned to me
            </Button>
            <Button
              variant={owner === 'needed' ? undefined : 'secondary'}
              aria-pressed={owner === 'needed'}
              onClick={() => change('owner', owner === 'needed' ? '' : 'needed')}
            >
              Needs a decision
            </Button>
          </div>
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
              disabled={!room && !subject && !search && !owner && category === 'all'}
              onClick={() => {
                setParams(list === 'all' ? {} : { list }, { replace: true });
                show(30);
              }}
            >
              Clear filters
            </Button>
          </div>
          {list === 'all' && (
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
          )}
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
              <h2 id="iv-title">{heading}</h2>
              <span aria-live="polite">
                {count(learnerCount(rows), 'learner')} · {count(rows.length, 'action')}
                {list !== 'all' && ' · ' + pendingCount(filtered) + ' to review'}
              </span>
            </header>
            {!rows.length && (
              <p>
                {list === 'alerts' && !alertsReady
                  ? 'Reconnect to refresh gap history.'
                  : room || subject || search || category !== 'all'
                    ? 'No actions match these filters.'
                    : list === 'today'
                      ? 'No actions due today in the available records.'
                      : list === 'alerts'
                        ? 'No persistent gaps in the available records.'
                        : !result?.checked
                          ? 'No skill checks or open activities found.'
                          : 'No open actions in the available records.'}{' '}
                <Link to="/learning-recovery">Open learning recovery</Link>
              </p>
            )}
            {rows.slice(0, limit).map((a) => (
              <Task
                key={a.key}
                action={a}
                day={day}
                reminder={byKey.get(a.key)}
                toggle={toggle}
                staff={list === 'alerts' ? data.users : undefined}
              />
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
                  Staff only · {heading} · {day} · {room || 'All classes'} ·{' '}
                  {subject || 'All subjects'} · {count(rows.length, 'action')} · Records as of{' '}
                  {asOf}
                </p>
                {rows.map((a) => (
                  <div key={a.key}>
                    {byKey.get(a.key)?.reviewed ? 'Reviewed · ' : '□ '}
                    <b>{a.student.name}</b> · {a.student.classId} · {a.subject} · {a.topic} ·{' '}
                    {a.stage} {a.due && (a.stage === 'Teach' ? 'scheduled ' : 'due ') + a.due}{' '}
                    {a.ownerId &&
                      ' · Owner ' +
                        (a.ownerId === user.id
                          ? user.name
                          : (data.users.find((t) => t.id === a.ownerId)?.name ?? 'Assigned staff'))}
                    {a.decision &&
                      ' · ' + a.decision.document.route + ' · Review ' + a.decision.document.review}
                    {a.needsDecision && ' · Decision needed'}
                    {a.detail && ' · Review approach'}
                    {list === 'alerts' && a.gapSince && ' · Open since ' + a.gapSince}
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

function Task({
  action: a,
  day,
  reminder,
  toggle,
  staff,
}: {
  action: Action;
  day: string;
  reminder?: Reminder;
  toggle: StaffFeed['toggle'];
  staff?: User[];
}) {
  const teachers = staff
    ?.filter((t) => t.role === 'Teacher' && profileAccess(t, a.student.classId, a.subject))
    .map((t) => t.name);
  const late = a.due && a.due < day;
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
        {teachers && (
          <small>
            {teachers.length
              ? 'Follow up with ' + teachers.join(', ')
              : 'No assigned teacher found'}
          </small>
        )}
      </div>
      <div>
        {reminder && (
          <strong className="ir-label">
            {reminder.label}
            {reminder.reviewed ? ' · Reviewed today' : ''}
          </strong>
        )}
        {reminder?.threshold && (
          <small className="iv-urgent">
            {reminder.days} days open · Since {a.gapSince} · {reminder.threshold}-day alert
          </small>
        )}
        <strong className={late ? 'iv-urgent' : ''}>
          {a.stage} {late ? '· Overdue' : a.due === day ? '· Today' : ''}
        </strong>
        {a.due && (
          <span>
            {a.stage === 'Teach' ? 'Lesson date ' : 'Due '}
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
        <Link className="btn btn-secondary" to={reminder?.href ?? a.href}>
          {reminder?.action ?? a.action}
          <ArrowRight size={15} />
        </Link>
        {reminder?.href === a.profile ? (
          <Link to={a.href}>{a.action}</Link>
        ) : (
          <Link to={a.profile}>View profile</Link>
        )}
        {reminder && (
          <button className="ir-review" onClick={() => toggle(reminder)}>
            {reminder.reviewed ? 'Undo review' : 'Mark reviewed'}
          </button>
        )}
      </div>
      <GapDecision action={a} />
    </article>
  );
}
