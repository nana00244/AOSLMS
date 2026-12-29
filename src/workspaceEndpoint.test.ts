import { beforeAll, beforeEach, afterAll, expect, test, vi } from 'vitest';
import { seed } from './data';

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
const request = (body: unknown) =>
  new Request('http://localhost/workspace', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
function fixture() {
  const state = seed();
  const admin = state.users.find((u) => u.role === 'Administrator')!;
  const profile = {
    id: admin.id,
    full_name: admin.name,
    email: admin.email,
    role: admin.role,
    active: true,
    classes: [],
    class_allowed_subjects: {},
  };
  const rpc = vi
    .fn()
    .mockResolvedValue({ data: { document: state, revision: 9, profiles: [profile] } });
  const logs = {
    select: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [] }),
  };
  const from = vi.fn().mockReturnValue(logs);
  mocks.authenticate.mockResolvedValue({ client: { rpc, from }, profile });
  return { rpc, from };
}
test('initial load reads one consistent snapshot without rereading the large document', async () => {
  const { rpc, from } = fixture();
  const response = await handler(request({ action: 'load' }));
  expect(response.status).toBe(200);
  expect((await response.json()).state.students.length).toBeGreaterThan(0);
  expect(rpc.mock.calls).toEqual([['read_workspace_snapshot_json', { known_revision: null }]]);
  expect(from.mock.calls).toEqual([['audit_log']]);
});
test('year archive reads and writes require an active administrator', async () => {
  for (const profile of [
    { role: 'Teacher', active: true },
    { role: 'Administrator', active: false },
  ]) {
    const client = { from: vi.fn(), rpc: vi.fn() };
    mocks.authenticate.mockResolvedValue({ client, profile });
    for (const action of ['archive-years', 'archive-read', 'close-year', 'reset-term']) {
      expect((await handler(request({ action }))).status).toBe(403);
    }
    expect(client.from).not.toHaveBeenCalled();
    expect(client.rpc).not.toHaveBeenCalled();
  }
});
test('reset binds school and actor to the authenticated session and checks confirmation', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: 7 });
  mocks.authenticate.mockResolvedValue({
    client: { campusId: 'mine', baseClient: { rpc } },
    profile: { id: 'admin', role: 'Administrator', active: true },
  });
  const body = {
    action: 'reset-term',
    term: 2,
    year: '2026/2027',
    revision: 6,
    confirm: 'RESET TERM 2',
    cid: 'other',
  };
  expect((await handler(request({ ...body, term: 3 }))).status).toBe(400);
  expect((await handler(request({ ...body, term: 4, confirm: 'RESET TERM 4' }))).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
  expect((await handler(request(body))).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('reset_school_term', {
    actor: 'admin',
    cid: 'mine',
    selected_term: 2,
    school_year_label: body.year,
    expected_revision: 6,
  });
});
test('year rollover checks dates and delegates one atomic operation with the authenticated actor', async () => {
  const client = { rpc: vi.fn().mockResolvedValue({ data: 5 }) };
  mocks.authenticate.mockResolvedValue({
    client,
    profile: { role: 'Administrator', active: true, id: 'admin' },
  });
  const body = {
    action: 'close-year',
    actor: 'wrong',
    revision: 4,
    year: '2026/2027',
    nextYear: '2027/2028',
    vacation: '2027-12-17',
    reopening: '2028-01-03',
  };
  expect((await handler(request({ ...body, nextYear: '2027/2029' }))).status).toBe(400);
  expect((await handler(request({ ...body, reopening: '2027-01-03' }))).status).toBe(400);
  expect((await handler(request(body))).status).toBe(200);
  expect(client.rpc.mock.calls).toEqual([
    [
      'close_academic_year',
      {
        actor: 'admin',
        expected_revision: 4,
        current_year_label: body.year,
        next_year_label: body.nextYear,
        vacation_date: body.vacation,
        reopening_date: body.reopening,
      },
    ],
  ]);
});
test('unchanged polling does not load profiles, audit rows or the document again', async () => {
  const { rpc, from } = fixture();
  rpc.mockResolvedValue({ data: { unchanged: true, revision: 9 } });
  const response = await handler(request({ action: 'load', knownRevision: 9 }));
  expect(await response.json()).toEqual({ unchanged: true, revision: 9 });
  expect(rpc).toHaveBeenCalledWith('read_workspace_snapshot_json', { known_revision: 9 });
  expect(from).not.toHaveBeenCalled();
});
test('unknown actions are rejected before reading the workspace', async () => {
  const { rpc } = fixture();
  expect((await handler(request({ action: 'unknown' }))).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});

test('fresh profile permissions override a cached administrator snapshot', async () => {
  fixture();
  const current = await mocks.authenticate();
  mocks.authenticate.mockResolvedValue({
    ...current,
    profile: { ...current.profile, role: 'Teacher', classes: [] },
  });
  const response = await handler(request({ action: 'load' }));
  expect(response.status).toBe(200);
  const { state } = await response.json();
  expect(state.users.find((user: any) => user.id === current.profile.id).role).toBe('Teacher');
  expect(state.students).toEqual([]);
  expect(state.payments).toEqual([]);
});
test('database timeout is a retryable service error with its database code', async () => {
  const { rpc } = fixture();
  rpc.mockResolvedValue({
    error: { code: '57014', message: 'canceling statement due to statement timeout' },
  });
  const response = await handler(request({ action: 'load' }));
  expect(response.status).toBe(503);
  expect((await response.json()).code).toBe('57014');
});
