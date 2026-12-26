import { beforeAll, afterAll, beforeEach, expect, test, vi } from 'vitest';
import { seed } from './data';
import { attitudeItems } from './reportAttitudes';
import { overlayChanges } from './saveRecovery';
import { termRegister } from './attendanceSummary';
const mocks = vi.hoisted(() => ({ authenticate: vi.fn() }));
vi.mock('../supabase/functions/_shared/http.ts', async () => ({
  ...(await import('../supabase/functions/_shared/security')),
  serveApi: (callback: (request: Request) => Promise<Response>) => (handler = callback),
  authenticate: mocks.authenticate,
  json: (body: unknown, status = 200) => Response.json(body, { status }),
}));
let handler: (request: Request) => Promise<Response>;
beforeAll(async () => {
  vi.stubGlobal('Deno', { serve: (callback: typeof handler) => (handler = callback) });
  const endpoint = '../supabase/functions/workspace/index.ts';
  await import(/* @vite-ignore */ endpoint);
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => vi.clearAllMocks());
const op1 = '00000000-0000-4000-8000-000000000001';
const op2 = '00000000-0000-4000-8000-000000000002';

test('report attitudes and remarks commit together and return all eight choices', async () => {
  const { rpc, state, key } = setup();
  const attitudes = Object.fromEntries(attitudeItems.map(({ key, options }) => [key, options[0]]));
  const response = await handler(
    new Request('http://localhost/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save-pending',
        operationId: op1,
        changes: [
          { collection: 'conduct', id: key, before: state.conduct[key], after: { attitudes } },
          { collection: 'remarks', id: key, before: state.remarks[key], after: 'Making progress' },
        ],
      }),
    }),
  );
  expect(response.status).toBe(200);
  const saved = (await response.json()).state;
  expect(saved.conduct[key].attitudes).toEqual(attitudes);
  expect(saved.remarks[key]).toBe('Making progress');
  const commits = rpc.mock.calls.filter(([name]) => name.startsWith('commit_'));
  expect(commits).toHaveLength(1);
  expect((commits as any)[0][1].changes.map((c: any) => c.collection).sort()).toEqual([
    'conduct',
    'remarks',
  ]);
});

