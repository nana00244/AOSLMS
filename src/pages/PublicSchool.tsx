import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, GraduationCap } from 'lucide-react';
import { invokeBackend } from '../backend';
import { campusId } from '../supabase';
import { schoolName } from '../currentSchool';
import { useSchoolIdentity } from '../useSchoolIdentity';
import { useStore } from '../store';
import { normalizeSchoolSite, schoolPagePath } from '../schoolWebsiteModel';
import { SchoolSiteCanvas } from './SchoolSiteCanvas';
import { SchoolWebsiteBuilder } from './SchoolWebsiteBuilder';

export function PublicSchool() {
  const { pathname } = useLocation();
  const { data, user, role, authLoading } = useStore();
  const admin = pathname === '/school-admin' || pathname === '/admin/website';
  const saved = useMemo(
    () =>
      normalizeSchoolSite(
        data.settings.publicSite,
        schoolName === undefined ? undefined : data.settings.name || schoolName,
      ),
    [data.settings.publicSite, data.settings.name],
  );
  const [published, setPublished] = useState<typeof saved>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [starter] = useState(() => normalizeSchoolSite(undefined, schoolName));
  const site = admin ? saved : published || starter;
  const path = pathname === '/' ? '/school' : pathname.replace(/\/+$/, '');
  const pageKey = Object.keys(site.pages).find(
    (key) => schoolPagePath(key) === path || (key !== 'home' && path === '/school/' + key),
  );
  useSchoolIdentity(
    site,
    undefined,
    undefined,
    admin ? 'Website studio' : pageKey && site.pages[pageKey].title,
  );
  useEffect(() => {
    if (admin) return;
    let active = true;
    void invokeBackend('school-website', {
      action: 'public-content',
      ...(campusId ? { school: campusId } : {}),
    })
      .then((result) => {
        if (campusId && !result.site?.pages?.home) throw Error('Website unavailable');
        if (active) setPublished(normalizeSchoolSite(result.site, schoolName));
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [admin]);
  if (admin) {
    if (authLoading) return <p role="status">Loading website editor…</p>;
    if (role !== 'Administrator' || !user)
      return (
        <main className="school-admin-gate">
          <div>
            <GraduationCap size={36} />
            <h1>School website editor</h1>
            <p>Sign in with an administrator account to update the public school website.</p>
            <Link className="school-button" to="/">
              Open staff sign in <ArrowRight size={17} />
            </Link>
          </div>
        </main>
      );
    return (
      <SchoolWebsiteBuilder
        key={user.id}
        owner={user.id}
        published={saved}
        source={data.settings.publicSite}
      />
    );
  }
  if (campusId && !published)
    return (
      <main className="school-admin-gate">
        <p role="status">
          {loadFailed ? 'This school website is unavailable.' : 'Loading school website…'}
        </p>
      </main>
    );
  if (!pageKey)
    return (
      <main className="school-admin-gate">
        <div>
          {!published && !loadFailed ? (
            <p role="status">Loading school page…</p>
          ) : (
            <>
              <h1>{loadFailed ? 'Could not load this page' : 'Page not found'}</h1>
              <Link className="school-button" to="/school">
                School homepage
              </Link>
            </>
          )}
        </div>
      </main>
    );
  return <SchoolSiteCanvas site={site} pageKey={pageKey} />;
}
