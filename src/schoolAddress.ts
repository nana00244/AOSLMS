import project from './supabase-project.json' with { type: 'json' };
import site from './school-site.json' with { type: 'json' };
import { schoolScope } from './schoolScope';

const address = typeof window === 'undefined' ? undefined : window.location;
const pathname = address?.pathname || '/';
const params = new URLSearchParams(address?.search);
const route = /^\/s\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/([0-9a-f-]{36}))?(\/sign-in)?\/?$/.exec(
  pathname,
);
const legacy = schoolScope(params);
const shortName =
  route && !route[2] && legacy === null && route[1].length <= 48 ? route[1] : undefined;
export const primarySlug = site.usePrimaryDefaults ? 'ayisatu-owen' : undefined;
export const websiteEntry = Boolean(route && !route[3]);
export let schoolSlug = shortName;
export let campusId = (() => {
  if (pathname === '/s' || pathname.startsWith('/s/')) {
    if (!route || legacy !== null) return undefined;
    if (route[2]) return schoolScope(params, route[2]);
    return shortName && shortName === primarySlug ? null : undefined;
  }
  return legacy === null && pathname === '/school.html' ? undefined : legacy;
})();

export function schoolUrl(slug: string, path = '/') {
  const website = location.origin + '/s/' + slug;
  return path === '/school' ? website : website + '/sign-in' + (path === '/' ? '' : '#' + path);
}

// Resolve the school before importing any modules that initialise auth or device storage.
export async function resolveSchoolAddress() {
  if (campusId === null || (!campusId && !shortName)) return;
  const url = import.meta.env.VITE_SUPABASE_URL || project.url;
  const key = url + ':school-address:' + shortName;
  try {
    if (!navigator.onLine) {
      if (shortName) campusId = schoolScope(params, localStorage.getItem(key));
      return;
    }
    const response = await fetch(url + '/rest/v1/rpc/school_address', {
      method: 'POST',
      headers: {
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY || project.publishableKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(shortName ? { address_name: shortName } : { school_id: campusId }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return;
    const result = await response.json();
    if (
      !result ||
      !result.id ||
      !schoolScope(new URLSearchParams(), result.id) ||
      typeof result.slug !== 'string' ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(result.slug) ||
      (shortName ? result.slug !== shortName : result.id !== campusId)
    ) {
      if (shortName) localStorage.removeItem(key);
      return;
    }
    campusId = result.id;
    schoolSlug = result.slug;
    localStorage.setItem(url + ':school-address:' + result.slug, result.id);
  } catch {
    // Unresolved short addresses stay closed. Legacy IDs still work without a lookup.
  }
}
