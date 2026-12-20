import { useEffect, useMemo, useRef, useState } from 'react';
import { today } from '../data';
import { useStore } from '../store';
import {
  enqueueReview,
  exchange,
  importLocalReviews,
  latestReviews,
  readReviews,
  reviewKey,
  syncReviews,
  type ReviewState,
} from './reviewSync';
import type { Reminder } from './reminders';

interface Props {
  owner: string;
  role: string;
  year: string;
  day: string;
  cacheKey: string;
  tokens: string[];
}
export function useReviewSync({ owner, role, year, day, cacheKey, tokens }: Props) {
  const { connected, notify } = useStore();
  const scope = useMemo(() => ({ owner, role }), [owner, role]);
  const [keys, setKeys] = useState(new Map<string, string>());
  const [records, setRecords] = useState<{
    day: string;
    states: Map<string, ReviewState>;
    pending: number;
  }>();
  const [warning, warn] = useState('');
  const [reload, update] = useState(0);
  const memoryOnly = useRef(false);
  useEffect(() => {
    let active = true;
    void Promise.all(tokens.map(async (token) => [token, await reviewKey(year, token)] as const))
      .then((values) => {
        if (active) setKeys(new Map(values));
      })
      .catch(() => {
        if (active) warn('Review status unavailable. Open AOS over a secure connection.');
      });
    return () => {
      active = false;
    };
  }, [year, tokens]);
  useEffect(() => {
    let active = true;
    let readVersion = 0;
    let running = false;
    async function read() {
      const revision = ++readVersion;
      const current = await readReviews(scope, day);
      if (active && revision === readVersion) setRecords({ day, ...current });
    }
    const changed = () => {
      if (active) void read().catch(() => warn('Could not read saved reviews.'));
    };
    async function refresh() {
      if (!active || running || document.visibilityState === 'hidden') return;
      running = true;
      try {
        if (memoryOnly.current) {
          if (!connected) return;
          const states = latestReviews(await exchange(scope, day, []));
          if (active) setRecords({ day, states, pending: 0 });
        } else if (connected) {
          await syncReviews(scope, day);
          if (active) warn('');
        }
      } catch {
        if (active) warn('Could not refresh reviews. AOS will retry automatically.');
      } finally {
        running = false;
      }
    }
    async function load() {
      try {
        await importLocalReviews(scope, cacheKey + ':reviewed', year, day);
        if (active) await read();
      } catch {
        memoryOnly.current = true;
        if (active) warn('Device storage unavailable. Reviews require a connection.');
      }
      if (active) await refresh();
    }
    void load();
    const timer = setInterval(refresh, 20000);
    window.addEventListener('focus', refresh);
    window.addEventListener('aos-reviews-synced', changed);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('aos-reviews-synced', changed);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [scope, day, cacheKey, connected, year, reload]);
  const current = records?.day === day ? records : undefined;
  const seen = new Set<string>();
  for (const [token, key] of keys) if (current?.states.get(key)?.reviewed) seen.add(token);
  async function toggle(reminder: Reminder) {
    if (day !== today()) return notify('The day has changed. Refresh the daily list.');
    try {
      const key = keys.get(reminder.token) ?? (await reviewKey(year, reminder.token));
      const at = Math.max(Date.now(), (current?.states.get(key)?.at ?? 0) + 1);
      if (at >= Date.parse(day) + 86400000) throw Error('Date changed');
      const change = { key, at, reviewed: !reminder.reviewed };
      if (memoryOnly.current) {
        const states = latestReviews(await exchange(scope, day, [change]));
        setRecords({ day, states, pending: 0 });
        return;
      }
      await enqueueReview(scope, { ...change, day });
      window.dispatchEvent(new Event('aos-reviews-synced'));
      if (connected) {
        try {
          await syncReviews(scope, day);
          warn('');
        } catch {
          warn('AOS will retry saved reviews automatically.');
        }
      }
    } catch {
      notify('Review could not be saved. Check your connection and try again.');
    }
  }
  const status = current?.pending
    ? current.pending +
      ' review ' +
      (current.pending === 1 ? 'change' : 'changes') +
      ' saved on this device, waiting to sync.'
    : warning;
  return { seen, toggle, status, refreshReviews: () => update((n) => n + 1) };
}
