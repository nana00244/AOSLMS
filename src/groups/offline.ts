import { learningTransaction as transaction } from '../learningHub/offlineHub';
import type { Home, Workspace, Records } from './model';
import { BackendError } from '../backend';
import { verifyRecords } from './model';
import { retainedAccountId, retainedAssuranceLevel } from '../supabase';

import { batches, upload, applyEdit, valueFor, tag, type Patch, type Collision } from './patch';
type Device = {
  queues?: Record<string, Patch[]>;
  progress?: Record<string, Pick<Collision, 'edit' | 'room'>[]>;
  held?: Record<string, Collision[]>;
  owner: string;
  checked: number;
  home: Home;
  schools: Record<string, Workspace>;
  pending: Record<string, string>;
  stamp: string;
};
type Send = (body: unknown) => Promise<any>;
const key = (owner: string) => JSON.stringify(['proprietor-v1', owner]);
const read = (owner: string): Promise<Device | undefined> =>
  transaction('readonly', (store) => store.get(key(owner)));
const lifetime = 7 * 86400000;
export const authorised = (owner: string) =>
  retainedAccountId('proprietor') === owner && retainedAssuranceLevel() === 'aal2';
export function sameRecords(a: Records, b: Records) {
  const equal = (x: Record<string, unknown>, y: Record<string, unknown>) =>
    Object.keys(x).length === Object.keys(y).length && Object.keys(x).every((k) => x[k] === y[k]);
  return (
    a.pupils.length === b.pupils.length &&
    a.pupils.every((v, i) => equal(v, b.pupils[i])) &&
    equal(a.marks, b.marks) &&
    equal(a.register, b.register)
  );
}
export function usable(d: Device, owner: string) {
  const age = Date.now() - d.checked;
  return d.owner === owner && age >= 0 && age < lifetime && authorised(owner);
}
export async function lockOffline(owner: string) {
  await transaction('readwrite', (store) => {
    const request = store.get(key(owner));
    request.onsuccess = () => {
      const d: Device = request.result;
      if (!d) return;
      if (!Object.keys(d.pending).length) store.delete(key(owner));
      else store.put({ ...d, checked: 0, stamp: crypto.randomUUID() }, key(owner));
    };
    return request;
  });
}
export class GroupDevice {
  current?: Device;
  conflicts: string[] = [];
  constructor(
    readonly owner: string,
    readonly send: Send,
    readonly update: () => void,
  ) {}
  private async persist(next: Device | undefined) {
    const stamp = this.current?.stamp;
    if (next) next = { ...next, stamp: crypto.randomUUID() };
    await transaction('readwrite', (store) => {
      const r = store.get(key(this.owner));
      r.onsuccess = () => {
        if (r.result?.stamp !== stamp) {
          store.transaction.abort();
          return;
        }
        if (next) store.put(next, key(this.owner));
        else store.delete(key(this.owner));
      };
      return r;
    }).catch(() => {
      throw Error(
        'Could not update the local copy. Check free space and reload if another tab changed it.',
      );
    });
    this.current = next;
    this.update();
  }
  get count() {
    return Object.keys(this.current?.pending ?? {}).length;
  }
  async removeSchool(id: string, command: unknown) {
    this.current = await read(this.owner);
    if (this.current?.pending[id])
      throw Error('Sync this register in School groups before deleting the school.');
    const result = await this.send(command);
    if (!result?.deleted) throw Error('Deletion was not confirmed. Refresh the school list.');
    if (this.current) await this.discard(id, true);
  }
  async clear() {
    if (this.count) throw Error('Sync or review pending entries before clearing this device.');
    await this.persist(undefined);
  }
  async discard(id: string, removed = false) {
    const d = this.current;
    if (!d) return;
    const pending = { ...d.pending };
    delete pending[id];
    const schools = { ...d.schools };
    const queues = { ...d.queues },
      held = { ...d.held };
    delete queues[id];
    delete held[id];
    delete schools[id];
    const progress = { ...d.progress };
    delete progress[id];
    const project = d.home.campuses.find((c) => c.id === id)?.project;
    const home = removed
      ? {
          ...d.home,
          campuses: d.home.campuses.filter((c) => c.id !== id),
          reports: d.home.reports.filter((r) => r.report.project !== project),
          outcomes: d.home.outcomes?.filter((row) => row.school !== id),
        }
      : d.home;
    await this.persist({ ...d, home, pending, schools, queues, held, progress });
  }
  async decide(id: string, entry: Collision, useLocal: boolean) {
    const d = this.current!;
    const w = d.schools[id];
    const held = { ...d.held, [id]: d.held![id].filter((x) => x !== entry) },
      pending = { ...d.pending },
      queues = { ...d.queues };
    if (!held[id].length && !queues[id]?.length) delete pending[id];
    let next = w;
    if (useLocal) {
      const records = structuredClone(w.records);
      applyEdit(records, entry.edit);
      verifyRecords(records, w.setup, w.records);
      queues[id] = [...(queues[id] ?? []), ...batches(w, records)];
      pending[id] = crypto.randomUUID();
      next = { ...w, records };
    }
    await this.persist({ ...d, held, pending, queues, schools: { ...d.schools, [id]: next } });
  }
  async sync(enable = false) {
    this.current = await read(this.owner);
    const d = this.current;
    if (!navigator.onLine) {
      if (!d || !usable(d, this.owner))
        throw Error('Connect and verify this account to refresh offline access.');
      this.update();
      return d.home;
    }
    let home: Home = await this.send({ action: 'home' });
    if (!home.id || (!d && !enable)) return home;
    if (d && (home.id !== d.home.id || home.role !== d.home.role))
      throw Error('Group access changed. Reconnect with the original account.');
    const pending = { ...d?.pending },
      queues = { ...d?.queues },
      held = { ...d?.held },
      schools: Record<string, Workspace> = {};
    this.conflicts = [];
    const active = home.campuses.filter((c) => c.active && c.kind === 'hosted');
    for (const c of active) {
      if (c.kind !== 'hosted') continue;
      const local = d?.schools[c.id];
      if (local && pending[c.id]) {
        if (
          local.setup.year !== c.setup.year ||
          local.setup.term !== c.setup.term ||
          (local.reset_revision ?? 0) !== (c.reset_revision ?? 0)
        ) {
          this.conflicts.push(c.id);
          schools[c.id] = local;
          continue;
        }
        if (!queues[c.id] && !held[c.id]) {
          // A legacy full-register draft has no before images. Only upgrade at the original revision.
          const fresh: Workspace = await this.send({ action: 'open', campus: c.id });
          if (!sameRecords(local.records, fresh.records) && fresh.revision !== local.revision) {
            this.conflicts.push(c.id);
            schools[c.id] = local;
            continue;
          }
          queues[c.id] = batches(fresh, local.records);
        }
        const { school, held: blocked } = await upload(
          this.send,
          local,
          queues[c.id] ?? [],
          c.revision,
          async (remaining, collisions) => {
            const current = this.current!;
            await this.persist({
              ...current,
              queues: { ...current.queues, [c.id]: remaining },
              progress: { ...current.progress, [c.id]: collisions },
            });
          },
          d?.progress?.[c.id],
        );
        schools[c.id] = school;
        held[c.id] = [
          ...(held[c.id] ?? []).map((x) => ({ ...x, remote: valueFor(school.records, x.edit) })),
          ...blocked,
        ];
        delete queues[c.id];
        if (held[c.id].length) this.conflicts.push(c.id);
        else delete pending[c.id];
      } else
        schools[c.id] =
          local && local.revision === c.revision
            ? local
            : await this.send({ action: 'open', campus: c.id });
    }
    for (const id of Object.keys(pending)) {
      if (!schools[id]) {
        await lockOffline(this.owner);
        throw Error(
          'A school with pending changes is unavailable. Ask the owner to restore access before syncing.',
        );
      }
    }
    if (d && Object.keys(d.pending).length) home = await this.send({ action: 'home' });
    await this.persist({
      owner: this.owner,
      stamp: '',
      checked: Date.now(),
      home: { ...home, events: [], access: [] },
      schools,
      pending,
      queues,
      held,
      progress: Object.fromEntries(
        Object.entries(d?.progress ?? {}).filter(([id]) => queues[id]?.length),
      ),
    });
    return home;
  }
  async request(body: any) {
    const d = this.current;
    if (body.action === 'home') return this.sync();
    if (body.action === 'open' && d && (!navigator.onLine || d.pending[body.campus])) {
      if ((!navigator.onLine && !usable(d, this.owner)) || !d.schools[body.campus])
        throw Error('Reconnect and refresh the register.');
      if (navigator.onLine) await this.send({ action: 'open', campus: body.campus });
      return d.schools[body.campus];
    }
    if (body.action === 'save' && !d) {
      const before: Workspace = body.before;
      const local = { ...before, records: body.records, learners: body.records.pupils.length };
      const result = await upload(this.send, local, batches(before, body.records), before.revision);
      return { ...result.school, collisions: result.held };
    }
    if (body.action === 'save' && d) {
      const local = d.schools[body.campus];
      if (!local || body.revision !== local.revision)
        throw Error('Refresh the directory and reopen this register.');
      verifyRecords(body.records, local.setup, local.records);
      if (!navigator.onLine && !usable(d, this.owner))
        throw Error('Reconnect and verify your sign-in.');
      if (d.pending[body.campus] && !d.queues?.[body.campus] && !d.held?.[body.campus]?.length)
        throw Error('Sync or review the earlier register first.');
      const changes = batches(local, body.records);
      if (
        changes.some((p) =>
          p.edits.some((e) => d.held?.[body.campus]?.some((x) => tag(x.edit) === tag(e))),
        )
      )
        throw Error('Resolve the conflicting entry before editing it again.');
      const updated = { ...local, records: body.records, learners: body.records.pupils.length };
      const home = {
        ...d.home,
        campuses: d.home.campuses.map((c) =>
          c.id === body.campus ? { ...c, learners: updated.learners } : c,
        ),
      };
      await this.persist({
        ...d,
        queues: { ...d.queues, [body.campus]: [...(d.queues?.[body.campus] ?? []), ...changes] },
        home,
        schools: { ...d.schools, [body.campus]: updated },
        pending: { ...d.pending, [body.campus]: crypto.randomUUID() },
      });
      if (!navigator.onLine) return { revision: local.revision, queued: true };
      try {
        await this.sync();
      } catch (error) {
        // The device commit succeeded. Keep transient failures queued for the retry timer.
        if (error instanceof BackendError && error.status < 500 && error.status !== 429)
          throw error;
        return { revision: local.revision, queued: true };
      }
      return {
        ...this.current!.schools[body.campus],
        queued: Boolean(this.current?.pending[body.campus]),
      };
    }
    if (d && body.action === 'open') {
      const latest = await this.send(body);
      await this.persist({ ...d, schools: { ...d.schools, [body.campus]: latest } });
      return latest;
    }
    if (d?.pending[body.campus])
      throw Error('Sync the pending register before changing this school.');
    return this.send(body);
  }
}
