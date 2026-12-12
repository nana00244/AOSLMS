import { createClient } from '@supabase/supabase-js';
import { allowedOrigins, secureHandler } from './security.ts';
import { authenticateClient } from './authenticate.ts';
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
  return authenticateClient(serviceClient(), request, endpoint);
}
