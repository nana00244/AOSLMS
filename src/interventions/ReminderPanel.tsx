import { PendingEvidence } from '../recovery/PendingEvidence';
import { Link } from 'react-router-dom';
import { BellRing, CalendarCheck, ChevronRight } from 'lucide-react';
import { StaffActions, type StaffFeed } from './StaffActions';
import './reminders.css';

export default function ReminderPanel() {
  return <StaffActions overview>{(feed) => <Preview {...feed} />}</StaffActions>;
}

function Preview({
  user,
  day,
  alerts,
  daily,
  reviewStatus,
  snapshot,
  busy,
  warning,
  result,
}: StaffFeed) {
  const head = user.role === 'Administrator';
  const rows = head ? alerts : daily;
  const waiting = rows.filter((r) => !r.reviewed);
  const path = '/interventions?list=' + (head ? 'alerts' : 'today');
  const ready = snapshot && (!head || Array.isArray(snapshot.gapStarts));
  const date = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Africa/Accra',
  }).format(new Date(day));
  return (
    <section
      className="ir-panel"
      aria-labelledby="ir-heading"
      data-alert={head && !!waiting.length}
    >
      <header>
        <div>
          {head ? <BellRing size={20} /> : <CalendarCheck size={20} />}
          <h2 id="ir-heading">{head ? 'Headteacher alerts' : 'Today’s interventions'}</h2>
          <span>{date}</span>
        </div>
        <Link to={path}>
          {head ? 'Review alerts' : 'Open daily list'} <ChevronRight size={15} />
        </Link>
      </header>
      <PendingEvidence compact />
      <div role="status">
        {reviewStatus && <p>{reviewStatus}</p>}
        {warning && (
          <p>
            {warning}{' '}
            {snapshot &&
              'Last update ' +
                new Date(snapshot.asOf).toLocaleString('en-GB', { timeZone: 'Africa/Accra' }) +
                ' GMT.'}
          </p>
        )}
        {!!result?.missing && <p>Some active learners are missing. Refresh school records.</p>}
        {!ready ? (
          <p>
            {busy
              ? 'Checking intervention records…'
              : 'Reconnect and refresh the intervention dashboard to load reminders.'}
          </p>
        ) : waiting.length ? (
          <p>
            <b>
              {waiting.length}{' '}
              {head
                ? waiting.length === 1
                  ? 'persistent gap'
                  : 'persistent gaps'
                : waiting.length === 1
                  ? 'action'
                  : 'actions'}{' '}
              to review
            </b>
            {head
              ? ' · Check progress with the assigned teachers.'
              : ' · Open the daily list to review or print the next steps.'}
          </p>
        ) : (
          <p>
            {rows.length
              ? 'All current reminders reviewed for today.'
              : !result?.checked
                ? 'No skill evidence available yet.'
                : head
                  ? 'No persistent gaps in the available records.'
                  : 'No interventions due today in the available records.'}
          </p>
        )}
      </div>
      {ready &&
        waiting.slice(0, 3).map(({ item, label, days, href, action }) => (
          <Link className="ir-preview" key={item.key} to={href}>
            <strong>
              {item.student.name} · {item.student.classId}
            </strong>
            <span>
              {item.subject} · {item.topic}
            </span>
            <b>{head ? days + ' days open' : label}</b>
            <span>
              {action} <ChevronRight size={14} />
            </span>
          </Link>
        ))}
      {head && (
        <footer>
          <Link to="/interventions?list=today">
            Today’s school actions ({daily.filter((r) => !r.reviewed).length})
          </Link>
        </footer>
      )}
    </section>
  );
}
