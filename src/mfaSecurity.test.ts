import { describe, expect, it, vi } from 'vitest';
import { requireMfa } from '../supabase/functions/_shared/mfa';
import { errorResponse } from '../supabase/functions/_shared/security';

describe('server MFA boundary', () => {
  const profile = { id: 'admin-id', role: 'Administrator' };
  const enrolled = { factors: [{ status: 'verified' }] };
  const client = (claims: unknown, error: unknown = null) => ({
    auth: {
      getClaims: vi.fn(async () => ({ data: { claims }, error })),
    },
  });
  it('requires enrollment and AAL2 even when an admin has no factors', async () => {
    for (const user of [{}, { factors: [{ status: 'unverified' }] }, enrolled]) {
      await expect(
        requireMfa(client({ sub: profile.id, aal: 'aal1' }), 'jwt', profile, user),
      ).rejects.toMatchObject({ status: 403, code: 'MFA_REQUIRED' });
    }
    await expect(
      requireMfa(client({ sub: profile.id, aal: 'aal2' }), 'jwt', profile, {}),
    ).rejects.toMatchObject({ code: 'MFA_REQUIRED' });
  });
  it('verifies the exact bearer token and rejects invalid signatures or another subject', async () => {
    for (const server of [
      client({ sub: 'someone-else', aal: 'aal2' }),
      client(null, Error('invalid signature')),
    ])
      await expect(requireMfa(server, 'jwt', profile, enrolled)).rejects.toMatchObject({
        status: 401,
      });
    const server = client({ sub: profile.id, aal: 'aal2' });
    await expect(
      requireMfa(server, 'exact-request-token', profile, enrolled),
    ).resolves.toBeUndefined();
    expect(server.auth.getClaims).toHaveBeenCalledWith('exact-request-token');
  });
  it('preserves ordinary student access but protects any enrolled user', async () => {
    const student = { id: 'student-id', role: 'Student' };
    const server = client({ sub: student.id, aal: 'aal1' });
    await expect(requireMfa(server, 'jwt', student, {})).resolves.toBeUndefined();
    expect(server.auth.getClaims).not.toHaveBeenCalled();
    await expect(requireMfa(server, 'jwt', student, enrolled)).rejects.toMatchObject({
      code: 'MFA_REQUIRED',
    });
  });
  it('keeps MFA locked during a failed verification service request without revoking access', async () => {
    for (const status of [0, 429, 503]) {
      await expect(
        requireMfa(client(null, { status }), 'jwt', profile, enrolled),
      ).rejects.toMatchObject({ status: 503 });
    }
    const server = client(null);
    server.auth.getClaims.mockRejectedValue(new TypeError('network unavailable'));
    await expect(requireMfa(server, 'jwt', profile, enrolled)).rejects.toMatchObject({
      status: 503,
    });
  });
  it('returns a machine-readable challenge without disclosing records', async () => {
    const error = await requireMfa(
      client({ sub: profile.id, aal: 'aal1' }),
      'jwt',
      profile,
      enrolled,
    ).catch((e) => e);
    const response = errorResponse(error);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: 'Verify your authenticator to continue.',
      code: 'MFA_REQUIRED',
    });
  });
});
