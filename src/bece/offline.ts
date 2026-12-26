import { learningTransaction as tx, ownerRange } from '../learningHub/offlineHub';
import { submitMock } from '../studyApi';
import type { Attempt, Submission } from './types';
type Entry = { owner: string; studentId: string; attempt: Submission };
const key = (r: Entry) => JSON.stringify(['bece-queue', r.owner, r.studentId, r.attempt.id]);
export async function pendingMocks(owner: string, studentId: string): Promise<Entry[]> {
  const rows = await tx('readonly', (s) => s.getAll(ownerRange('bece-queue', owner)));
  return rows.filter((r) => r.owner === owner && r.studentId === studentId);
}
function same(a: Submission, b: Submission) {
  return (
    a.id === b.id &&
    a.subject === b.subject &&
    a.version === b.version &&
    a.mode === b.mode &&
    JSON.stringify(a.questions) === JSON.stringify(b.questions) &&
    JSON.stringify(a.answers) === JSON.stringify(b.answers) &&
    a.written.length === b.written.length &&
    a.written.every(
      (w, i) =>
        w.index === b.written[i].index && w.response.trim() === b.written[i].response.trim(),
    )
  );
}
export async function retainMock(r: Entry) {
  try {
    await tx('readwrite', (s) => s.add(r, key(r)));
  } catch (e) {
    const old = await tx('readonly', (s) => s.get(key(r)));
    if (!old) throw e;
    if (!same(r.attempt, old.attempt))
      throw Error('Another copy was already locked. The original is preserved.');
    return old as Entry;
  }
  return r;
}
const sending = new Map<string, Promise<Attempt>>();
export function sendMock(r: Entry) {
  const k = key(r);
  const running = sending.get(k);
  if (running) return running;
  const task = (async () => {
    if (!navigator.onLine) throw Error('Saved on this device.');
    const saved = await submitMock(r.attempt, r.owner);
    if (!saved || saved.studentId !== r.studentId || !same(r.attempt, saved))
      throw Error('Conflicting result. Ask your teacher to review this paper.');
    await tx('readwrite', (s) => s.delete(k));
    try {
      const draft = 'aos.bece.v1.' + r.owner + '.' + r.studentId;
      if (JSON.parse(localStorage.getItem(draft) ?? 'null')?.attempt.id === saved.id)
        localStorage.removeItem(draft);
    } catch {
      /* Device drafts may be disabled. */
    }
    return saved;
  })().finally(() => sending.delete(k));
  sending.set(k, task);
  return task;
}
export async function syncMocks(owner: string, studentId: string) {
  if (!navigator.onLine) return;
  for (const r of await pendingMocks(owner, studentId)) {
    try {
      const result = await sendMock(r);
      window.dispatchEvent(new CustomEvent('aos-bece-synced', { detail: { owner, result } }));
    } catch {
      /* Keep the original submission for the next retry. */
    }
  }
}
