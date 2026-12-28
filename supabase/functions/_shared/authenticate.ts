import { isAuthSessionMissingError, type SupabaseClient } from '@supabase/supabase-js';
import { HttpError } from './security.ts';
import { requireMfa } from './mfa.ts';
import { campusClient, type BoundClient } from './campus.ts';
import { matchesSchool, schoolScope } from '../../../src/schoolScope.ts';

const unavailable = () =>
  new HttpError(503, 'Access verification is temporarily unavailable. Please try again.');

/** A failed dependency must never masquerade as a revoked account. */
export async function authenticateClient(client: BoundClient, request: Request, endpoint: string) {
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token || token.length > 8192) throw new HttpError(401, 'Unauthorized');
  const { data, error } = await client.auth.getUser(token).catch(() => {
    throw unavailable();
  });
  if (error) {
    // The SDK converts session_not_found into a status-400 error without a code.
    if (
      isAuthSessionMissingError(error) ||
      [401, 403].includes(error.status ?? 0) ||
      ['bad_jwt', 'invalid_jwt', 'session_not_found'].includes(error.code ?? '')
    )
      throw new HttpError(401, 'Unauthorized');
    throw unavailable();
  }
  if (!data.user) throw new HttpError(401, 'Unauthorized');
  const school = schoolScope(new URL(request.url).searchParams);
  if (!matchesSchool(data.user.app_metadata, school))
    throw new HttpError(403, 'Use your own school sign-in address.');
  if (school) {
    if (endpoint === 'workspace') {
      const access = await client
        .rpc('campus_workspace_access', {
          school_id: school,
          actor_id: data.user.id,
        })
        .then(
          (result) => result,
          () => {
            throw unavailable();
          },
        );
      if (access.error?.code === '42501') throw new HttpError(403, 'School access is unavailable.');
      if (access.error || !access.data) throw unavailable();
      const { profile, allowed } = access.data;
      if (!profile?.active || profile.id !== data.user.id) throw unavailable();
      if (!allowed)
        throw new HttpError(429, 'Request limit reached. Please try again in a minute.');
      await requireMfa(client, token, profile, data.user);
      return { client: campusClient(client, school, data.user.id), profile, authUser: data.user };
    }
    client = campusClient(client, school, data.user.id);
  }
  const { data: profile, error: profileError } = await Promise.resolve(
    client.from('profiles').select('*').eq('id', data.user.id).maybeSingle(),
  ).catch((e) => {
    if (e instanceof HttpError) throw e;
    throw unavailable();
  });
  if (profileError) throw unavailable();
  if (!profile?.active) throw new HttpError(403, 'Account is inactive or unavailable');
  const limit = await Promise.resolve(
    client.rpc('reserve_api_request', { actor: data.user.id, endpoint }),
  ).catch(() => {
    throw new HttpError(503, 'Request protection unavailable. Please try again.');
  });
  if (limit.error) throw new HttpError(503, 'Request protection unavailable. Please try again.');
  if (!limit.data) throw new HttpError(429, 'Request limit reached. Please try again in a minute.');
  await requireMfa(client, token, profile, data.user);
  return { client, profile, authUser: data.user };
}
