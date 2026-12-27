import { beforeAll, expect, it, vi } from 'vitest';

type Handler = (request: Request) => Promise<Response>;
const mocks = vi.hoisted(() => ({ serviceClient: vi.fn(), authenticate: vi.fn() }));
let handler: Handler, publicSite: Handler, accounts: Handler;
vi.mock('../../supabase/functions/_shared/http.ts', async () => ({
  ...(await import('../../supabase/functions/_shared/security')),
  ...mocks,
  serveApi: (fn: Handler) => {
    handler = fn;
  },
}));
beforeAll(async () => {
  const load = (name: string) =>
    import(/* @vite-ignore */ '../../supabase/functions/' + name + '/index.ts');
  await load('school-website');
  publicSite = handler;
  await load('admin-create-user');
  accounts = handler;
});
const school = crypto.randomUUID(),
  other = crypto.randomUUID();
const request = (body: unknown) =>
  new Request('https://example.test/?school=' + school, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

it('uses only the requested school website and never falls back to the primary site', async () => {
  const db = { from: vi.fn(), rpc: vi.fn().mockResolvedValue({ data: null }) };
  mocks.serviceClient.mockReturnValue(db);
  const action = 'public-content';
  expect((await publicSite(request({ action, school: other }))).status).toBe(400);
  expect(db.rpc).not.toHaveBeenCalled();
  expect((await publicSite(request({ action }))).status).toBe(404);
  expect(db.rpc).toHaveBeenCalledWith('campus_site', { school_id: school });
  expect(db.from).not.toHaveBeenCalled();
});

it.each(['update', 'deactivate'])(
  'refuses to %s a global account registered to another school',
  async (action) => {
    const id = crypto.randomUUID();
    const admin = {
      getUserById: vi.fn().mockResolvedValue({
        data: { user: { id, app_metadata: { aos_school: other, aos_portal: 'school-v1' } } },
      }),
      updateUserById: vi.fn(),
    };
    const profiles = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id } }),
      update: vi.fn(),
    };
    mocks.authenticate.mockResolvedValue({
      client: { campusId: school, from: () => profiles, auth: { admin } },
      profile: { id: crypto.randomUUID(), role: 'Administrator' },
    });
    expect(
      (
        await accounts(
          request({ action, id, role: 'Teacher', fullName: 'Local teacher', username: 'teacher' }),
        )
      ).status,
    ).toBe(403);
    expect(admin.getUserById).toHaveBeenCalledWith(id);
    expect(profiles.update).not.toHaveBeenCalled();
    expect(admin.updateUserById).not.toHaveBeenCalled();
  },
);
