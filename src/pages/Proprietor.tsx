import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  School,
  Plus,
  ArrowLeft,
  RefreshCw,
  ShieldCheck,
  UsersRound,
  Landmark,
} from 'lucide-react';
import { supabase, offlineAccessDisabledKey } from '../supabase';
import { invokeBackend, isMfaRequired, isAccessDenied } from '../backend';
import { MfaSecurity } from '../components/MfaSecurity';
import { Field, Button } from '../components/ui';
import { address, username, type Home, type Workspace, type Campus } from '../groups/model';
import { Wizard, Classroom } from '../groups/School';
import { Reports, Review, People } from '../groups/Management';
import '../groups/groups.css';

type Account = { id: string; dedicated: boolean };
type Panel =
  | { view: 'Schools' | 'Reports' | 'Access' | 'Link' | 'Activity' }
  | { view: 'Setup'; school?: Extract<Campus, { kind: 'hosted' }> }
  | { view: 'Workspace'; school: Workspace };
const message = (e: unknown) => (e instanceof Error ? e.message : 'Please try again.');
function Login() {
  const [activate, setActivate] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <section className="gp-box gp-narrow">
      <h1>{activate ? 'Activate your invitation' : 'Group proprietor sign-in'}</h1>
      <p>
        For group owners, proprietors and campus leads. School administrators can use their usual
        school sign-in, then open Schools &amp; integrations.
      </p>
      <form
        className="gp-stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          const fields = new FormData(e.currentTarget);
          const user = String(fields.get('username')).trim(),
            password = String(fields.get('password'));
          try {
            if (!supabase) throw Error('School service unavailable.');
            if (!username.safeParse(user).success)
              throw Error(
                'Use 3–32 letters, numbers, dots, hyphens or underscores. Start with a letter or number.',
              );
            if (activate) {
              if (password !== fields.get('confirm')) throw Error('Passwords must match.');
              await invokeBackend('proprietor', {
                action: 'activate',
                code: String(fields.get('code')).trim(),
                username: user,
                password,
              });
              setActivate(false);
            }
            const result = await supabase.auth.signInWithPassword({
              email: address(user),
              password,
            });
            if (result.error) throw result.error;
            localStorage.removeItem(offlineAccessDisabledKey);
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {activate && (
          <Field label="Invitation code">
            <input name="code" type="password" autoComplete="off" required />
          </Field>
        )}
        <Field label="Username">
          <input name="username" autoComplete="username" required />
        </Field>
        <Field
          label="Password"
          hint={
            activate
              ? 'At least 12 characters. You will also need an authenticator app.'
              : undefined
          }
        >
          <input
            name="password"
            type="password"
            minLength={12}
            required
            autoComplete={activate ? 'new-password' : 'current-password'}
          />
        </Field>
        {activate && (
          <Field label="Confirm password">
            <input name="confirm" type="password" autoComplete="new-password" required />
          </Field>
        )}
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy}>{activate ? 'Activate account' : 'Sign in'}</Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setActivate(!activate);
            setError('');
          }}
        >
          {activate ? 'Return to sign-in' : 'I have an invitation'}
        </Button>
        <Link to="/">School sign-in</Link>
      </form>
    </section>
  );
}
export default function Proprietor() {
  const [account, setAccount] = useState<Account | null>();
  useEffect(() => {
    if (!supabase) {
      setAccount(null);
      return;
    }
    const listener = supabase.auth.onAuthStateChange((event, session) => {
      setAccount(
        session && (!localStorage.getItem(offlineAccessDisabledKey) || event === 'SIGNED_IN')
          ? {
              id: session.user.id,
              dedicated: session.user.app_metadata?.aos_portal === 'groups-v1',
            }
          : null,
      );
    });
    return () => listener.data.subscription.unsubscribe();
  }, []);
  return (
    <main className="gp">
      <div className="gp-wrap">
        <div className="gp-brand">
          <School /> AOS <span>School groups</span>
        </div>
        {account === undefined ? (
          <p role="status">Checking sign-in…</p>
        ) : account ? (
          <Portal key={account.id} account={account} />
        ) : (
          <Login />
        )}
      </div>
    </main>
  );
}
function Portal({ account }: { account: Account }) {
  const [home, setHome] = useState<Home>(),
    [create, setCreate] = useState(false),
    [panel, setPanel] = useState<Panel>({ view: 'Schools' });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [mfa, setMfa] = useState(false);
  const dirty = useRef(false),
    locked = useRef(false);
  const call = (body: unknown) => invokeBackend('proprietor', body, account.id);
  function change(next: Panel, force = false) {
    if (!force && dirty.current && !confirm('Discard unsaved changes?')) return;
    dirty.current = false;
    setPanel(next);
    setNotice('');
    setError('');
    window.scrollTo(0, 0);
  }
  function handle(e: unknown) {
    if (isAccessDenied(e) || isMfaRequired(e)) {
      setHome(undefined);
      setCreate(false);
      change({ view: 'Schools' }, true);
    }
    if (isMfaRequired(e)) setMfa(true);
    else {
      setError(message(e));
      window.scrollTo(0, 0);
    }
  }
  async function run(fn: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      handle(e);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function refresh() {
    const data = await call({ action: 'home' });
    setMfa(false);
    setCreate(Boolean(data.setup));
    setHome(data.setup ? undefined : data);
    return data as Home;
  }
  async function done(msg: string) {
    change({ view: 'Schools' }, true);
    await refresh();
    setNotice(msg);
  }
  useEffect(() => {
    void run(async () => {
      await refresh();
    });
    const guard = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, []);
  useEffect(() => {
    if (!home) return;
    let active = true;
    const check = async () => {
      if (document.hidden || locked.current) return;
      try {
        const latest: Home = await call({ action: 'home' });
        if (!active || locked.current) return;
        if (
          latest.id !== home.id ||
          latest.role !== home.role ||
          (panel.view === 'Workspace' &&
            !latest.campuses.some((c) => c.id === panel.school.id && c.active))
        ) {
          change({ view: 'Schools' }, true);
          setHome(latest);
          setError('Your school access has changed.');
        }
      } catch (e) {
        if (active && !locked.current && (isAccessDenied(e) || isMfaRequired(e))) handle(e);
      }
    };
    const id = setInterval(check, 60000);
    window.addEventListener('focus', check);
    return () => {
      active = false;
      clearInterval(id);
      window.removeEventListener('focus', check);
    };
  }, [home, panel]);
  const signOut = async () => {
    if (dirty.current && !confirm('Discard unsaved changes and sign out?')) return;
    localStorage.setItem(offlineAccessDisabledKey, 'true');
    dirty.current = false;
    setHome(undefined);
    change({ view: 'Schools' }, true);
    await supabase?.auth.signOut({ scope: 'local' });
  };
  const savedSchool = (id: string, revision: number, learners: number) =>
    setHome(
      (previous) =>
        previous && {
          ...previous,
          campuses: previous.campuses.map((c) => (c.id === id ? { ...c, revision, learners } : c)),
        },
    );
  const actions = { call, run, done, dirty, savedSchool };
  const lead = home?.role === 'Campus lead';
  const back = () => change({ view: 'Schools' });
  if (mfa)
    return (
      <section className="gp-box gp-narrow">
        <MfaSecurity
          required
          onVerified={async () => {
            setMfa(false);
            await run(async () => {
              await refresh();
            });
          }}
          onSignOut={signOut}
        />
      </section>
    );
  return (
    <>
      <div className="gp-hero">
        <div>
          <small>{home?.role || 'Administration'}</small>
          <h1>{home?.name || 'Set up your school group'}</h1>
          <p>
            {lead
              ? 'Manage your assigned school.'
              : 'Register schools, manage access and compare reviewed reports.'}
          </p>
        </div>
        {account.dedicated ? (
          <Button variant="secondary" disabled={busy} onClick={signOut}>
            Sign out
          </Button>
        ) : (
          <Link
            className="btn btn-secondary"
            to="/school-network"
            onClick={(e) => {
              if (dirty.current && !confirm('Discard unsaved changes?')) e.preventDefault();
            }}
          >
            Schools &amp; integrations
          </Link>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && (
        <p className="gp-notice" role="status">
          {notice}
        </p>
      )}
      {busy && <p role="status">Working…</p>}
      <fieldset disabled={busy}>
        {create ? (
          <form
            className="gp-box gp-narrow"
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get('name')).trim();
              void run(async () => {
                await call({ action: 'create', name });
                await done(
                  'Group created. Register your first school or connect a reviewed report.',
                );
              });
            }}
          >
            <h2>Create a private group</h2>
            <p>
              Use your organisation’s name, even if you have one school. Your existing school stays
              separate until you share a report.
            </p>
            <Field label="Group name">
              <input
                name="name"
                placeholder="e.g. Adom Education Group"
                minLength={2}
                maxLength={100}
                required
              />
            </Field>
            <Button>Create group</Button>
          </form>
        ) : home ? (
          <>
            <div className="gp-row gp-between">
              <nav className="gp-row">
                {(['Schools', 'Reports', 'Access', 'Activity'] as const).map((tab) =>
                  (tab === 'Access' && home.role !== 'Owner') ||
                  (tab === 'Activity' && lead) ? null : (
                    <Button
                      key={tab}
                      variant={panel.view === tab ? 'primary' : 'secondary'}
                      onClick={() => change({ view: tab })}
                    >
                      {tab}
                    </Button>
                  ),
                )}
              </nav>
              {panel.view === 'Schools' ? (
                <Button
                  variant="ghost"
                  onClick={() =>
                    run(async () => {
                      await refresh();
                    })
                  }
                >
                  <RefreshCw size={16} /> Refresh
                </Button>
              ) : (
                <Button variant="ghost" onClick={back}>
                  <ArrowLeft size={16} /> Directory
                </Button>
              )}
            </div>
            {panel.view === 'Schools' && (
              <>
                <div className="gp-row gp-between">
                  <h2>Schools ({home.campuses.length})</h2>
                  {!lead && (
                    <div className="gp-row">
                      <Button variant="secondary" onClick={() => change({ view: 'Link' })}>
                        Connect report
                      </Button>
                      <Button onClick={() => change({ view: 'Setup' })}>
                        <Plus size={17} />
                        Register school
                      </Button>
                    </div>
                  )}
                </div>
                {!home.campuses.length && (
                  <section className="gp-box">
                    <h3>{lead ? 'No active assignment' : 'Start with one school'}</h3>
                    <p>
                      {lead
                        ? 'Contact your group owner.'
                        : 'Register a hosted school for enrolment, attendance and term scores. For an existing full AOS installation, connect an approved report instead.'}
                    </p>
                  </section>
                )}
                <div className="gp-grid">
                  {home.campuses.map((c) => (
                    <article className="gp-box" key={c.id}>
                      <div className="gp-row gp-between">
                        <Landmark />
                        <small>
                          {c.active
                            ? c.kind === 'hosted'
                              ? 'Hosted school'
                              : 'Report only'
                            : 'Paused'}
                        </small>
                      </div>
                      <h2>{c.name}</h2>
                      {c.kind === 'hosted' ? (
                        <>
                          <p>
                            {c.setup.district} · {c.setup.region}
                            <br />
                            {c.setup.year} · Term {c.setup.term}
                          </p>
                          <p>
                            <UsersRound size={15} /> {c.learners} learners ·{' '}
                            {c.setup.classes.length} classes
                          </p>
                        </>
                      ) : (
                        <p>
                          {c.setup.site}
                          <br />
                          Only approved summaries are available.
                        </p>
                      )}
                      <div className="gp-row">
                        {c.active && c.kind === 'hosted' && (
                          <>
                            <Button
                              onClick={() =>
                                run(async () => {
                                  const school = await call({ action: 'open', campus: c.id });
                                  change({ view: 'Workspace', school });
                                })
                              }
                            >
                              Open school
                            </Button>
                            {!lead && (
                              <Button
                                variant="secondary"
                                onClick={() => change({ view: 'Setup', school: c })}
                              >
                                Edit setup
                              </Button>
                            )}
                          </>
                        )}
                        {c.active && c.kind === 'linked' && (
                          <Button onClick={() => change({ view: 'Reports' })}>View reports</Button>
                        )}
                        {!lead && (
                          <Button
                            variant="ghost"
                            onClick={() => {
                              if (
                                confirm(
                                  (c.active
                                    ? 'Pause access and hide reports for '
                                    : 'Restore access to ') +
                                    c.name +
                                    '?',
                                )
                              )
                                void run(async () => {
                                  await call({
                                    action: 'toggle',
                                    campus: c.id,
                                    revision: c.revision,
                                    active: !c.active,
                                  });
                                  await done('School status updated.');
                                });
                            }}
                          >
                            {c.active ? 'Pause' : 'Resume'}
                          </Button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
            {panel.view === 'Setup' && <Wizard {...actions} school={panel.school} />}
            {panel.view === 'Workspace' && <Classroom {...actions} school={panel.school} />}
            {panel.view === 'Access' && home.role === 'Owner' && (
              <People {...actions} home={home} refresh={refresh} />
            )}
            {panel.view === 'Reports' && <Reports home={home} />}
            {panel.view === 'Link' && <Review {...actions} />}
            {panel.view === 'Activity' && (
              <section className="gp-box">
                <h2>Recent activity</h2>
                {home.events.map((x, i) => (
                  <div className="gp-item" key={i}>
                    <span>
                      {x.event} · {x.subject}
                    </span>
                    <time>{new Date(x.at).toLocaleString()}</time>
                  </div>
                ))}
              </section>
            )}
          </>
        ) : (
          !busy && (
            <Button
              onClick={() =>
                run(async () => {
                  await refresh();
                })
              }
            >
              Retry
            </Button>
          )
        )}
      </fieldset>
      <p className="gp-row">
        <ShieldCheck size={16} /> Online only · Changes are checked against your current access.
      </p>
    </>
  );
}
