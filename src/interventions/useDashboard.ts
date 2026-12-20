import { useEffect, useState } from 'react';
import { invokeBackend, isAccessDenied, isMfaRequired } from '../backend';
import { learningTransaction as store } from '../learningHub/offlineHub';
import { pendingFamily } from '../learnerProfile/api';
import type { FamilyLink } from '../learnerProfile/familyModel';
import type { Snapshot } from './model';
import { useStore } from '../store';
import { today } from '../data';

function valid(data: Snapshot | undefined): data is Snapshot {
  return (
    !!data &&
    [data.pupils, data.family, data.plans, data.attempts].every(Array.isArray) &&
    Number.isFinite(Date.parse(data.asOf))
  );
}

export function useDashboard(owner: string, key: string, overview = false) {
  const { connected, workspaceRevision } = useStore();
  const [version, setVersion] = useState(0);
  const [busy, loading] = useState(true);
  const [warning, warn] = useState('');
  const [snapshot, show] = useState<Snapshot>();
  const [pending, setPending] = useState<FamilyLink[]>([]);
  const [day, setDay] = useState(today);
  const refresh = () => setVersion((n) => n + 1);
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible') {
        setDay(today());
        refresh();
      }
    };
    const timer = setInterval(check, overview ? 300000 : 90000);
    const midnight = setTimeout(
      () => {
        setDay(today());
        refresh();
      },
      Date.parse(day + 'T00:00:00Z') + 86400000 - Date.now() + 100,
    );
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    window.addEventListener('aos-family-synced', refresh);
    window.addEventListener('aos-recovery-synced', refresh);
    return () => {
      clearInterval(timer);
      clearTimeout(midnight);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      window.removeEventListener('aos-family-synced', refresh);
      window.removeEventListener('aos-recovery-synced', refresh);
    };
  }, [day, overview]);
  useEffect(() => {
    let active = true;
    async function load() {
      loading(true);
      let storageIssue = '';
      const local = await pendingFamily(owner).catch(() => {
        storageIssue = 'Device changes could not be read. ';
        return [];
      });
      if (!active) return;
      setPending(local);
      try {
        if (!connected) throw Error('Offline');
        const data = await invokeBackend(
          'learning-hub',
          { action: 'intervention-dashboard' },
          owner,
        );
        if (!active) return;
        if (!valid(data)) throw Error('Incomplete records');
        show(data);
        warn(storageIssue);
        await store('readwrite', (s) => s.put(data, key)).catch(() => {
          if (active) warn('Showing online records. Could not save an offline copy.');
        });
      } catch (e) {
        if (!active) return;
        if (isAccessDenied(e) || isMfaRequired(e)) {
          show(undefined);
          warn('Access changed. Refresh school records before continuing.');
          await store('readwrite', (s) => s.delete(key)).catch(() => {});
          return;
        }
        const cached = await store<Snapshot | undefined>('readonly', (s) => s.get(key)).catch(
          () => undefined,
        );
        if (!active) return;
        if (valid(cached)) show((old) => old ?? cached);
        warn(
          storageIssue +
            (connected ? 'Unable to refresh. ' : 'Offline. ') +
            'Only previously loaded records and local family changes can be shown.',
        );
      } finally {
        if (active) loading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [owner, key, connected, workspaceRevision, version]);
  return { busy, warning, snapshot, pending, refresh, connected, day };
}
