import { BackendError, invokeBackend, isAccessDenied, isMfaRequired } from '../backend';
import { learningTransaction, forgetCachedHub } from '../learningHub/offlineHub';
import type { HubAssignment, HubSnapshot } from '../learningHub/types';
import type { PlanRecord } from '../studyApi';

type Owner = { id: string; role: string };
type Snapshot = Pick<HubSnapshot, 'assignments' | 'attempts'> & {
  plans: PlanRecord[];
  asOf: string;
  scope: string;
  revision: string;
};
export type Change = { op: string; blocked?: string } & (
  | { plan: PlanRecord; reason?: string; practice?: never }
  | { practice: HubAssignment; plan?: never }
);
export type Local = { copy?: Snapshot; queue: Change[] };
const queueKey = (u: Owner) => JSON.stringify(['recovery-queue', u.id, u.role]);
const cacheKey = (u: Owner) => JSON.stringify(['learner', u.id, 'recovery-v1', u.role]);
export const target = (c: Change) => c.plan?.id ?? c.op;
const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (
    !a ||
    !b ||
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  const entries = Object.entries(a);
  return (
    entries.length === Object.keys(b).length &&
    entries.every(([k, v]) => Object.hasOwn(b, k) && same(v, (b as Record<string, unknown>)[k]))
  );
};
const changed = () => window.dispatchEvent(new Event('aos-recovery-changed'));

// Keep the downloaded school copy separate from the owner's unsent work.
// Read both in one transaction so a second tab cannot overwrite a new edit.
export async function localRecovery(u: Owner, write?: (state: Local) => void) {
  let state: Local = { queue: [] };
  let failure: unknown;
  try {
    await learningTransaction(write ? 'readwrite' : 'readonly', (db) => {
      const a = db.get(cacheKey(u)),
        b = db.get(queueKey(u));
      b.onsuccess = () => {
        state = { copy: a.result, queue: b.result ?? [] };
        if (!write) return;
        try {
          write(state);
          if (state.copy) db.put(state.copy, cacheKey(u));
          db.put(state.queue, queueKey(u));
        } catch (e) {
          failure = e;
          db.transaction.abort();
        }
      };
      return b;
    });
  } catch (e) {
    throw failure ?? e;
  }
  if (write) changed();
  return state;
}
export const saveDownload = (u: Owner, copy: Omit<Snapshot, 'revision'>, previous?: string) =>
  localRecovery(u, (state) => {
    // A late download must never roll back an acknowledgement.
    if (state.copy?.revision === previous) state.copy = { ...copy, revision: crypto.randomUUID() };
  });
export function project(local: Local) {
  const plans = new Map(local.copy?.plans.map((p) => [p.id, p]));
  const assignments = new Map(local.copy?.assignments.map((a) => [a.id, a]));
  for (const c of local.queue) {
    if (c.plan) plans.set(c.plan.id, c.plan);
    else assignments.set(c.op, c.practice);
  }
  return {
    plans: [...plans.values()],
    assignments: [...assignments.values()],
    attempts: local.copy?.attempts ?? [],
  };
}
export async function enqueueRecovery(
  u: Owner,
  scope: string,
  changes: Change[],
  originals: PlanRecord[],
) {
  const state = await localRecovery(u, (local) => {
    if (local.copy?.scope !== scope) throw Error('Refresh the school copy before saving.');
    const current = project(local);
    for (const c of changes) {
      if (c.plan) {
        const previous = current.plans.find((p) => p.id === c.plan.id);
        const base = originals.find((p) => p.id === c.plan.id);
        if (
          !same(previous?.document, base?.document) ||
          local.queue.some((x) => target(x) === target(c) && x.blocked)
        )
          throw Error('This record changed. Refresh and review it before saving.');
        if (
          !previous &&
          c.plan.document.kind === 'support' &&
          current.plans.some(
            (p) =>
              p.studentId === c.plan.studentId &&
              p.classId === c.plan.classId &&
              p.document.skillId === c.plan.document.skillId &&
              p.document.kind === 'support' &&
              !p.document.retention,
          )
        )
          throw Error('An open plan already exists. Refresh to review it.');
        c.plan = { ...c.plan, updatedAt: previous?.updatedAt, corrections: previous?.corrections };
      } else if (
        current.assignments.some(
          (a) =>
            a.lessonId === c.practice.lessonId &&
            a.classId === c.practice.classId &&
            a.dueDate === c.practice.dueDate &&
            same(a.studentIds, c.practice.studentIds),
        )
      )
        throw Error('Matching practice already exists. Refresh to review it.');
      local.queue.push(c);
    }
  });
  void syncRecovery(u).catch(() => {});
  return state;
}

