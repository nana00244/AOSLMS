import { useEffect, useState } from 'react';
import { useOfflineApp } from '../offlineApp';
import { backup, useStore } from '../store';
import './offline-status.css';
import type { inventory } from '../syncInventory';
import { campusId } from '../supabase';
import { invokeBackend } from '../backend';
import { Link } from 'react-router-dom';

export function OfflineStatus() {
  const {
    connected,
    workspaceCached,
    cacheError,
    pendingCount,
    data,
    role,
    user,
    retrySaves,
    workspaceRevision,
  } = useStore();
  const [health, showHealth] = useState('');
  const shell = useOfflineApp();
  const [persistent, setPersistent] = useState(false);
  const [storageMessage, setStorageMessage] = useState('');
  useEffect(() => {
    void navigator.storage
      ?.persisted?.()
      .then(setPersistent)
      .catch(() => {});
  }, []);
  const [state, set] = useState<{
    owner: string;
    summary: Awaited<ReturnType<typeof inventory>>;
  }>();
  const [problem, warn] = useState('');
  const [running, busy] = useState(false);
  const [last, stamp] = useState('');
  const [version, refresh] = useState(0);
  const summary = state?.owner === user?.id ? state?.summary : undefined;
  const total = Math.max(pendingCount, summary?.total ?? 0);
  useEffect(() => {
    if (!user) return;
    let live = true;
    const update = () => refresh((v) => v + 1);
    const events = [
      'focus',
      'aos-hub-synced',
      'aos-recovery-changed',
      'aos-family-changed',
      'aos-family-synced',
      'aos-reviews-synced',
      'aos-recovery-synced',
    ];
    events.forEach((e) => window.addEventListener(e, update));
    const timer = setInterval(() => {
      if (!document.hidden) update();
    }, 45000);
    void import('../syncInventory')
      .then((m) => m.inventory(user))
      .then((snapshot) => {
        if (live) {
          set({ owner: user.id, summary: snapshot });
          warn('');
        }
      })
      .catch(() => {
        if (live) warn('Device queues unavailable. Check browser storage before leaving.');
      });
    return () => {
      live = false;
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, update));
    };
  }, [user?.id, user?.role, connected, version, pendingCount, workspaceRevision]);
  useEffect(() => {
    stamp('');
    if (!user) return;
    let live = true;
    try {
      stamp(localStorage.getItem('aos-last-confirmed-' + user.id) ?? '');
    } catch {}
    const confirmed = () => {
      if (live) {
        const now = new Date().toISOString();
        stamp(now);
        try {
          localStorage.setItem('aos-last-confirmed-' + user.id, now);
        } catch {}
      }
    };
    const events = [
      'aos-family-synced',
      'aos-recovery-synced',
      'aos-workspace-synced',
      'aos-all-synced',
    ];
    events.forEach((e) => window.addEventListener(e, confirmed));
    return () => {
      live = false;
      events.forEach((e) => window.removeEventListener(e, confirmed));
    };
  }, [user?.id]);
  async function retry() {
    if (!user) return;
    busy(true);
    warn('');
    try {
      const result = await (await import('../syncInventory')).retryAll(user, retrySaves);
      set({ owner: user.id, summary: result });
      if (!result.total) {
        window.dispatchEvent(new Event('aos-all-synced'));
        setStorageMessage('No outstanding saves found.');
      } else setStorageMessage('Some changes still need confirmation. Check the queues above.');
    } catch {
      setStorageMessage('Sync incomplete. Check your connection and review pending changes.');
    } finally {
      busy(false);
      refresh((v) => v + 1);
    }
  }
  const prepared = shell.status === 'ready' && workspaceCached && !cacheError;
  return (
    <details
      className="offline-status"
      onToggle={(e) => {
        if (e.currentTarget.open) refresh((v) => v + 1);
      }}
    >
      <summary>
        Synchronisation centre ·{' '}
        <span role="status" aria-live="polite">
          {!connected
            ? 'Offline — working on this device'
            : problem
              ? 'Check device storage'
              : total
                ? `${total} save${total === 1 ? '' : 's'} waiting to sync`
                : prepared
                  ? 'Ready for offline use'
                  : 'Offline preparation incomplete'}
        </span>
      </summary>
      <div>
        {problem && <p role="alert">{problem}</p>}
        {summary && (
          <>
            <div className="sync-grid">
              {summary.rows.map((r) => (
                <div key={r.label}>
                  <span>{r.label}</span>
                  <b>{r.count ? r.count + ' pending' : 'Clear'}</b>
                </div>
              ))}
            </div>
            <p>
              {total
                ? total + ' pending saves. A save may affect several categories.'
                : 'No pending changes on this device.'}{' '}
              {last
                ? 'Last successful sync · ' + new Date(last).toLocaleString()
                : 'No confirmed sync recorded on this device yet.'}
            </p>
            {summary.conflicts > 0 && (
              <p role="alert">
                {summary.conflicts} school saves need review. Open Pending saves below.
              </p>
            )}
            {summary.blocked > 0 && (
              <p role="alert">
                {summary.blocked} learning changes need review.{' '}
                <Link to="/learning-recovery">Resolve in Learning recovery</Link>
              </p>
            )}
          </>
        )}
        <p>
          App files · {shell.status === 'ready' ? 'Available' : 'Preparing'} &nbsp; School workspace
          · {workspaceCached && !cacheError ? 'Available' : 'Unavailable'} &nbsp; Confirmed revision
          · {workspaceRevision ?? 'Unknown'}
        </p>
        <button type="button" disabled={!connected || running} onClick={() => void retry()}>
          {running ? 'Checking queues…' : 'Sync all changes'}
        </button>
        <p>
          {prepared
            ? 'This app and your account’s workspace are saved on this device. Reopen the same link in this browser while signed in. Keep the app open after reconnecting until pending saves clear.'
            : 'Stay online and sign in until the app and workspace finish saving on this device. Offline access is available from the published HTTPS app.'}
        </p>
        <p>
          Attendance, coursework, reports, and school ledger edits are saved locally first. Account
          changes, AI, new file uploads, and server-graded activities need internet. Conflicting
          changes remain pending for review.
        </p>
        {cacheError && <p role="alert">{cacheError}</p>}
        {shell.updateAvailable && (
          <p>
            An app update is ready. Finish editing, then close all app tabs and reopen while online
            to install it.
          </p>
        )}
        <p>
          {persistent
            ? 'Persistent browser storage is enabled.'
            : 'Browser storage may be cleared automatically. Request persistent storage and keep a separate backup.'}{' '}
          Clearing site data, private browsing, or losing this device can remove unsynced work.
        </p>
        {!persistent && (
          <button
            type="button"
            onClick={async () => {
              try {
                const granted = await navigator.storage?.persist?.();
                setPersistent(Boolean(granted));
                setStorageMessage(
                  granted
                    ? 'Persistent storage enabled.'
                    : 'The browser did not grant persistent storage. Keep a separate backup.',
                );
              } catch {
                setStorageMessage('Persistent storage is unavailable in this browser.');
              }
            }}
          >
            Protect offline storage
          </button>
        )}
        {role === 'Administrator' && !campusId && user && (
          <>
            <button
              type="button"
              disabled={!connected}
              onClick={async () => {
                showHealth('Checking recovery points…');
                try {
                  const result = await invokeBackend(
                    'proprietor',
                    { action: 'primary-backup-status' },
                    user.id,
                  );
                  const label =
                    result.failed ||
                    !result.last ||
                    Date.now() - Date.parse(result.last) > 36 * 3600000
                      ? 'Backup needs attention'
                      : result.waiting || !result.checked
                        ? 'Verification pending'
                        : 'Backup verified';
                  showHealth(
                    label +
                      ' · ' +
                      (result.last ? new Date(result.last).toLocaleString() : 'No recovery point') +
                      ' · ' +
                      result.waiting +
                      ' files awaiting verification',
                  );
                } catch {
                  showHealth(
                    'Unable to check backup health. Reconnect and verify administrator access.',
                  );
                }
              }}
            >
              Check automatic backup
            </button>
            {health && <p role="status">{health}</p>}
          </>
        )}
        {role === 'Administrator' && (
          <button
            type="button"
            onClick={() =>
              void backup(data).catch(() => setStorageMessage('Backup download failed.'))
            }
          >
            Download workspace backup
          </button>
        )}
        {storageMessage && <p role="status">{storageMessage}</p>}
      </div>
    </details>
  );
}
