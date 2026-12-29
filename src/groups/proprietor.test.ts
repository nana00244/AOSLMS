import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import config from '../school-site.json';
import { setup, records, verifyRecords, summary, type Workspace } from './model';
import { digest } from '../../supabase/functions/school-exchange/reports';
const campus = crypto.randomUUID();
const settings = setup.parse({
  name: 'Tema Basic',
  year: '2025/2026',
  region: 'Greater Accra',
  district: 'Tema',
  address: 'Community One',
  classes: ['JHS 1'],
  contact: 'Test Admin',
  email: 'test@example.com',
  phone: '0240000000',
  term: 1,
});
const pupils = Array.from({ length: 10 }, (_, i) => ({
  id: crypto.randomUUID(),
  name: 'Test ' + i,
  admission: String(i),
  room: 'JHS 1',
}));
const register = Object.fromEntries(
  pupils.map(({ id }, i) => [id + '|1|2025-09-01', i === 0 ? 'Absent' : 'Late']),
);
const marks = Object.fromEntries(pupils.map(({ id }, i) => [id + '|1|Science', i === 0 ? 0 : 100]));
const w: Workspace = {
  id: campus,
  project: 'a'.repeat(20),
  name: settings.name,
  setup: settings,
  records: records.parse({ pupils, register, marks }),
  kind: 'hosted',
  learners: 10,
  revision: 2,
  active: true,
  changed_at: '',
};
const period = { year: settings.year, term: 1, from: '2025-09-01', asOf: '2025-09-05' };
it('validates Ghana school setup and preserves prior enrolment and term records', () => {
  expect(setup.safeParse({ ...settings, year: '2025/2027' }).success).toBe(false);
  expect(setup.safeParse({ ...settings, classes: ['JHS 1', 'jhs 1'] }).success).toBe(false);
  expect(setup.safeParse({ ...settings, phone: '+233240000000' }).success).toBe(true);
  verifyRecords(w.records, settings);
  expect(() =>
    verifyRecords({ ...w.records, pupils: pupils.slice(1) }, settings, w.records),
  ).toThrow(/removed/);
  expect(() =>
    verifyRecords(
      { ...w.records, register: { [pupils[0].id + '|1|2025-09-06']: 'Present' } },
      settings,
    ),
  ).toThrow(/attendance/);
  expect(() =>
    verifyRecords({ ...w.records, marks: {} }, { ...settings, term: 2 }, w.records),
  ).toThrow(/current term/);
  expect(() =>
    verifyRecords({ ...w.records, marks: { ['unknown|1|Science']: 92 } }, settings),
  ).toThrow(/marks/);
});
it('counts late attendance, preserves zero scores, hides small cohorts and keeps identifiers out', () => {
  const r = summary(w, period);
  expect(r.attendance).toEqual({ attended: 9, recorded: 10 });
  expect(r.performance).toEqual({ points: 900, results: 10 });
  expect(JSON.stringify(r)).not.toContain(pupils[0].id);
  const limited = summary(
    { ...w, records: { ...w.records, marks: Object.fromEntries(Object.entries(marks).slice(1)) } },
    period,
  );
  expect(limited.performance).toBe(null);
  expect(summary(w, { ...period, term: 2 }).attendance).toBeNull();
});
const mocks = vi.hoisted(() => ({ serviceClient: vi.fn() }));
let handler: (request: Request) => Promise<Response>;
vi.mock('../../supabase/functions/_shared/http.ts', async () => ({
  ...(await import('../../supabase/functions/_shared/security')),
  ...mocks,
  serveApi: (fn: typeof handler) => {
    handler = fn;
  },
}));
beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: () => 'https://' + config.project + '.supabase.co' } });
  const endpoint = '../../supabase/functions/proprietor/index.ts';
  await import(/* @vite-ignore */ endpoint);
});
afterAll(() => vi.unstubAllGlobals());
const send = (body: unknown, auth = true) =>
  handler(
    new Request('https://example.test/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: 'Bearer session' } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
function client() {
  const user = {
    id: crypto.randomUUID(),
    app_metadata: { aos_portal: 'groups-v1' },
    factors: [{ status: 'verified' }],
  };
  const rpc = vi.fn().mockResolvedValue({ data: {} });
  const auth = {
    getUser: vi.fn().mockResolvedValue({ data: { user } }),
    getClaims: vi.fn().mockResolvedValue({ data: { claims: { sub: user.id, aal: 'aal2' } } }),
    admin: { createUser: vi.fn().mockResolvedValue({ data: { user } }), deleteUser: vi.fn() },
  };
  const lookup = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null }),
  };
  mocks.serviceClient.mockReturnValue({ auth, rpc, from: () => lookup });
  return { rpc, user, auth, lookup };
}
it('removes only server-selected files and requires a final database confirmation', async () => {
  const { rpc, user } = client();
  const remove = vi.fn().mockResolvedValueOnce({ error: {} }).mockResolvedValue({ error: null });
  const from = vi.fn(() => ({ remove }));
  Object.assign(mocks.serviceClient(), { storage: { from } });
  const cmd = {
    action: 'delete-school',
    campus: crypto.randomUUID(),
    kind: 'hosted',
    revision: 4,
    confirm: 'Sample',
  };
  const batch = { data: { files: [{ bucket_id: 'student-photos', name: 'school/file' }] } };
  rpc
    .mockResolvedValueOnce(batch)
    .mockResolvedValueOnce(batch)
    .mockResolvedValueOnce({ data: { deleted: true } });
  expect((await send({ ...cmd, actor: 'another' })).status).toBe(400);
  expect((await send(cmd)).status).toBe(503);
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(await (await send(cmd)).json()).toEqual({ deleted: true });
  expect(rpc).toHaveBeenCalledTimes(3);
  expect(rpc).toHaveBeenCalledWith('delete_group_school', {
    actor: user.id,
    cid: cmd.campus,
    expected_revision: 4,
    expected_kind: 'hosted',
    confirmed_name: 'Sample',
  });
  expect(from).toHaveBeenCalledWith('student-photos');
  expect(remove).toHaveBeenCalledWith(['school/file']);
});
it('requires an MFA session, prevents client claims, rejects ordinary staff and anonymous access', async () => {
  const { auth, rpc, user, lookup } = client();
  expect((await send({ action: 'home' }, false)).status).toBe(401);
  auth.getClaims.mockResolvedValueOnce({ data: { claims: { sub: user.id, aal: 'aal1' } } });
  expect((await (await send({ action: 'home' })).json()).code).toBe('MFA_REQUIRED');
  expect((await send({ action: 'claim', hash: 'bad' })).status).toBe(400);
  expect((await send({ action: 'primary-backup-status' })).status).toBe(403);
  user.app_metadata.aos_portal = '';
  lookup.maybeSingle.mockResolvedValue({ data: { role: 'Teacher', active: true } });
  expect((await send({ action: 'home' })).status).toBe(403);
  user.app_metadata.aos_portal = 'school-v1';
  lookup.maybeSingle.mockResolvedValue({ data: { role: 'Administrator', active: true } });
  expect((await send({ action: 'home' })).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
it('only stores invitation digests and checks the grant before creating an isolated Auth user', async () => {
  const { rpc, user, lookup, auth } = client();
  const { code } = await (await send({ action: 'invite', label: 'Manager' })).json();
  expect(code).toMatch(/^grp_[0-9a-f]{64}$/);
  expect(JSON.stringify(rpc.mock.calls)).not.toContain(code);
  const input = {
    action: 'activate',
    code,
    username: 'Proprietor.1',
    password: 'temporary-test-password',
  };
  expect((await send(input, false)).status).toBe(400);
  expect(auth.admin.createUser).not.toHaveBeenCalled();
  lookup.maybeSingle.mockResolvedValue({ data: { id: 'invite' } });
  expect((await send(input, false)).status).toBe(200);
  expect(auth.admin.createUser).toHaveBeenCalledWith(
    expect.objectContaining({
      email: 'proprietor.1@groups.aoslms.invalid',
      app_metadata: { aos_portal: 'groups-v1' },
    }),
  );
  expect(rpc).toHaveBeenLastCalledWith('manage_aos_group', {
    actor: user.id,
    cmd: { action: 'claim', hash: await digest(code) },
  });
});
it('requires a fresh reviewed report derived from the saved workspace', async () => {
  const { rpc } = client();
  rpc.mockResolvedValue({ data: w });
  const body = { action: 'publish', period, campus, revision: 2 };
  expect((await send({ ...body, revision: 1 })).status).toBe(409);
  expect((await send({ ...body, entry: {} })).status).toBe(400);
  const preview = await (await send(body)).json();
  expect(preview.report).toEqual(summary(w, period));
  expect((await send({ ...body, approval: '0'.repeat(64) })).status).toBe(409);
  expect((await send({ ...body, approval: preview.approval })).status).toBe(200);
  expect(rpc.mock.calls.at(-1)?.[1].cmd.entry.report).toEqual(preview.report);
});

import { batches, registerPatch, upload } from './patch';
it('sends a single attendance correction from a thousand learners across 190 days', async () => {
  const list = Array.from({ length: 1000 }, (_, i) => ({
    ...pupils[0],
    id: crypto.randomUUID(),
    admission: String(i),
  }));
  const attendance: Workspace['records']['register'] = {};
  let day = 0,
    count = 0;
  while (count < 190) {
    const date = new Date(Date.UTC(2025, 0, 1 + day++));
    if (date.getUTCDay() % 6 === 0) continue;
    count++;
    for (const p of list) attendance[p.id + '|1|' + date.toISOString().slice(0, 10)] = 'Present';
  }
  const base = { ...w, records: { pupils: list, register: attendance, marks: {} } };
  const key = list[0].id + '|1|2025-01-01';
  const next: Workspace['records'] = {
    ...base.records,
    register: { ...attendance, [key]: 'Late' },
  };
  const patches = batches(base, next);
  expect(JSON.stringify(base.records).length).toBeGreaterThan(6000000);
  expect(JSON.stringify(patches).length).toBeLessThan(500);
  expect(registerPatch.parse(patches[0]).edits).toEqual([
    { section: 'register', key, before: 'Present', after: 'Late' },
  ]);
  const { rpc } = client();
  rpc.mockResolvedValue({
    data: { operation: patches[0].operation, revision: 3, base: 2, conflicts: [] },
  });
  expect((await send(patches[0])).status).toBe(200);
  expect((await send({ ...patches[0], term: 2 })).status).toBe(400);
  expect(rpc).toHaveBeenCalledTimes(1);
  const transfer = vi
    .fn()
    .mockResolvedValue({ operation: patches[0].operation, revision: 3, base: 2, conflicts: [] });
  const out = await upload(transfer, { ...base, records: next }, patches, 2);
  expect(transfer).toHaveBeenCalledTimes(1);
  expect(out.school.revision).toBe(3);
}, 20000);
it('merges another device’s edit and keeps both versions of a contested score', async () => {
  const key = pupils[0].id + '|1|Science',
    remoteKey = pupils[1].id + '|1|Science';
  const next = { ...w.records, marks: { ...marks, [key]: 70 } };
  const remote = {
    ...w,
    revision: 3,
    records: { ...w.records, marks: { ...marks, [key]: 75, [remoteKey]: 30 } },
  };
  const patches = batches(w, next);
  const send = vi
    .fn()
    .mockResolvedValueOnce({
      base: 3,
      revision: 3,
      operation: patches[0].operation,
      conflicts: ['marks:' + key],
    })
    .mockResolvedValueOnce(remote);
  const result = await upload(send, { ...w, records: next }, patches, 3);
  expect(result.school.records.marks[remoteKey]).toBe(30);
  expect(result.held[0]).toMatchObject({ remote: 75, edit: { after: 70 } });
});