test.each([{ conduct: 'INVALID' }, { unknown: 'EXEMPLARY' }, { conduct: 'FLUENT' }])(
  'server rejects invalid attitudes without committing: %j',
  async (attitudes) => {
    const { rpc, state, key } = setup();
    const response = await handler(
      new Request('http://localhost/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-pending',
          operationId: op1,
          changes: [
            { collection: 'conduct', id: key, before: state.conduct[key], after: { attitudes } },
          ],
        }),
      }),
    );
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(rpc.mock.calls.some(([name]) => name.startsWith('commit_'))).toBe(false);
  },
);
function setup(completed: string[] = []) {
  const state = seed();
  const profile = {
    id: 'staff',
    full_name: 'Admin',
    email: 'admin@example.test',
    role: 'Administrator',
    active: true,
    classes: [],
  };
  let revision = 4;
  const rpc = vi.fn(async (name: string, payload?: any) => {
    if (name === 'read_workspace_snapshot_json')
      return { data: { document: structuredClone(state), profiles: [profile], revision } };
    if (name === 'commit_workspace_maps_once') {
      Object.assign(state, overlayChanges(state, payload.changes));
      // Model the database's derived report fields, which must be read back after commit.
      for (const pupil of state.students) {
        const key = `${pupil.id}|1`;
        const summary = termRegister(state, 1).summary(pupil);
        state.conduct[key] = {
          ...state.conduct[key],
          attendanceSource: 'class-register',
          attendanceAttended: String(summary.attended),
          attendanceTotal: String(summary.total),
        };
      }
    }
    return { data: { revision: ++revision, alreadyApplied: false } };
  });
  const from = vi.fn(() => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null }),
    in: vi.fn().mockResolvedValue({ data: completed.map((operation_id) => ({ operation_id })) }),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [] }),
  }));
  const storage = { from: vi.fn(() => ({ upload: vi.fn().mockResolvedValue({ error: null }) })) };
  mocks.authenticate.mockResolvedValue({ client: { rpc, from, storage }, profile });
  const key = `${state.students[0].id}|1`;
  const change = (before: unknown, after: string) => ({
    collection: 'remarks',
    id: key,
    before,
    after,
  });
  const saves = [
    { operationId: op1, changes: [change(state.remarks[key], 'First remark')] },
    { operationId: op2, changes: [change('First remark', 'Second remark')] },
  ];
  const request = () =>
    new Request('http://localhost/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save-batch', saves }),
    });
  return { rpc, state, key, saves, request, profile };
}
test('sequential same-record edits commit once with both receipt IDs and one snapshot read', async () => {
  const { rpc, key, request } = setup();
  const response = await handler(request());
  expect(response.status).toBe(200);
  expect((await response.json()).state.remarks[key]).toBe('Second remark');
  expect(rpc.mock.calls.map((c) => c[0])).toEqual([
    'read_workspace_snapshot_json',
    'commit_workspace_maps_once',
  ]);
  const payload = (rpc.mock.calls as any)[1][1];
  expect(payload.operations.map((o: any) => o.id)).toEqual([op1, op2]);
  expect(payload.changes).toHaveLength(1);
  expect(payload.changes[0].collection).toBe('remarks');
  expect(payload).not.toHaveProperty('replacement');
});
test('a committed prefix is skipped without replaying its edits or audit event', async () => {
  const { rpc, state, key, request } = setup([op1]);
  state.remarks[key] = 'First remark';
  expect((await handler(request())).status).toBe(200);
  expect((rpc.mock.calls as any)[1][1].operations.map((o: any) => o.id)).toEqual([op2]);
});
test('a conflict in a later edit does not commit an earlier edit from the batch', async () => {
  const { rpc, saves, request } = setup();
  saves[1].changes[0].before = 'Unrelated version';
  expect((await handler(request())).status).toBe(409);
  expect(rpc).toHaveBeenCalledTimes(1);
});
test('current snapshot permissions still reject unauthorized edits', async () => {
  const { rpc, profile, request } = setup();
  profile.role = 'Teacher';
  expect((await handler(request())).status).toBe(400);
  expect(rpc).toHaveBeenCalledTimes(1);
});
test('an already committed batch reuses the snapshot without another read or write', async () => {
  const { rpc, request } = setup([op1, op2]);
  expect((await handler(request())).status).toBe(200);
  expect(rpc).toHaveBeenCalledTimes(1);
});
test('recovery preview checks authenticated ownership and never invokes a write RPC', async () => {
  const { rpc, saves, profile } = setup([op1]);
  const entries = saves.map((save) => ({
    id: save.operationId,
    owner: profile.id,
    createdAt: new Date().toISOString(),
    changes: save.changes,
  }));
  const make = (items: unknown) =>
    new Request('http://localhost/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'preview-recovery', saves: items }),
    });
  const response = await handler(make(entries));
  expect(response.status).toBe(200);
  expect((await response.json()).rows[0].status).toBe('confirmed');
  expect(rpc.mock.calls.every((call) => call[0] === 'read_workspace_snapshot_json')).toBe(true);
  const rejected = await handler(make([{ ...entries[0], owner: 'someone-else' }]));
  expect(rejected.status).toBe(400);
  expect((await rejected.json()).error).toContain('another account');
});
test('a teacher signature updates only the archived settings entry and returns a scoped map', async () => {
  const { rpc, state, profile } = setup();
  const classId = state.students[0].classId;
  const other = state.students.find((s) => s.classId !== classId)!.classId;
  Object.assign(profile, { role: 'Teacher', classes: [classId] });
  const image =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  Object.assign(state.settings, { reportSignatures: { images: { [other]: image } } });
  const response = await handler(
    new Request('http://localhost/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save-pending',
        operationId: op1,
        changes: [{ collection: 'classSignatures', id: classId, after: image }],
      }),
    }),
  );
  const result = await response.json();
  expect(response.status).toBe(200);
  expect(result.state.classSignatures).toEqual({ [classId]: image });
  expect(result.state.settings).not.toHaveProperty('reportSignatures');
  const delta = rpc.mock.calls.find(([name]) => name === 'commit_workspace_delta')?.[1].delta;
  expect(delta.upserts).toEqual([
    expect.objectContaining({
      section: 'settings',
      entry_key: 'o:reportSignatures',
      value: { images: { [classId]: image, [other]: image } },
    }),
  ]);
  expect(delta.removals).toEqual([]);
});
test('student saves use record deltas and read back database-derived report fields', async () => {
  const { rpc, state } = setup();
  const student = state.students[0];
  const response = await handler(
    new Request('http://localhost/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save-pending',
        operationId: op1,
        changes: [
          {
            collection: 'students',
            id: student.id,
            before: student,
            after: { ...student, photo: 'data:image/png;base64,aGVsbG8=' },
          },
        ],
      }),
    }),
  );
  expect(response.status).toBe(200);
  expect(rpc.mock.calls.map((c) => c[0])).toEqual([
    'read_workspace_snapshot_json',
    'commit_workspace_delta',
    'read_workspace_snapshot_json',
  ]);
  const payload = (rpc.mock.calls as any)[1][1];
  expect(payload.delta.upserts.filter((row: any) => row.section === 'students')).toHaveLength(1);
  expect(payload).not.toHaveProperty('replacement');
});

test('attendance acknowledgement requests return a fresh snapshot with derived report totals', async () => {
  const { rpc, state, key } = setup();
  const dateKey = `2026-12-03|1|${state.students[0].id}`;
  const response = await handler(
    new Request('http://localhost/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save-pending',
        response: 'ack',
        operationId: op1,
        changes: [
          {
            collection: 'attendance',
            id: dateKey,
            before: state.attendance[dateKey],
            after: 'Present',
          },
        ],
      }),
    }),
  );
  expect(response.status).toBe(200);
  const saved = await response.json();
  expect(saved.state.attendance[dateKey]).toBe('Present');
  expect(saved.state.conduct[key].attendanceSource).toBe('class-register');
  expect(saved.state.conduct[key].attendanceTotal).toBe(
    String(termRegister(state, 1).summary(state.students[0]).total),
  );
  expect(rpc.mock.calls.map((c) => c[0])).toEqual([
    'read_workspace_snapshot_json',
    'commit_workspace_maps_once',
    'read_workspace_snapshot_json',
  ]);
});
