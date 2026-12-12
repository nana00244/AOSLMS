import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { authenticateClient } from '../supabase/functions/_shared/authenticate';
import { errorResponse } from '../supabase/functions/_shared/security';

const request = (token = 'exact-session-token') =>
  new Request('https://project.supabase.co/functions/v1/workspace', {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
function backend() {
  const user = { id: 'account-id' };
  const profile = { id: user.id, active: true, role: 'Teacher' };
  const getUser = vi.fn(async (): Promise<any> => ({ data: { user }, error: null }));
  const maybeSingle = vi.fn(async (): Promise<any> => ({ data: profile, error: null }));
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const rpc = vi.fn(async (): Promise<any> => ({ data: true, error: null }));
  const getClaims = vi.fn(async (): Promise<any> => ({
    data: { claims: { sub: user.id, aal: 'aal1' } },
    error: null,
  }));
  const client = { auth: { getUser, getClaims }, from, rpc } as unknown as SupabaseClient;
  return { client, user, profile, getUser, getClaims, maybeSingle, eq, from, rpc };
}

describe('authentication dependency failures', () => {
  it('asks the user to sign in when Supabase no longer has their session', async () => {
    const fetch = vi.fn(async () =>
      Response.json(
        { code: 'session_not_found', message: 'Session not found' },
        {
          status: 403,
          headers: { 'X-Supabase-Api-Version': '2024-01-01' },
        },
      ),
    );
    const client = createClient('https://project.supabase.co', 'test-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch },
    });
    await expect(authenticateClient(client, request(), 'workspace')).rejects.toMatchObject({
      status: 401,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('returns sanitized 503 for Auth outages and never queries or grants profile access', async () => {
    for (const failure of [
      { status: 0, name: 'AuthRetryableFetchError', message: 'private upstream detail' },
      { status: 429, message: 'private upstream detail' },
      { status: 500, message: 'private upstream detail' },
      { status: 503, message: 'private upstream detail' },
      new TypeError('private upstream detail'),
    ]) {
      const server = backend();
      if (failure instanceof Error) server.getUser.mockRejectedValue(failure);
      else server.getUser.mockResolvedValue({ data: { user: null }, error: failure });
      const error = await authenticateClient(server.client, request(), 'workspace').catch((e) => e);
      const response = errorResponse(error);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: 'Access verification is temporarily unavailable. Please try again.',
      });
      expect(server.from).not.toHaveBeenCalled();
      expect(server.rpc).not.toHaveBeenCalled();
    }
  });

  it('still rejects missing, invalid and revoked sessions with 401', async () => {
    for (const failure of [{ status: 401 }, { status: 403 }, { status: 400, code: 'bad_jwt' }]) {
      const server = backend();
      server.getUser.mockResolvedValue({ data: { user: null }, error: failure });
      await expect(authenticateClient(server.client, request(), 'workspace')).rejects.toMatchObject(
        { status: 401 },
      );
      expect(server.from).not.toHaveBeenCalled();
    }
    const server = backend();
    await expect(authenticateClient(server.client, request(''), 'workspace')).rejects.toMatchObject(
      { status: 401 },
    );
    expect(server.getUser).not.toHaveBeenCalled();
    server.getUser.mockResolvedValue({ data: { user: null }, error: null });
    await expect(authenticateClient(server.client, request(), 'workspace')).rejects.toMatchObject({
      status: 401,
    });
  });

  it('distinguishes a failed profile read from a confirmed missing or inactive account', async () => {
    for (const failure of [
      { code: '57014', message: 'private SQL details' },
      new TypeError('network'),
    ]) {
      const server = backend();
      if (failure instanceof Error) server.maybeSingle.mockRejectedValue(failure);
      else server.maybeSingle.mockResolvedValue({ data: null, error: failure });
      await expect(authenticateClient(server.client, request(), 'workspace')).rejects.toMatchObject(
        { status: 503 },
      );
      expect(server.rpc).not.toHaveBeenCalled();
    }
    for (const profile of [null, { id: 'account-id', active: false }]) {
      const server = backend();
      server.maybeSingle.mockResolvedValue({ data: profile, error: null });
      await expect(authenticateClient(server.client, request(), 'workspace')).rejects.toMatchObject(
        { status: 403 },
      );
      expect(server.rpc).not.toHaveBeenCalled();
    }
  });

  it('retains rate protection and MFA before returning an authorized identity', async () => {
    const server = backend();
    await expect(authenticateClient(server.client, request(), 'workspace')).resolves.toMatchObject({
      profile: server.profile,
      authUser: server.user,
    });
    expect(server.getUser).toHaveBeenCalledWith('exact-session-token');
    expect(server.eq).toHaveBeenCalledWith('id', server.user.id);
    expect(server.rpc).toHaveBeenCalledWith('reserve_api_request', {
      actor: server.user.id,
      endpoint: 'workspace',
    });
    server.rpc.mockResolvedValue({ data: false, error: null });
    await expect(authenticateClient(server.client, request(), 'workspace')).rejects.toMatchObject({
      status: 429,
    });
    server.rpc.mockRejectedValue(new TypeError('upstream private details'));
    await expect(authenticateClient(server.client, request(), 'workspace')).rejects.toMatchObject({
      status: 503,
    });
    server.rpc.mockResolvedValue({ data: true, error: null });
    server.profile.role = 'Administrator';
    await expect(authenticateClient(server.client, request(), 'workspace')).rejects.toMatchObject({
      status: 403,
      code: 'MFA_REQUIRED',
    });
  });
});
