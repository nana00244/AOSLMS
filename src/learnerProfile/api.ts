import { invokeBackend, BackendError } from '../backend';
import { learningTransaction as store, ownerRange } from '../learningHub/offlineHub';
import type { FamilyEntry } from './familyModel';
import { familySchema } from './familyModel';
import type { PlanRecord } from '../studyApi';
import type { HubAttempt } from '../learningHub/types';
import type { Attempt } from '../bece/types';
import type { GradeRow } from './assessmentModel';

export interface EvidenceSet {
  studentId: string;
  classId: string;
  plans: PlanRecord[];
  recommendations?: {
    subject: string;
    skillId: string;
    from: string;
    reason: string;
    route: string;
    year: string;
  }[];
  bece: Attempt[];
  attempts: HubAttempt[];
  years: GradeRow[];
  family: FamilyEntry[];
  contact?: Pick<FamilyEntry, 'preference' | 'language' | 'channel' | 'id'>;
  asOf: string;
}
export const readProfile = (key: string): Promise<EvidenceSet | undefined> =>
  store('readonly', (s) => s.get(key));
export const cacheProfile = (key: string, data: EvidenceSet) =>
  store('readwrite', (s) => s.put(data, key));
export const clearProfile = (key: string) => store('readwrite', (s) => s.delete(key));
export async function fetchProfile(
  owner: string,
  studentId: string,
  classId: string,
): Promise<EvidenceSet> {
  const result = await invokeBackend(
    'learning-hub',
    { action: 'learner-profile', studentId, classId },
    owner,
  );
  if (
    result?.studentId !== studentId ||
    result?.classId !== classId ||
    ![result.plans, result.bece, result.attempts, result.years, result.family].every(
      Array.isArray,
    ) ||
    !Number.isFinite(Date.parse(result.asOf))
  )
    throw Error('Profile data unavailable.');
  return result;
}
const queueKey = (owner: string, id: string) => JSON.stringify(['family', owner, id]);
export const pendingFamily = (owner: string): Promise<FamilyEntry[]> =>
  store('readonly', (s) => s.getAll(ownerRange('family', owner)));
async function send(owner: string, entry: FamilyEntry) {
  const ack = familySchema.parse(
    await invokeBackend('learning-hub', { action: 'family-entry', entry }, owner),
  );
  if (JSON.stringify(ack) !== JSON.stringify(entry)) throw Error('Confirmation mismatch.');
}
export async function queueFamily(owner: string, item: FamilyEntry) {
  const entry = familySchema.parse(item);
  try {
    await store('readwrite', (s) => s.add(entry, queueKey(owner, entry.id)));
    window.dispatchEvent(new Event('aos-family-changed'));
  } catch {
    if (!navigator.onLine)
      throw Error('Device storage unavailable. Keep this page open and retry when connected.');
    await send(owner, entry);
  }
}
// Each operation has a stable ID. Retry activities before their dependent replies.
const running = new Map<string, Promise<void>>();
export function syncFamily(owner: string): Promise<void> {
  const existing = running.get(owner);
  if (existing) return existing;
  const action = (async () => {
    if (!navigator.onLine) return;
    const queue = await pendingFamily(owner);
    let sent = false;
    for (const item of queue.sort(
      (a, b) =>
        Number(!a.preference) - Number(!b.preference) ||
        Number(!!(a.replyTo || a.delivery)) - Number(!!(b.replyTo || b.delivery)) ||
        (a.preference?.at ?? '').localeCompare(b.preference?.at ?? ''),
    )) {
      try {
        await send(owner, familySchema.parse(item));
        await store('readwrite', (s) => s.delete(queueKey(owner, item.id)));
        sent = true;
      } catch (e) {
        if (!(e instanceof BackendError) || ![400, 403, 409, 422].includes(e.status)) break;
      }
    }
    if (sent) window.dispatchEvent(new Event('aos-family-synced'));
  })().finally(() => running.delete(owner));
  running.set(owner, action);
  return action;
}
