import { z } from 'zod';
import { isWeekday } from '../schoolDays.ts';
import { pupil, setup, statuses, subjects, type Workspace, type Records } from './model.ts';

const score = z.number().min(0).max(100).nullable(),
  status = z.enum(statuses).nullable();
const item = z.discriminatedUnion('section', [
  z.strictObject({
    section: z.literal('pupils'),
    key: z.uuid(),
    before: pupil.nullable(),
    after: pupil,
  }),
  z.strictObject({ section: z.literal('marks'), key: z.string(), before: score, after: score }),
  z.strictObject({
    section: z.literal('register'),
    key: z.string(),
    before: status,
    after: status,
  }),
]);
export type Edit = z.infer<typeof item>;
export const tag = (e: Edit) => e.section + ':' + e.key;
export const registerPatch = z
  .strictObject({
    action: z.literal('patch'),
    campus: z.uuid(),
    operation: z.uuid(),
    resetRevision: z.number().int().nonnegative().optional(),
    year: setup.shape.year,
    term: setup.shape.term,
    room: z.string().min(1).max(60),
    edits: z.array(item).min(1).max(500),
  })
  .refine(
    ({ edits, term, room }) =>
      new Set(edits.map(tag)).size === edits.length &&
      edits.every((e) => {
        if (e.section === 'pupils')
          return (
            e.key === e.after.id && e.after.room === room && (!e.before || e.before.id === e.key)
          );
        const parts = e.key.split('|'),
          field = parts[2];
        return (
          parts.length === 3 &&
          z.uuid().safeParse(parts[0]).success &&
          parts[1] === String(term) &&
          (e.section === 'marks'
            ? subjects.some((s) => s === field)
            : isWeekday(field) && field <= new Date().toISOString().slice(0, 10))
        );
      }),
  );
export type Patch = z.infer<typeof registerPatch>;
export function batches(w: Workspace, next: Records): Patch[] {
  const rooms = new Map<string, Edit[]>(),
    old = new Map(w.records.pupils.map((p) => [p.id, p])),
    roster = new Map(next.pupils.map((p) => [p.id, p.room]));
  function add(room: string, e: Edit) {
    if (!rooms.has(room)) rooms.set(room, []);
    rooms.get(room)!.push(e);
  }
  for (const p of next.pupils) {
    const before = old.get(p.id) ?? null;
    if (
      !before ||
      before.name !== p.name ||
      before.room !== p.room ||
      before.admission !== p.admission
    )
      add(p.room, { section: 'pupils', key: p.id, before, after: p });
  }
  for (const section of ['register', 'marks'] as const) {
    const a = w.records[section],
      b = next[section];
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (a[key] === b[key]) continue;
      const room = roster.get(key.split('|')[0]);
      if (!room) throw Error('Review the learner for this entry.');
      add(room, { section, key, before: a[key] ?? null, after: b[key] ?? null } as Edit);
    }
  }
  const output: Patch[] = [];
  for (const [room, edits] of rooms)
    for (let i = 0; i < edits.length; i += 500)
      output.push({
        action: 'patch',
        campus: w.id,
        operation: crypto.randomUUID(),
        ...(w.reset_revision ? { resetRevision: w.reset_revision } : {}),
        room,
        term: w.setup.term,
        year: w.setup.year,
        edits: edits.slice(i, i + 500),
      });
  return output;
}
export function valueFor(r: Records, e: Edit) {
  return e.section === 'pupils'
    ? (r.pupils.find((p) => p.id === e.key) ?? null)
    : (r[e.section][e.key] ?? null);
}
export function applyEdit(r: Records, e: Edit) {
  if (e.section === 'pupils') {
    const i = r.pupils.findIndex((p) => p.id === e.key);
    if (i < 0) r.pupils.push(e.after);
    else r.pupils[i] = e.after;
  } else if (e.after === null) delete r[e.section][e.key];
  else if (e.section === 'marks') r.marks[e.key] = e.after;
  else r.register[e.key] = e.after;
}
export type Collision = { edit: Edit; room: string; remote: ReturnType<typeof valueFor> };
export async function upload(
  send: (b: unknown) => Promise<any>,
  local: Workspace,
  queue: Patch[],
  known: number,
  checkpoint?: (remaining: Patch[], collisions: { edit: Edit; room: string }[]) => Promise<void>,
  previous: { edit: Edit; room: string }[] = [],
) {
  let revision = local.revision,
    refresh = known !== revision;
  const conflicts = new Map<string, { edit: Edit; room: string }>();
  for (const c of previous) conflicts.set(tag(c.edit), c);
  let sent = 0;
  for (const p of queue) {
    const answer = await send(p);
    if (
      answer?.operation !== p.operation ||
      !Number.isInteger(answer.revision) ||
      !Number.isInteger(answer.base) ||
      !Array.isArray(answer.conflicts)
    )
      throw Error('Missing register confirmation. Retry sync.');
    if (revision !== answer.base) refresh = true;
    revision = answer.revision;
    for (const edit of p.edits) {
      if (answer.conflicts.includes(tag(edit))) conflicts.set(tag(edit), { edit, room: p.room });
      else conflicts.delete(tag(edit));
    }
    sent++;
    if (sent % 20 === 0 && sent < queue.length)
      await checkpoint?.(queue.slice(sent), [...conflicts.values()]);
  }
  const school: Workspace =
    refresh || conflicts.size
      ? await send({ action: 'open', campus: local.id })
      : { ...local, revision };
  if (local.setup.year !== school.setup.year || local.setup.term !== school.setup.term)
    throw Error('School period changed. Review the saved copy.');
  const held: Collision[] = [];
  for (const c of conflicts.values()) {
    const remote = valueFor(school.records, c.edit);
    if (JSON.stringify(remote) !== JSON.stringify(c.edit.after)) held.push({ ...c, remote });
  }
  return { school, held };
}
