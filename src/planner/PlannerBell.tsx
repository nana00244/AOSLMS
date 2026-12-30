import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CheckCheck, ChevronRight, RefreshCw } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Button, Modal } from '../components/ui';
import { invokeBackend } from '../backend';
import './alerts.css';

type Alert = {
  id: string;
  plan_id: string;
  event: 'submitted' | 'comment' | 'approved' | 'returned';
  is_scheme: boolean;
  term: number;
  week: number | null;
  class_id: string;
  subject: string;
  author: string;
  created_at: string;
  read_at: string | null;
};
function title(a: Alert) {
  const work = a.is_scheme ? 'term scheme and lessons' : 'week ' + a.week + ' lesson';
  switch (a.event) {
    case 'submitted':
      return a.author + ' submitted a ' + work + ' for review';
    case 'comment':
      return 'New comment on your ' + work;
    case 'approved':
      return 'Your ' + work + (a.is_scheme ? ' were' : ' was') + ' approved';
    case 'returned':
      return 'Corrections requested for your ' + work;
  }
}
export function PlannerBell({ userId, year }: { userId: string; year: string }) {
  const [items, set] = useState<Alert[]>([]);
  const [visible, show] = useState(false);
  const [error, warn] = useState(false);
  const [loaded, done] = useState(false);
  const [marking, mark] = useState(false);
  const seq = useRef(0);
  const location = useLocation();
  const fetchAlerts = useCallback(
    async (read?: string[]) => {
      const token = ++seq.current;
      if (read) mark(true);
      try {
        const data = await invokeBackend('planner-notifications', { year, read }, userId);
        if (token !== seq.current) return;
        if (!Array.isArray(data?.items)) throw Error();
        set(data.items);
        warn(false);
      } catch {
        if (token === seq.current) warn(true);
      } finally {
        if (token === seq.current) {
          done(true);
          mark(false);
        }
      }
    },
    [userId, year],
  );
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) void fetchAlerts();
    };
    sync();
    const timer = window.setInterval(sync, 60000);
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      seq.current++;
      clearInterval(timer);
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [fetchAlerts]);
  const unread = items.filter((a) => !a.read_at);
  const count = unread.length;
  return (
    <>
      <button
        type="button"
        className="notification planner-bell"
        aria-label={'Planner notifications' + (count ? ', ' + count + ' unread' : '')}
        title="Planner notifications and school updates"
        onClick={() => {
          show(true);
          void fetchAlerts();
        }}
      >
        <Bell size={19} />
        {count > 0 && <span>{count === 50 ? '50+' : count}</span>}
      </button>
      {visible &&
        createPortal(
          <Modal title="Planner notifications" onClose={() => show(false)}>
            <div className="review-alerts">
              <div className="review-alert-tools">
                <Button variant="ghost" disabled={marking} onClick={() => void fetchAlerts()}>
                  <RefreshCw size={15} />
                  Refresh
                </Button>
                {!!count && (
                  <Button
                    variant="secondary"
                    disabled={marking}
                    onClick={() => void fetchAlerts(unread.map((a) => a.id))}
                  >
                    <CheckCheck size={16} />
                    Mark shown as read
                  </Button>
                )}
              </div>
              {error ? (
                <p role="alert">
                  Could not refresh notifications. Check your connection and try again.
                </p>
              ) : !loaded ? (
                <p role="status">Loading notifications…</p>
              ) : !items.length ? (
                <p>No planner notifications this school year.</p>
              ) : null}
              {items.map((a) => (
                <Link
                  key={a.id}
                  className="review-alert"
                  data-unread={!a.read_at}
                  to={
                    '/teacher-planner?term=' + a.term + '&notice=' + encodeURIComponent(a.plan_id)
                  }
                  target={location.pathname === '/teacher-planner' ? '_blank' : undefined}
                  rel="noopener"
                  onClick={() => {
                    if (!a.read_at) void fetchAlerts([a.id]);
                    show(false);
                  }}
                >
                  <span>
                    {!a.read_at && <small>Unread · </small>}
                    <strong>{title(a)}</strong>
                    <br />
                    {a.class_id} · {a.subject} · Term {a.term}
                    <br />
                    <small>{new Date(a.created_at).toLocaleString()}</small>
                  </span>
                  <ChevronRight size={17} />
                </Link>
              ))}
              <Link to="/community" onClick={() => show(false)}>
                Open school updates
              </Link>
            </div>
          </Modal>,
          document.body,
        )}
    </>
  );
}
