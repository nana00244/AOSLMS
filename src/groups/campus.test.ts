import { it, expect, vi } from 'vitest';
import { campusClient } from '../../supabase/functions/_shared/campus';
import { authenticateClient } from '../../supabase/functions/_shared/authenticate';
import { campusEmail, loginIdentifier } from '../accountRules';
import { matchesSchool, schoolScope } from '../schoolScope';
const actor = crypto.randomUUID(),
  school = crypto.randomUUID(),
  other = crypto.randomUUID();
const user = {
  id: actor,
  app_metadata: { aos_portal: 'school-v1', aos_school: school },
  factors: [{ status: 'verified' }],
};
it('keeps a truncated hosted-school link out of the primary workspace', async () => {
  vi.stubGlobal('window', { location: { pathname: '/school.html', search: '' } });
  try {
    vi.resetModules();
    expect((await import('../currentSchool')).campusId).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});
it('separates device history for overlapping learner numbers and ignores unlabelled records', async () => {
  const legacy = 'nacca_student_practice_history_P1';
  const records = new Map([[legacy, '[{"id":"unknown"}]']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => records.get(key) });
  try {
    for (const query of ['?school=' + school, '?school=' + other, '']) {
      vi.resetModules();
      vi.stubGlobal('window', { location: { search: query } });
      const history = await import('../nacca/practiceHistory');
      expect(history.loadPracticeHistory('P1')).toEqual([]);
      records.set(history.practiceHistoryKey('P1'), JSON.stringify([{ id: query }]));
      expect(history.loadPracticeHistory('P1')).toEqual([{ id: query }]);
    }
    expect(records.size).toBe(4);
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});
const request = (s: string) =>
  new Request('https://example.test/workspace?school=' + s, {
    headers: { authorization: 'Bearer sample' },
  });
it('distinguishes an absent school from a malformed, duplicated or conflicting selection', () => {
  const query = new URLSearchParams({ school });
  expect(schoolScope(new URLSearchParams())).toBeNull();
  expect(schoolScope(new URLSearchParams(), school)).toBe(school);
  expect(schoolScope(query)).toBe(school);
  expect(schoolScope(query, school)).toBe(school);
  expect(schoolScope(query, other)).toBeUndefined();
  for (const id of ['', '-'.repeat(36), 'invalid'])
    expect(schoolScope(new URLSearchParams({ school: id }))).toBeUndefined();
  query.append('school', school);
  expect(schoolScope(query)).toBeUndefined();
  expect(matchesSchool(undefined, null)).toBe(true);
  expect(matchesSchool(undefined, undefined)).toBe(false);
  expect(matchesSchool({ aos_portal: 'groups-v1' }, null)).toBe(false);
  expect(matchesSchool(user.app_metadata, null)).toBe(false);
  expect(matchesSchool(user.app_metadata, school)).toBe(true);
  expect(matchesSchool(user.app_metadata, other)).toBe(false);
  expect(matchesSchool({ aos_school: school }, school)).toBe(false);
  expect(() => loginIdentifier(campusEmail(school, 'head'))).toThrow();
  expect(() => loginIdentifier('manager@groups.aoslms.invalid')).toThrow();
});
it('separates usernames, checks the trusted school binding and keeps profile reads off the primary database', async () => {
  const root = {
    auth: {
      getUser: async () => ({ data: { user } }),
      getClaims: async () => ({ data: { claims: { sub: actor, aal: 'aal2' } } }),
    },
    from: vi.fn(),
    rpc: vi.fn().mockResolvedValue({
      data: { profile: { id: actor, role: 'Administrator', active: true }, allowed: true },
    }),
  };
  expect(campusEmail(school, 'Head')).not.toBe(campusEmail(other, 'head'));
  await expect(authenticateClient(root as any, request(other), 'workspace')).rejects.toMatchObject({
    status: 403,
  });
  expect(root.rpc).not.toHaveBeenCalled();
  await expect(
    authenticateClient(root as any, request(school + '&school=' + other), 'workspace'),
  ).rejects.toMatchObject({ status: 403 });
  expect(root.rpc).not.toHaveBeenCalled();
  const session = await authenticateClient(root as any, request(school), 'workspace');
  expect(session.client.campusId).toBe(school);
  expect(root.from).not.toHaveBeenCalled();
  expect(root.rpc).toHaveBeenCalledExactlyOnceWith('campus_workspace_access', {
    actor_id: actor,
    school_id: school,
  });
  root.rpc.mockResolvedValueOnce({
    data: { profile: { id: actor, active: true }, allowed: false },
  });
  await expect(authenticateClient(root as any, request(school), 'workspace')).rejects.toMatchObject(
    {
      status: 429,
    },
  );
  root.rpc.mockResolvedValueOnce({ error: { code: '42501' } });
  await expect(authenticateClient(root as any, request(school), 'workspace')).rejects.toMatchObject(
    {
      status: 403,
    },
  );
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
