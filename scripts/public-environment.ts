import project from '../src/supabase-project.json';
import school from '../src/school-site.json';

/** A copied checkout or a stale host setting must not switch schools. */
export function validateSchoolDeployment(
  env: Record<string, unknown>,
  host: Record<string, string | undefined>,
) {
  const expected = 'https://' + school.project + '.supabase.co';
  validatePublicEnvironment({ VITE_SUPABASE_ANON_KEY: project.publishableKey });
  if (
    project.url !== expected ||
    (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_URL !== expected) ||
    (env.VITE_SUPABASE_ANON_KEY && env.VITE_SUPABASE_ANON_KEY !== project.publishableKey)
  )
    throw new Error('Deployment does not match this school’s Supabase configuration.');
  if (
    (host.VERCEL_PROJECT_ID && host.VERCEL_PROJECT_ID !== school.vercel) ||
    (host.VERCEL_GIT_REPO_SLUG && host.VERCEL_GIT_REPO_SLUG.toLowerCase() !== school.repository)
  )
    throw new Error('Wrong Vercel project or Git repository for this school.');
}

/** Vite publishes VITE_* values. Reject private keys before they enter a bundle. */
export function validatePublicEnvironment(env: Record<string, unknown>) {
  const allowed = new Set(['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_DEMO_MODE']);
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('VITE_')) continue;
    if (!allowed.has(name)) throw new Error(`Unexpected public environment variable: ${name}`);
    if (name === 'VITE_DEMO_MODE' && value && value !== 'false')
      throw new Error('Demo mode must be disabled in production builds');
    if (name === 'VITE_SUPABASE_ANON_KEY' && value) {
      const key = String(value);
      if (key.startsWith('sb_publishable_')) continue;
      let role: unknown;
      try {
        role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role;
      } catch {
        /* Invalid or secret keys must never reach the browser. */
      }
      if (role !== 'anon')
        throw new Error('The browser requires a Supabase publishable or anon key');
    }
    if (name === 'VITE_SUPABASE_URL' && value) {
      const url = new URL(String(value));
      if (url.protocol !== 'https:' || url.username || url.password)
        throw new Error('Production Supabase URL must use HTTPS without credentials');
    }
  }
}