export async function resolveChange(u: Owner, blocked: Change, replacement?: Change) {
  const state = await localRecovery(u, (local) => {
    if (!local.queue.some((c) => c.op === blocked.op && c.blocked))
      throw Error('Refresh to review the current queue.');
    const related = local.queue.filter((c) => target(c) === target(blocked));
    if (
      replacement &&
      (related.length !== 1 ||
        !replacement.plan ||
        !replacement.plan.updatedAt ||
        replacement.plan.updatedAt !==
          local.copy?.plans.find((p) => p.id === target(blocked))?.updatedAt)
    )
      throw Error('Refresh and review the school score first.');
    local.queue = local.queue.filter((c) => target(c) !== target(blocked));
    if (replacement) local.queue.push(replacement);
  });
  void syncRecovery(u).catch(() => {});
  return state;
}
async function send(u: Owner, c: Change) {
  const operationId = c.op;
  if (c.plan) {
    const { originClass: _origin, corrections: _, correctedAt: __, ...plan } = c.plan;
    const saved: PlanRecord = await invokeBackend(
      'learning-hub',
      { action: 'save-plan', operationId, plan, reason: c.reason },
      u.id,
    );
    if (
      !saved?.updatedAt ||
      saved.id !== plan.id ||
      saved.studentId !== plan.studentId ||
      saved.classId !== plan.classId ||
      saved.subject !== plan.subject ||
      !same(saved.document, JSON.parse(JSON.stringify(plan.document)))
    )
      throw new BackendError('School evidence does not match.', 409);
    return { plan: saved };
  }
  const { classId, studentIds, lessonId, dueDate } = c.practice;
  const saved: HubAssignment = await invokeBackend(
    'learning-hub',
    { action: 'assign', operationId, classId, studentIds, lessonId, dueDate },
    u.id,
  );
  if (
    saved?.id !== operationId ||
    saved.classId !== classId ||
    saved.lessonId !== lessonId ||
    saved.dueDate !== dueDate ||
    !same(saved.studentIds, studentIds) ||
    saved.createdBy !== u.id
  )
    throw new BackendError('Practice confirmation does not match.', 409);
  return { practice: saved };
}
const running = new Map<string, Promise<void>>();
export function syncRecovery(u: Owner) {
  const key = queueKey(u);
  const active = running.get(key);
  if (active) return active;
  const task = drain(u).finally(() => running.delete(key));
  running.set(key, task);
  return task;
}

async function drain(u: Owner) {
  let synced = false;
  try {
    while (navigator.onLine) {
      const { queue } = await localRecovery(u);
      const held = new Set(queue.filter((c) => c.blocked).map(target));
      const c = queue.find((x) => !held.has(target(x)));
      if (!c) return;
      try {
        const saved = await send(u, c);
        await localRecovery(u, (state) => {
          const index = state.queue.findIndex((x) => x.op === c.op);
          if (index < 0) return;
          state.queue.splice(index, 1);
          const copy = state.copy;
          if (copy) copy.revision = crypto.randomUUID();
          if (saved.plan) {
            const plan = saved.plan;
            const next = state.queue.find((x) => x.plan?.id === plan.id);
            if (next?.plan)
              next.plan = {
                ...next.plan,
                updatedAt: plan.updatedAt,
                corrections: plan.corrections,
              };
            if (copy) copy.plans = [plan, ...copy.plans.filter((p) => p.id !== plan.id)];
          } else if (copy)
            copy.assignments = [saved.practice, ...copy.assignments.filter((a) => a.id !== c.op)];
        });
        synced = true;
      } catch (e) {
        if (isMfaRequired(e) || isAccessDenied(e)) {
          await forgetCachedHub(u.id);
          changed();
          if (isMfaRequired(e) || !(e instanceof BackendError) || e.status !== 403) return;
        }
        if (!(e instanceof BackendError) || ![400, 403, 404, 409, 422].includes(e.status)) return;
        await localRecovery(u, (state) => {
          const item = state.queue.find((x) => x.op === c.op);
          if (item)
            item.blocked =
              e.status === 409 ? 'School record changed. Compare before deciding.' : e.message;
        });
        window.dispatchEvent(new Event('aos-recovery-conflict'));
      }
    }
  } finally {
    if (synced) window.dispatchEvent(new Event('aos-recovery-synced'));
  }
}

// A dashboard decision is an immutable addition. Its predecessor and evidence
// are checked by the school even if Learning Recovery has not been downloaded.
export async function queueDecision(
  user: Owner,
  plan: import('../interventions/decisions').Decision,
) {
  const d = plan.document;
  await localRecovery(user, (state) => {
    if (
      state.queue.some(
        (c) =>
          c.plan?.studentId === plan.studentId &&
          c.plan.classId === plan.classId &&
          c.plan.document.kind === 'decision' &&
          c.plan.document.skillId === d.skillId &&
          c.plan.document.purpose === d.purpose &&
          c.plan.document.year === d.year,
      )
    )
      throw Error(
        'This learner has a pending decision. Check Learning Recovery before changing it.',
      );
    state.queue.push({ op: crypto.randomUUID(), plan });
  });
  void syncRecovery(user).catch(() => {});
}
