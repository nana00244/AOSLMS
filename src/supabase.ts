import { createClient } from '@supabase/supabase-js';
import project from './supabase-project.json' with { type: 'json' };
import { campusId } from './currentSchool';
import { matchesSchool } from './schoolScope';
export { campusId };

const url = import.meta.env.VITE_SUPABASE_URL || project.url;
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY || project.publishableKey;

export const authStorageKey =
  `sb-${new URL(url).hostname.split('.')[0]}-auth-token` +
  (campusId === null ? '' : '-school-' + campusId);
export const offlineAccessDisabledKey = `${authStorageKey}-offline-disabled`;
/** UI-only offline guard; API authorization always verifies the signed token on the server. */
export function retainedAssuranceLevel(): string | undefined {
  try {
    const token = JSON.parse(localStorage.getItem(authStorageKey) || 'null')?.access_token;
    const part = token?.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    return part ? JSON.parse(atob(part)).aal : undefined;
  } catch {
    return undefined;
  }
}
/** Identify an existing local session only; all server access is still reauthorized. */
export function retainedAccountId(portal: 'school' | 'proprietor' = 'school'): string | undefined {
  try {
    if (localStorage.getItem(offlineAccessDisabledKey)) return undefined;
    const session = JSON.parse(localStorage.getItem(authStorageKey) || 'null');
    if (!session?.access_token || !session.refresh_token || typeof session.user?.id !== 'string')
      return;
    const meta = session.user.app_metadata;
    if (portal === 'proprietor') {
      if (campusId !== null || meta?.aos_school != null) return;
      if (meta?.aos_portal === 'groups-v1') return session.user.id;
    }
    if (matchesSchool(meta, campusId)) return session.user.id;
  } catch {
    return undefined;
  }
}

export const isSupabaseConfigured = Boolean(url && publishableKey && campusId !== undefined);
export const supabase = isSupabaseConfigured
  ? createClient(url!, publishableKey!, {
      auth: { storageKey: authStorageKey },
      global: {
        fetch: (input, init) => {
          if (typeof navigator !== 'undefined' && navigator.onLine === false)
            return Promise.reject(new TypeError('Network is offline'));
          const target =
            typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
          if (campusId && new URL(target).pathname.startsWith('/functions/v1/')) {
            const scoped = new URL(target);
            scoped.searchParams.set('school', campusId);
            return fetch(input instanceof Request ? new Request(scoped, input) : scoped, init);
          }
          // Bound auth requests so token refresh cannot indefinitely block opening
          // the retained workspace when Wi-Fi has no working internet connection.
          if (new URL(target).pathname.startsWith('/auth/v1/')) {
            const timeout = AbortSignal.timeout(8000);
            return fetch(input, {
              ...init,
              signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
            });
          }
          return fetch(input, init);
        },
      },
    })
  : null;
