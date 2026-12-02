import { createClient } from '@supabase/supabase-js';
import { allowedOrigins, HttpError, secureHandler } from './security.ts';
import { requireMfa } from './mfa.ts';
export { json, readJson, errorResponse } from './security.ts';

export function serveApi(handler: (request: Request) => Promise<Response>) {
  const local = /^http:\/\/(localhost|127\.0\.0\.1|kong)(:|\/)/.test(
    Deno.env.get('SUPABASE_URL') || '',
  );
  Deno.serve(secureHandler(handler, allowedOrigins(Deno.env.get('ALLOWED_ORIGINS'), local)));
}
export function serviceClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export async function authenticate(request: Request, endpoint: string) {
  const client = serviceClient();
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token || token.length > 8192) throw new HttpError(401, 'Unauthorized');
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Unauthorized');
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .single();
  if (profileError || !profile?.active)
    throw new HttpError(403, 'Account is inactive or unavailable');
  const limit = await client.rpc('reserve_api_request', { actor: data.user.id, endpoint });
  if (limit.error) throw new HttpError(503, 'Request protection unavailable. Please try again.');
  if (!limit.data) throw new HttpError(429, 'Request limit reached. Please try again in a minute.');
  await requireMfa(client, token, profile, data.user);
  return { client, profile, authUser: data.user };
}
