import { schoolScope } from './schoolScope';
import site from './school-site.json' with { type: 'json' };

export const campusId = schoolScope(
  new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search),
);
export const schoolUrl = (school: string, path = '/') =>
  location.origin + location.pathname + '?school=' + encodeURIComponent(school) + '#' + path;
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
