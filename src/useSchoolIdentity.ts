import { useLayoutEffect } from 'react';
import type { SchoolWebsiteContent } from './data';
import { contrastingInk } from './schoolWebsiteModel';
import { defaultCrest, primarySchool, schoolAccent, schoolName } from './currentSchool';

export function useSchoolIdentity(
  site?: SchoolWebsiteContent,
  name?: string,
  crest?: string,
  page?: string,
) {
  const title = name || site?.brandName || schoolName;
  const logo = crest || site?.logo || defaultCrest;
  const accent = site?.theme?.accent || schoolAccent;
  useLayoutEffect(() => {
    if (primarySchool || !title || !accent || (!site && !name && !page)) return;
    document.title = [page, title].filter(Boolean).join(' · ');
    document.querySelector('link[rel="icon"]')?.setAttribute('href', logo);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', accent);
    document.documentElement.dataset.school = 'custom';
    document.documentElement.style.setProperty('--campus-accent', accent);
    document.documentElement.style.setProperty(
      '--campus-panel',
      contrastingInk(accent) === '#fff'
        ? accent
        : 'color-mix(in srgb, var(--campus-accent) 40%, #101820)',
    );
  }, [title, page, logo, accent, site, name]);
}
