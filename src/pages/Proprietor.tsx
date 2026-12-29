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
import { CampusLinks } from '../groups/Campus';
import { DeleteSchool } from '../components/DeleteSchool';
import { GroupDevice, lockOffline, authorised } from '../groups/offline';
import { retainedAccountId } from '../supabase';
import { download } from '../store';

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
    const fallback = retainedAccountId('proprietor');
    if (!navigator.onLine && fallback && authorised(fallback))
      setAccount({ id: fallback, dedicated: true });
    const listener = supabase.auth.onAuthStateChange((event, session) => {
      if (
        !session &&
        !navigator.onLine &&
        event === 'INITIAL_SESSION' &&
        fallback &&
        authorised(fallback)
      )
        return;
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
  const [query, setQuery] = useState('');
  const [removing, setRemoving] = useState<Campus>();
  const [recent, setRecent] = useState<string>();
  const campuses =
    home?.campuses.filter((c) =>
      [
        c.name,
        ...(c.kind === 'hosted'
          ? [c.setup.district, c.setup.region, c.setup.address]
          : [c.setup.site]),
      ].some((value) => value.toLowerCase().includes(query.trim().toLowerCase())),
    ) ?? [];
  if (recent) campuses.sort((a, b) => Number(b.id === recent) - Number(a.id === recent));
  const dirty = useRef(false),
    locked = useRef(false);
  const [, render] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [device] = useState(
    () =>
      new GroupDevice(
        account.id,
        (body) => invokeBackend('proprietor', body, account.id),
        () => render((i) => i + 1),
      ),
  );
  const call = (body: unknown) => device.request(body);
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
      if (isAccessDenied(e)) void lockOffline(account.id).catch(() => {});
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
  async function done(msg: string, schoolId?: string) {
    if (schoolId) {
      setQuery('');
      setRecent(schoolId);
    }
    change({ view: 'Schools' }, true);
    await refresh();
    setNotice(msg);
  }
  useEffect(() => {
    void run(async () => {
      await refresh();
    });
    const down = () => setOnline(false);
    const up = () => {
      setOnline(true);
      if (!dirty.current && !locked.current)
        void run(async () => {
          const had = device.count;
          await refresh();
          if (had) {
            change({ view: 'Schools' }, true);
            setNotice(
              device.count ? 'Review local changes below.' : 'All pending school records synced.',
            );
          }
        });
    };
    let retry = 0;
    const timer = setInterval(() => {
      if (!device.count) {
        retry = 0;
        return;
      }
      if (
        navigator.onLine &&
        !document.hidden &&
        !locked.current &&
        !dirty.current &&
        device.current &&
        Object.keys(device.current.pending).some(
          (id) => !device.conflicts.includes(id) || device.current?.queues?.[id]?.length,
        )
      ) {
        if (retry <= 0) {
          up();
          retry = 3;
        } else retry--;
      }
    }, 15000);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    const guard = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', guard);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeunload', guard);
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  useEffect(() => {
    if (!home) return;
    let active = true;
    const check = async () => {
      if (document.hidden || locked.current) return;
      try {
        if (!navigator.onLine) return;
        const latest: Home = await device.send({ action: 'home' });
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
    if (
      device.count &&
      !confirm(
        'Pending registers will stay on this device for this account. Sign out and sync them later?',
      )
    )
      return;
    localStorage.setItem(offlineAccessDisabledKey, 'true');
    await lockOffline(account.id).catch(() => {});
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
        {home && (
          <section className="gp-box">
            <div className="gp-row gp-between">
              <strong>
                {online ? 'Connected' : 'Offline'} · {device.count} pending{' '}
                {device.count === 1 ? 'register' : 'registers'}
                {device.current?.checked ? (
                  <small> · Last refresh {new Date(device.current.checked).toLocaleString()}</small>
                ) : null}
              </strong>
              {online && (
                <div className="gp-row">
                  {device.current ? (
                    <>
                      <Button
                        disabled={dirty.current}
                        onClick={() =>
                          run(async () => {
                            await refresh();
                            change({ view: 'Schools' }, true);
                            setNotice(
                              device.count
                                ? 'Review the changes below.'
                                : 'School copies refreshed.',
                            );
                          })
                        }
                      >
                        Sync now
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={device.count > 0}
                        onClick={() => run(() => device.clear())}
                      >
                        Remove offline copy
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        if (
                          confirm(
                            'Save school registers and approved reports on this private device for offline use for seven days? Only enable this on a device you control.',
                          )
                        )
                          void run(async () => {
                            setHome(await device.sync(true));
                            setNotice(
                              'Offline access ready. Reconnect at least once every seven days.',
                            );
                          });
                      }}
                    >
                      Enable offline access
                    </Button>
                  )}
                </div>
              )}
            </div>
            {device.current && device.count > 0 && (
              <div aria-label="Register sync details">
                {Object.entries(device.current.pending).map(([id]) => {
                  const d = device.current!;
                  const entries = d.queues?.[id] ?? [];
                  const held = d.held?.[id] ?? [];
                  return (
                    <p key={id}>
                      <b>{d.schools[id]?.name}</b> ·{' '}
                      {entries.reduce((n, p) => n + p.edits.length, 0)} changes queued{' '}
                      {held.length ? '· ' + held.length + ' to review' : ''} ·{' '}
                      {Array.from(new Set(entries.map((p) => p.room))).join(', ')}
                    </p>
                  );
                })}
              </div>
            )}
            {!online && (
              <p>
                Use downloaded registers for enrolment, attendance and quick scores. Reconnect for
                provisioning, access changes, publishing and rollover.
              </p>
            )}
            {online &&
              device.conflicts.map((id) => {
                const local = device.current?.schools[id];
                const held = device.current?.held?.[id];
                const campus = home?.campuses.find((c) => c.id === id);
                if (
                  local &&
                  held?.length &&
                  campus?.kind === 'hosted' &&
                  (local.reset_revision ?? 0) === (campus.reset_revision ?? 0) &&
                  campus.setup.year === local.setup.year &&
                  campus.setup.term === local.setup.term
                )
                  return (
                    <section key={id}>
                      <h3>
                        {local.name} · Review {held.length} conflicting entries
                      </h3>
                      {held.map((item, i) => {
                        const [learner, , field] = item.edit.key.split('|');
                        const name =
                          local.records.pupils.find((p) => p.id === learner)?.name ?? learner;
                        const decide = (use: boolean) =>
                          run(async () => {
                            await device.decide(id, item, use);
                            await done('Register decision recorded.');
                          });
                        return (
                          <div key={i} className="gp-item">
                            <div>
                              <strong>
                                {name} · {field ?? 'Learner details'}
                              </strong>
                              <p>
                                Device · {JSON.stringify(item.edit.after) ?? 'Blank'}
                                <br />
                                School · {JSON.stringify(item.remote) ?? 'Blank'}
                              </p>
                            </div>
                            <Button
                              variant="secondary"
                              disabled={dirty.current}
                              onClick={() => decide(false)}
                            >
                              Keep school entry
                            </Button>
                            <Button disabled={dirty.current} onClick={() => decide(true)}>
                              Use device entry
                            </Button>
                          </div>
                        );
                      })}
                    </section>
                  );
                return (
                  local && (
                    <div className="gp-item" key={id}>
                      <p>
                        {local.name} changed on another device. Your local copy has not overwritten
                        it. Download it before discarding and reapply the changes manually.
                      </p>
                      <Button
                        variant="secondary"
                        onClick={() =>
                          download(
                            'pending-register.json',
                            JSON.stringify(local, null, 2),
                            'application/json',
                          )
                        }
                      >
                        Download local copy
                      </Button>
                      <Button
                        variant="danger"
                        onClick={() => {
                          if (
                            confirm('Discard your pending local copy and load the server version?')
                          )
                            void run(async () => {
                              await device.discard(id);
                              await done('Server register restored.');
                            });
                        }}
                      >
                        Discard local changes
                      </Button>
                    </div>
                  )
                );
              })}
          </section>
        )}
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
                  (tab === 'Access' && (home.role !== 'Owner' || !online)) ||
                  (tab === 'Activity' && (lead || !online)) ? null : (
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
                  {!lead && online && (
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
                        : 'Register a school to provision its full LMS and website. For an existing independent installation, connect an approved report.'}
                    </p>
                  </section>
                )}
                {(home.campuses.length > 1 || query) && (
                  <div className="gp-search">
                    <input
                      type="search"
                      aria-label="Find a school"
                      value={query}
                      placeholder="Find a school by name or location"
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    <span role="status">
                      {campuses.length} of {home.campuses.length} schools
                    </span>
                  </div>
                )}
                <div className="gp-grid gp-directory">
                  {campuses.map((c) => (
                    <article className="gp-box" key={c.id}>
                      <div className="gp-row gp-between">
                        <Landmark />
                        <small>
                          {c.active
                            ? c.kind === 'hosted'
                              ? c.adminReady === false
                                ? 'First administrator needed'
                                : c.adminReady
                                  ? 'Administrator active'
                                  : 'Hosted school'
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
                            <UsersRound size={15} /> {c.learners}{' '}
                            {c.learners === 1 ? 'learner' : 'learners'} · {c.setup.classes.length}{' '}
                            {c.setup.classes.length === 1 ? 'class' : 'classes'}
                          </p>
                          {c.active && online && (
                            <CampusLinks {...actions} school={c} lead={lead} />
                          )}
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
                            {!lead && online && (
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
                        {!lead && online && !c.deleting && (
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
                        {home.role === 'Owner' && online && (
                          <Button variant="danger" onClick={() => setRemoving(c)}>
                            {c.kind === 'linked'
                              ? 'Remove link'
                              : c.deleting
                                ? 'Retry deletion'
                                : 'Delete school'}
                          </Button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
            {removing && (
              <DeleteSchool
                schools={[removing]}
                device={device}
                close={() => setRemoving(undefined)}
                onDeleted={(message) => {
                  setRemoving(undefined);
                  void run(() => done(message));
                }}
              />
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
        <ShieldCheck size={16} /> School access is checked again on sync.
      </p>
    </>
  );
}
