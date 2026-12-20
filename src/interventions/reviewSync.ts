import { invokeBackend } from '../backend';
import { today } from '../data';
import { learningTransaction as store, ownerRange } from '../learningHub/offlineHub';

export interface ReviewState {
  key: string;
  at: number;
  reviewed: boolean;
}
type Pending = ReviewState & { day: string };
type Cached = { day: string; states: ReviewState[] };
export type Scope = { owner: string; role: string };
const scopeId = ({ owner, role }: Scope) => JSON.stringify([owner, role]);
const queueKey = (s: Scope, change: Pending) =>
  JSON.stringify(['review-outbox', scopeId(s), change.day, change.key, change.at, change.reviewed]);
const cacheKey = (s: Scope) => JSON.stringify(['learner', s.owner, 'review-status', s.role]);
const queued = (s: Scope) =>
  store<Pending[]>('readonly', (db) => db.getAll(ownerRange('review-outbox', scopeId(s))));

// The reminder token contains local learner identifiers. Only its digest goes to Supabase.
export async function reviewKey(year: string, token: string) {
  const bytes = new TextEncoder().encode(JSON.stringify([year, token]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Keep independent prompts. A retry of an older review must never resurrect an undo.
// The same millisecond tie-break is enforced by the database.
export function latestReviews(rows: ReviewState[]) {
  const byKey = new Map<string, ReviewState>();
  for (const row of rows) {
    const old = byKey.get(row.key);
    if (!old || old.at < row.at || (old.at === row.at && !row.reviewed)) byKey.set(row.key, row);
  }
  return byKey;
}
export async function readReviews(s: Scope, day: string) {
  const [local, cached] = await Promise.all([
    queued(s),
    store<Cached | undefined>('readonly', (db) => db.get(cacheKey(s))),
  ]);
  return {
    states: latestReviews([
      ...(cached?.day === day ? cached.states : []),
      ...local.filter((c) => c.day === day),
    ]),
    pending: local.length,
  };
}

export function enqueueReview(s: Scope, change: Pending) {
  return store('readwrite', (db) => db.put(change, queueKey(s, change)));
}
export async function importLocalReviews(s: Scope, legacyKey: string, year: string, day: string) {
  const legacy = await store<{ day: string; tokens: string[] } | undefined>('readonly', (db) =>
    db.get(legacyKey),
  );
  if (!legacy) return;
  const items =
    legacy.day === day
      ? await Promise.all(
          legacy.tokens.map(async (token) => ({
            key: await reviewKey(year, token),
            day,
            reviewed: true,
            at: Date.parse(day),
          })),
        )
      : [];
  // Existing device-only reviews have no timestamp. Treat them as the oldest
  // marks of the day so they cannot overwrite a later undo from another device.
  await store('readwrite', (db) => {
    for (const item of items) db.put(item, queueKey(s, item));
    return db.delete(legacyKey);
  });
}

export async function exchange(s: Scope, day: string, changes: ReviewState[]) {
  const result = await invokeBackend(
    'learning-hub',
    { action: 'intervention-reviews', role: s.role, day, changes },
    s.owner,
  );
  if (
    result?.day !== day ||
    !Array.isArray(result.states) ||
    !result.states.every(
      (r: ReviewState) =>
        typeof r?.key === 'string' &&
        /^[a-f0-9]{64}$/.test(r.key) &&
        typeof r.reviewed === 'boolean' &&
        Number.isSafeInteger(r.at) &&
        r.at >= Date.parse(day) &&
        r.at < Date.parse(day) + 86400000,
    )
  )
    throw Error('Invalid review response');
  const returned = latestReviews(result.states);
  for (const item of changes) {
    const saved = returned.get(item.key);
    if (!saved || saved.at < item.at || (saved.at === item.at && saved.reviewed && !item.reviewed))
      throw Error('Unconfirmed review');
  }
  return result.states as ReviewState[];
}

async function sync(s: Scope, readDay?: string) {
  if (!navigator.onLine) return;
  const pending = await queued(s);
  const days = new Set(pending.map((c) => c.day));
  if (readDay) days.add(readDay);
  for (const day of [...days].sort().reverse()) {
    const sent = pending.filter((p) => p.day === day);
    const changes = Array.from(latestReviews(sent).values(), ({ key, reviewed, at }) => ({
      key,
      reviewed,
      at,
    }));
    for (let start = 0; start < changes.length || start === 0; start += 100) {
      const batch = changes.slice(start, start + 100);
      const states = await exchange(s, day, batch);
      const keys = new Set(batch.map((r) => r.key));
      await store('readwrite', (db) => {
        // Delete only the specific operations that were in flight. A new click on
        // another tab or during this request has its own queue key.
        for (const item of sent) if (keys.has(item.key)) db.delete(queueKey(s, item));
        const read = db.get(cacheKey(s));
        read.onsuccess = () => {
          if (day !== today()) return;
          const old: Cached | undefined = read.result;
          const merged = latestReviews([...(old?.day === day ? old.states : []), ...states]);
          db.put({ day, states: [...merged.values()] }, cacheKey(s));
        };
        return read;
      });
    }
  }
  if (days.size) window.dispatchEvent(new Event('aos-reviews-synced'));
}

// Serialise a device's requests. The server also orders concurrent writes
// from different devices and keeps independent acknowledgements separate.
const running = new Map<string, Promise<void>>();
export function syncReviews(s: Scope, readDay?: string) {
  const id = scopeId(s);
  const previous = running.get(id);
  const job = (previous ?? Promise.resolve())
    .catch(() => {})
    .then(() => sync(s, readDay))
    .finally(() => {
      if (running.get(id) === job) running.delete(id);
    });
  running.set(id, job);
  return job;
}
