import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { State } from '../data';
import { BackendError } from '../backend';
import { authStorageKey } from '../supabase';
import { emptyInputs, resume, schema, type Inputs } from './inputs';
import type { Remote, reportingApi } from './cloud';

const cache = z.object({
  version: z.number().int().nonnegative(),
  dirty: z.boolean(),
  inputs: schema,
  changedAt: z.string().nullable(),
});
type Draft = z.infer<typeof cache>;
function initial(key: string, owner: string, state: State): Draft {
  const base = { version: 0, dirty: false, changedAt: null, inputs: emptyInputs(state) };
  try {
    const saved = localStorage.getItem(key);
    if (saved) return cache.parse(JSON.parse(saved));
    // Older releases also stored untouched defaults in sessionStorage. Never
    // publish those over a shared draft just because this device upgraded.
    const legacy = sessionStorage.getItem(
      JSON.stringify(['aos-ghana-report-v1', owner, state.settings.name, state.settings.year]),
    );
    if (legacy) {
      const inputs = resume(state.settings, legacy);
      return {
        ...base,
        inputs,
        dirty: JSON.stringify(inputs) !== JSON.stringify(schema.parse(base.inputs)),
      };
    }
  } catch {
    /* Keep the cloud copy authoritative if storage is blocked. */
  }
  return base;
}
const same = (a: Inputs, b: Inputs) =>
  JSON.stringify(schema.parse(a)) === JSON.stringify(schema.parse(b));

export function useReportingDraft(
  owner: string,
  state: State,
  online: boolean,
  api: ReturnType<typeof reportingApi>,
) {
  const key = JSON.stringify([authStorageKey, 'ghana-draft-2', owner, state.settings.year]);
  const [draft, render] = useState(() => initial(key, owner, state));
  const current = useRef(draft);
  const [conflict, showConflict] = useState<Remote>();
  const [busy, working] = useState(false);
  const [problem, fail] = useState('');
  const [storageError, warn] = useState(false);
  const [loaded, ready] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(true);
  const blocked = useRef(false);
  function apply(next: Draft) {
    current.current = next;
    render(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      warn(false);
    } catch {
      warn(true);
    }
  }
  function set(inputs: Inputs) {
    apply({ ...current.current, inputs, dirty: true });
  }
  function resolve(remote: Remote, keep: boolean) {
    if (!remote.inputs) return;
    blocked.current = false;
    showConflict(undefined);
    fail('');
    apply({
      version: remote.version,
      changedAt: remote.changedAt,
      inputs: keep ? current.current.inputs : remote.inputs,
      dirty: keep,
    });
  }
  function reconcile(remote: Remote) {
    const here = current.current;
    if (remote.inputs) {
      if (here.dirty && !same(here.inputs, remote.inputs)) {
        if (here.version !== remote.version) {
          blocked.current = true;
          showConflict(remote);
        }
        return;
      }
      if (here.dirty || here.version !== remote.version || !same(here.inputs, remote.inputs))
        resolve(remote, false);
    } else if (here.version > 0) throw Error('Cloud draft unavailable.');
  }
  async function sync() {
    if (lock.current || !navigator.onLine || blocked.current) return;
    lock.current = true;
    working(true);
    fail('');
    try {
      if (!current.current.dirty || !loaded) {
        const remote = await api.read();
        if (!mounted.current) return;
        reconcile(remote);
        ready(true);
      }
      const sent = current.current;
      if (!sent.dirty || blocked.current) return;
      const receipt = await api.save(sent.inputs, sent.version);
      if (!mounted.current) return;
      const latest = current.current;
      apply({ ...latest, ...receipt, dirty: latest.inputs !== sent.inputs });
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof BackendError && e.status === 409) {
        try {
          const newest = await api.read();
          if (!mounted.current) return;
          if (newest.version === current.current.version)
            fail('The school year may have changed. Refresh school records.');
          else reconcile(newest);
        } catch {
          fail('A newer draft may exist. Retry to compare versions.');
        }
      } else fail('Supabase sync unavailable. Retry when connected.');
    } finally {
      lock.current = false;
      if (mounted.current) working(false);
    }
  }
  const task = useRef(sync);
  useEffect(() => {
    task.current = sync;
  });
  useEffect(() => {
    mounted.current = true;
    if (online) void task.current();
    const refresh = () => {
      if (online && document.visibilityState === 'visible') void task.current();
    };
    const timer = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      // A quick route change must not cancel the last debounced edit.
      const pending = current.current;
      if (online && pending.dirty && !lock.current && !blocked.current)
        void api.save(pending.inputs, pending.version).catch(() => {
          /* persisted locally for reconciliation */
        });
    };
  }, [api, online]);
  useEffect(() => {
    if (!online || busy || !draft.dirty || conflict || problem) return;
    const timer = setTimeout(() => void task.current(), 650);
    return () => clearTimeout(timer);
  }, [online, busy, draft, conflict, problem]);
  return { draft, set, sync, busy, conflict, resolve, storageError, problem, loaded };
}
