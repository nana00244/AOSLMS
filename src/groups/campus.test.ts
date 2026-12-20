import { it, expect, vi } from 'vitest';
import { campusClient } from '../../supabase/functions/_shared/campus';
import { authenticateClient } from '../../supabase/functions/_shared/authenticate';
import { campusEmail } from '../accountRules';
const actor = crypto.randomUUID(),
  school = crypto.randomUUID(),
  other = crypto.randomUUID();
const user = {
  id: actor,
  app_metadata: { aos_portal: 'school-v1', aos_school: school },
  factors: [{ status: 'verified' }],
};
const request = (s: string) =>
  new Request('https://example.test/workspace?school=' + s, {
    headers: { authorization: 'Bearer sample' },
  });
it('separates usernames, checks the trusted school binding and keeps profile reads off the primary database', async () => {
  const root = {
    auth: {
      getUser: async () => ({ data: { user } }),
      getClaims: async () => ({ data: { claims: { sub: actor, aal: 'aal2' } } }),
    },
    from: vi.fn(),
    rpc: vi
      .fn()
      .mockResolvedValueOnce({ data: [{ id: actor, role: 'Administrator', active: true }] })
      .mockResolvedValueOnce({ data: true }),
  };
  expect(campusEmail(school, 'Head')).not.toBe(campusEmail(other, 'head'));
  await expect(authenticateClient(root as any, request(other), 'workspace')).rejects.toMatchObject({
    status: 403,
  });
  expect(root.rpc).not.toHaveBeenCalled();
  const session = await authenticateClient(root as any, request(school), 'workspace');
  expect(session.client.campusId).toBe(school);
  expect(root.from).not.toHaveBeenCalled();
  for (const [fn, args] of root.rpc.mock.calls) {
    expect(fn).toBe('campus_query');
    expect(args).toMatchObject({ actor_id: actor, school_id: school });
  }
});
it('preserves projections, filters and pagination on the scoped learning hub and Ghana reporting reads', async () => {
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({
      data: [{ value: { id: 'p', classId: 'JHS 1', guardian: 'private' } }],
    })
    .mockResolvedValueOnce({ data: [{ changed_at: 'today', inputs: {}, unused: 1 }] });
  const bound = campusClient({ rpc } as any, school, actor);
  const roster = await bound
    .from('workspace_entries')
    .select('id:value->>id,classId:value->>classId')
    .eq('section', 'students')
    .order('entry_key')
    .range(500, 999);
  expect(roster.data).toEqual([{ id: 'p', classId: 'JHS 1' }]);
  expect(rpc.mock.calls[0][1].cmd).toMatchObject({
    filters: [{ key: 'section', val: 'students' }],
    start: 500,
    count: 500,
  });
  expect(
    (await bound.from('ghana_reporting_drafts').select('changedAt:changed_at,inputs').maybeSingle())
      .data,
  ).toEqual({ changedAt: 'today', inputs: {} });
});
it('fails closed if a paused or revoked school is requested', async () => {
  const bound = campusClient(
    { rpc: async () => ({ error: { code: '42501' } }) } as any,
    school,
    actor,
  );
  await expect(Promise.resolve(bound.from('profiles').select('*'))).rejects.toMatchObject({
    status: 403,
  });
});
