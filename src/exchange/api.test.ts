import { beforeAll, afterAll, expect, it, vi } from 'vitest';
import { emptyState } from '../emptyState';
import school from '../school-site.json';
import { newKey, digest } from '../../supabase/functions/school-exchange/reports';
const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), serviceClient: vi.fn() }));
let handler: (request: Request) => Promise<Response>;
vi.mock('../../supabase/functions/_shared/http.ts', async () => ({
  ...(await import('../../supabase/functions/_shared/security')),
  ...mocks,
  serveApi: (fn: typeof handler) => {
    handler = fn;
  },
}));
beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: () => 'https://' + school.project + '.supabase.co' } });
  const endpoint = '../../supabase/functions/school-exchange/index.ts';
  await import(/* @vite-ignore */ endpoint);
});
afterAll(() => vi.unstubAllGlobals());
function send(body: unknown, key = 'user') {
  return handler(
    new Request('https://example.test/', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}
const profile = { id: 'actor', active: true, role: 'Administrator' };
it('requires administrator access, rejects changed previews, and only stores the key digest', async () => {
  const state = emptyState();
  state.settings.name = 'School';
  state.settings.year = '2025/2026';
  const insert = vi.fn(() => ({ select: () => ({ single: () => ({ data: { id: 'report' } }) }) }));
  const client = { rpc: vi.fn(() => ({ data: { document: state } })), from: () => ({ insert }) };
  mocks.authenticate.mockResolvedValue({ client, profile: { ...profile, role: 'Teacher' } });
  const body = {
    action: 'prepare',
    scope: 'network',
    period: { year: state.settings.year, term: 1, from: '2025-09-01', asOf: '2025-09-08' },
  };
  expect((await send(body)).status).toBe(403);
  expect(client.rpc).not.toHaveBeenCalled();
  mocks.authenticate.mockResolvedValue({ client, profile });
  const response = await send(body);
  expect(response.status).toBe(200);
  const preview = await response.json();
  const approval = { authorised: true, recipient: 'Test partner', days: 7, digest: preview.digest };
  state.settings.name = 'Changed';
  expect((await send({ ...body, approval })).status).toBe(409);
  expect(insert).not.toHaveBeenCalled();
  state.settings.name = 'School';
  const granted = await (await send({ ...body, approval })).json();
  expect(granted.key).toMatch(/^aos1_/);
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({
      secret_hash: await digest(granted.key),
      issued_by: 'actor',
      snapshot: preview.report,
    }),
  );
  expect(JSON.stringify(insert.mock.calls)).not.toContain(granted.key);
});
it('separates external read access from administrative actions and rejects unrelated school keys', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: null });
  mocks.serviceClient.mockReturnValue({ rpc });
  const key = newKey(school.project);
  expect((await send({ action: 'overview' }, key)).status).toBe(400);
  expect((await send({ action: 'read', scope: 'network' }, newKey('a'.repeat(20)))).status).toBe(
    403,
  );
  expect(rpc).not.toHaveBeenCalled();
  expect((await send({ action: 'read', scope: 'accounting' }, key)).status).toBe(403);
  expect(rpc).toHaveBeenCalledWith('read_school_exchange', {
    digest_key: await digest(key),
    requested_scope: 'accounting',
  });
});
it('imports only the remote project and report explicitly reviewed by the administrator', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: true });
  mocks.authenticate.mockResolvedValue({ client: { rpc }, profile });
  const project = 'b'.repeat(20);
  const key = newKey(project);
  const report = {
    project,
    site: 'https://other.school',
    school: 'Peer',
    version: 1,
    scope: 'network',
    period: { year: '2025/2026', term: 1, from: '2025-09-01', asOf: '2025-09-08' },
    learners: 38,
    attendance: null,
    performance: null,
  };
  const data = { id: crypto.randomUUID(), issuedAt: '2025-09-09T10:00:00Z', report };
  const remote = vi.fn(async () => Response.json(data));
  vi.stubGlobal('fetch', remote);
  const cmd = { action: 'connect', key };
  const preview = await send(cmd);
  expect(preview.status).toBe(200);
  const approval = (await preview.json()).digest;
  expect(remote).toHaveBeenCalledWith(
    'https://' + project + '.supabase.co/functions/v1/school-exchange',
    expect.objectContaining({
      redirect: 'error',
      headers: expect.objectContaining({ Authorization: 'Bearer ' + key }),
    }),
  );
  expect(rpc).not.toHaveBeenCalled();
  report.learners = 39;
  expect((await send({ ...cmd, approval })).status).toBe(409);
  report.learners = 38;
  expect((await send({ ...cmd, approval })).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('import_school_report', { actor: 'actor', envelope: data });
  report.project = 'a'.repeat(20);
  expect((await send(cmd)).status).toBe(400);
});
