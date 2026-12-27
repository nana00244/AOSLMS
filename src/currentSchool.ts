import { schoolScope } from './schoolScope';
import site from './school-site.json' with { type: 'json' };

const address = typeof window === 'undefined' ? undefined : window.location;
const pathname = address?.pathname || '/';
const params = new URLSearchParams(address?.search);
// The name is descriptive. Only the immutable school ID identifies a workspace, even after a rename.
const route = /^(\/s\/[a-z0-9]+(?:-[a-z0-9]+)*\/([^/]+))(\/sign-in)?\/?$/.exec(pathname);
export const schoolPath = route?.[1];
export const websiteEntry = Boolean(schoolPath && !route?.[3]);
export const campusId = (() => {
  if (pathname === '/s' || pathname.startsWith('/s/')) {
    if (!route || params.has('school')) return undefined;
    return schoolScope(params, route[2]);
  }
  const scope = schoolScope(params);
  return scope === null && pathname === '/school.html' ? undefined : scope;
})();
export function schoolUrl(id: string, name: string, path = '/') {
  const slug =
    name
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 48)
      .replace(/^-|-$/g, '') || 'school';
  const website = location.origin + '/s/' + slug + '/' + encodeURIComponent(id);
  if (path === '/school') return website;
  return website + '/sign-in' + (path === '/' ? '' : '#' + path);
}
// Old quiz and practice keys had no school identifier. Never assign them to a school by guesswork.
export const schoolKey = (key: string) =>
  `school:${campusId === null ? site.project : campusId}:${key}`;
export const primarySchool = campusId === null && site.usePrimaryDefaults;
export const defaultCrest = primarySchool ? './crest.svg' : './school-mark.svg';
export const schoolName = primarySchool ? undefined : campusId ? 'School' : site.brand;
const colours = ['#116453', '#77405c', '#27548a', '#8b4128', '#51418b', '#166076'];
export const schoolAccent = primarySchool
  ? undefined
  : colours[
      Array.from(campusId || site.project).reduce(
        (n, character) => n + character.charCodeAt(0),
        0,
      ) % colours.length
    ];
