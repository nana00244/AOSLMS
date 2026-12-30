import { beforeAll, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => vi.fn());
let handler: (request: Request) => Promise<Response>;
vi.mock('../../supabase/functions/_shared/http.ts', async () => ({
  ...(await import('../../supabase/functions/_shared/security')),
  serveApi: (h: typeof handler) => {
    handler = h;
  },
  authenticate: auth,
}));
beforeAll(async () => {
  const path = '../../supabase/functions/planner-notifications/index.ts';
  await import(/* @vite-ignore */ path);
});

it('restricts planner notifications and read receipts to the verified staff member and campus', async () => {
  const event = {
    id: crypto.randomUUID(),
    recipient: 'teacher',
    campus_id: null as string | null,
    school_year: '2026/2027',
    class_id: 'B7',
    subject: 'Mathematics',
    read_at: null,
    event: 'approved',
  };
  const records = [
    event,
    ...[
      { campus_id: 'other' },
      { recipient: 'admin' },
      { school_year: '2025/2026' },
      { class_id: 'B8' },
      { event: 'submitted' },
    ].map((p) => ({ ...event, ...p, id: crypto.randomUUID() })),
  ];
  function from(table: string) {
    expect(table).toBe('planner_alerts');
    let data = records;
    const q = {
      update: (patch: object) => {
        Object.assign(q, { patch });
        return q;
      },
      select: () => q,
      order: () => q,
      eq(key: keyof typeof event, v: unknown) {
        data = data.filter((row) => row[key] === v);
        return q;
      },
      is(key: keyof typeof event, v: unknown) {
        return q.eq(key, v);
      },
      neq(key: keyof typeof event, v: unknown) {
        data = data.filter((row) => row[key] !== v);
        return q;
      },
      in(key: 'id', ids: string[]) {
        for (const row of data) if (ids.includes(row[key])) Object.assign(row, this.patch);
        return { error: null };
      },
      patch: {},
      limit: () => ({ data, error: null }),
    };
    return q;
  }
  async function run(role: string, body: object = {}, campusId?: string) {
    auth.mockResolvedValue({
      client: campusId ? { baseClient: { from }, campusId } : { from },
      profile: { id: 'teacher', active: true, role, classes: ['B7'] },
    });
    return handler(
      new Request('https://example.org', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year: event.school_year, ...body }),
      }),
    );
  }
  expect((await run('Student')).status).toBe(403);
  expect((await run('Teacher', { recipient: 'admin' })).status).toBe(400);
  const result = await (
    await run('Teacher', { read: records.slice(0, 4).map((r) => r.id) })
  ).json();
  expect(result.items.map((i: typeof event) => i.id)).toEqual([event.id]);
  expect(event.read_at).toBeTruthy();
  expect(records.slice(1).every((r) => !r.read_at)).toBe(true);
  expect((await (await run('Teacher', {}, 'other')).json()).items[0].id).toBe(records[1].id);
});
