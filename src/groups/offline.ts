import { learningTransaction as transaction } from '../learningHub/offlineHub';
import type { Home, Workspace, Records } from './model';
import { verifyRecords } from './model';
import { retainedAccountId, retainedAssuranceLevel } from '../supabase';

type Device = {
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
  retainedAccountId() === owner && retainedAssuranceLevel() === 'aal2';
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
  async clear() {
    if (this.count) throw Error('Sync or review pending entries before clearing this device.');
    await this.persist(undefined);
  }
  async discard(id: string) {
    const d = this.current;
    if (!d) return;
    const pending = { ...d.pending };
    delete pending[id];
    const schools = { ...d.schools };
    delete schools[id];
    await this.persist({ ...d, pending, schools });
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
      schools: Record<string, Workspace> = {};
    this.conflicts = [];
    const active = home.campuses.filter((c) => c.active && c.kind === 'hosted');
    for (const c of active) {
      const local = d?.schools[c.id];
      const fresh: Workspace = await this.send({ action: 'open', campus: c.id });
      if (pending[c.id] && local) {
        if (local.setup.year === fresh.setup.year && sameRecords(local.records, fresh.records)) {
          delete pending[c.id];
        } else if (
          local.revision === fresh.revision &&
          local.setup.year === fresh.setup.year &&
          local.setup.term === fresh.setup.term
        ) {
          const result = await this.send({
            action: 'save',
            campus: c.id,
            revision: local.revision,
            records: local.records,
          });
          fresh.revision = result.revision;
          fresh.records = local.records;
          delete pending[c.id];
        } else {
          this.conflicts.push(c.id);
          schools[c.id] = local;
          continue;
        }
      }
      schools[c.id] = fresh;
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
    if (body.action === 'save' && d) {
      const local = d.schools[body.campus];
      if (!local || body.revision !== local.revision)
        throw Error('Refresh the directory and reopen this register.');
      verifyRecords(body.records, local.setup, local.records);
      if (!navigator.onLine && !usable(d, this.owner))
        throw Error('Reconnect and verify your sign-in.');
      const updated = { ...local, records: body.records, learners: body.records.pupils.length };
      const home = {
        ...d.home,
        campuses: d.home.campuses.map((c) =>
          c.id === body.campus ? { ...c, learners: updated.learners } : c,
        ),
      };
      await this.persist({
        ...d,
        home,
        schools: { ...d.schools, [body.campus]: updated },
        pending: { ...d.pending, [body.campus]: crypto.randomUUID() },
      });
      if (!navigator.onLine) return { revision: local.revision, queued: true };
      await this.sync();
      return {
        revision: this.current!.schools[body.campus].revision,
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
