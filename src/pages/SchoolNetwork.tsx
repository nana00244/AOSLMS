import { campusId } from '../supabase';
import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Network,
  KeyRound,
  RefreshCw,
  Download,
  ExternalLink,
  ShieldCheck,
  Plug,
} from 'lucide-react';
import { Button, Field, PageHeader } from '../components/ui';
import { useStore, download } from '../store';
import { today } from '../data';
import { invokeBackend, isAccessDenied, isMfaRequired } from '../backend';
import {
  consolidate,
  periodLabel,
  periodKey,
  networkCsv,
  percent,
  kinds,
  titles,
  type Overview,
  type Kind,
  type NetworkReport,
} from '../exchange/model';
import config from '../school-site.json';
import '../exchange/network.css';

type Preview = { digest: string; report: Record<string, unknown> };
const tabs = [
  ['School network', Network],
  ['Share a report', Plug],
  ['Access history', KeyRound],
] as const;
const dateTime = (s: string) => new Date(s).toLocaleString('en-GB', { timeZone: 'Africa/Accra' });
function saveJson(report: unknown) {
  download('AOS-report.json', JSON.stringify(report, null, 2), 'application/json');
}
function PreviewSummary({ report }: { report: Preview['report'] }) {
  if (report.scope === 'accounting') {
    const days = report.days as { date: string; receipts: number; approvedExpenses: number }[];
    const rows = days.map((d) => [
      d.date,
      (d.receipts / 100).toFixed(2),
      (d.approvedExpenses / 100).toFixed(2),
    ]);
    const sum = (field: 'receipts' | 'approvedExpenses') =>
      (days.reduce((n, d) => n + d[field], 0) / 100).toFixed(2);
    return (
      <>
        <div className="sn-stats">
          <div>
            <small>Fee receipts · GHS</small>
            <strong>{sum('receipts')}</strong>
          </div>
          <div>
            <small>Approved expenses · GHS</small>
            <strong>{sum('approvedExpenses')}</strong>
          </div>
        </div>
        <p>
          {rows.length} transaction days. The JSON uses integer pesewas. The reconciliation CSV uses
          Ghana cedis.
        </p>
        <Button
          variant="secondary"
          disabled={!rows.length}
          onClick={() =>
            download(
              'daily-reconciliation.csv',
              ['Date,Fee receipts GHS,Approved expenses GHS', ...rows.map((d) => d.join(','))].join(
                '\r\n',
              ),
              'text/csv',
            )
          }
        >
          Download reconciliation CSV
        </Button>
      </>
    );
  }
  if (report.scope === 'emis')
    return (
      <p>
        <strong>{String(report.school)}</strong> ·{' '}
        {(report.sheets as { name: string }[]).map((s) => s.name).join(' · ')}
      </p>
    );
  const r = report as NetworkReport['report'];
  return (
    <>
      <strong>{r.school}</strong>
      <p>{periodLabel(r.period)}</p>
      <div className="sn-stats">
        <div>
          <small>Enrolment</small>
          <strong>{r.learners ?? '—'}</strong>
        </div>
        <div>
          <small>Attendance</small>
          <strong>
            {percent(r.attendance ? (100 * r.attendance.attended) / r.attendance.recorded : null)}
          </strong>
        </div>
        <div>
          <small>Mean score</small>
          <strong>
            {percent(r.performance ? r.performance.points / r.performance.results : null)}
          </strong>
        </div>
      </div>
    </>
  );
}
export default function SchoolNetwork() {
  const { user, data } = useStore();
  if (!user?.active || user.role !== 'Administrator')
    return <p>School administrator access required.</p>;
  return (
    <Workspace
      key={user.id}
      owner={user.id}
      name={data.settings.name}
      year={data.settings.year}
      term={data.settings.term}
    />
  );
}
function Workspace({
  owner,
  name,
  year,
  term,
}: {
  owner: string;
  name: string;
  year: string;
  term: number;
}) {
  const [info, setInfo] = useState<Overview>();
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [period, setPeriod] = useState('');
  const [kind, setKind] = useState<Kind>('network');
  const [from, setFrom] = useState(today().slice(0, 8) + '01');
  const [asOf, setAsOf] = useState(today());
  const [selectedTerm, setTerm] = useState(term);
  const [archive, setArchive] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [inputKey, setInputKey] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [issued, setIssued] = useState<{ key: string; expires: string }>();
  const lock = useRef(false);
  const api = (body: unknown) => invokeBackend('school-exchange', body, owner);
  async function reload() {
    const result: Overview = await api({ action: 'overview' });
    if (
      result.project !== config.project ||
      !Array.isArray(result.members) ||
      !Array.isArray(result.reports) ||
      !Array.isArray(result.grants) ||
      !Array.isArray(result.archives)
    )
      throw Error('Check the school network connection and refresh.');
    setInfo(result);
  }
  function clear() {
    setError('');
    setNotice('');
    setPreview(undefined);
    setIssued(undefined);
    setInputKey('');
    setConnecting(false);
  }
  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await task();
    } catch (e) {
      if (isAccessDenied(e) || isMfaRequired(e)) {
        clear();
        setInfo(undefined);
      }
      setError(e instanceof Error ? e.message : 'Check your connection and retry.');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    void run(reload);
  }, []);
  const params =
    kind === 'emis' ? { archive } : { period: { year, term: selectedTerm, from, asOf } };
  const request = connecting
    ? { action: 'connect', key: inputKey.trim() }
    : { action: 'prepare', scope: kind, ...params };
  const members = [
    { project: config.project, site: config.site, school_name: name, active: true },
    ...(info?.members ?? []),
  ];
  const reports = info?.reports ?? [];
  const options = new Map(
    reports
      .filter((x) => members.some((m) => m.active && m.project === x.report.project))
      .sort((a, b) => b.report.period.asOf.localeCompare(a.report.period.asOf))
      .map((x) => [periodKey(x.report.period), periodLabel(x.report.period)]),
  );
  const current = options.has(period) ? period : ([...options.keys()][0] ?? '');
  const summary = consolidate(reports, members, current);
  const choose = (index: number) => {
    clear();
    setTab(index);
  };
  const endpoint = 'https://' + config.project + '.supabase.co/functions/v1/school-exchange';
  const previewButton = (
    <Button type="submit">{connecting ? 'Verify school' : 'Preview report'}</Button>
  );
  const review = preview && (
    <section className="sn-card">
      <header>
        <h2>Review before {connecting ? 'connecting' : 'sharing'}</h2>
        <Button variant="secondary" onClick={() => saveJson(preview.report)}>
          <Download size={16} /> Download JSON
        </Button>
      </header>
      <p>
        {connecting
          ? 'Confirm the school name, website and project reference independently before adding this site.'
          : 'This is the exact report the recipient can retrieve. Check every field and the reporting period.'}
      </p>
      <PreviewSummary report={preview.report} />
      <pre aria-label="Report preview">{JSON.stringify(preview.report, null, 2)}</pre>
      <form
        className="sn-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          void run(async () => {
            if (connecting) {
              const result = await api({ ...request, approval: preview.digest });
              setPeriod(periodKey((preview.report as NetworkReport['report']).period));
              clear();
              setNotice(
                result.imported
                  ? 'School report added.'
                  : 'This school report was already imported.',
              );
            } else {
              const result = await api({
                ...request,
                approval: {
                  digest: preview.digest,
                  authorised: true,
                  recipient: form.get('recipient'),
                  days: Number(form.get('days')),
                },
              });
              setPreview(undefined);
              setIssued(result);
            }
            await reload();
          });
        }}
      >
        {!connecting && (
          <>
            <Field label="Approved recipient">
              <input
                name="recipient"
                required
                minLength={2}
                maxLength={100}
                placeholder="Organisation or service"
              />
            </Field>
            <Field label="Access expires in">
              <select name="days" defaultValue="7">
                {[1, 7, 14, 30].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'day' : 'days'}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
        <label className="sn-check">
          <input type="checkbox" required /> I have checked this report and have authority to{' '}
          {connecting ? 'connect this school.' : 'share it with this recipient.'}
        </label>
        <Button type="submit">
          {connecting ? 'Confirm school & import' : 'Approve & create key'}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setPreview(undefined)}>
          Cancel
        </Button>
      </form>
    </section>
  );
  return (
    <div className="sn">
      <PageHeader
        eyebrow="Administration"
        title="Schools & integrations"
        description="Connect independent schools, compare the same reporting period and control who receives each report."
        actions={
          <>
            {!campusId && (
              <Link to="/proprietor" className="btn btn-primary">
                Register or manage schools
              </Link>
            )}
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                clear();
                void run(reload);
              }}
            >
              <RefreshCw size={16} /> Refresh
            </Button>
          </>
        }
      />
      {error && (
        <div role="alert" className="sn-alert">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="sn-note">
          {notice}
        </div>
      )}
      {busy && <p role="status">Checking school records…</p>}
      {info && (
        <fieldset disabled={busy}>
          <nav aria-label="School administration">
            {tabs.map(([label, Icon], i) => (
              <button key={label} aria-pressed={tab === i} onClick={() => choose(i)}>
                <Icon size={17} />
                {label}
              </button>
            ))}
          </nav>
          {tab === 0 && (
            <>
              <section className="sn-card">
                <header>
                  <h2>School directory</h2>
                  <Button
                    onClick={() => {
                      clear();
                      setConnecting(!connecting);
                    }}
                  >
                    {connecting ? 'Cancel connection' : 'Connect or update school'}
                  </Button>
                </header>
                <p>
                  Each school signs in separately. A connection shares approved totals only. Get a
                  network key from the other school’s administrator to add a report.
                </p>
                {connecting && (
                  <form
                    className="sn-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(async () => setPreview(await api(request)));
                    }}
                  >
                    <Field label="Other school’s network key">
                      <input
                        type="password"
                        autoComplete="off"
                        required
                        value={inputKey}
                        maxLength={100}
                        onChange={(e) => {
                          setPreview(undefined);
                          setInputKey(e.target.value);
                        }}
                      />
                    </Field>
                    {previewButton}
                  </form>
                )}
                {members.map((m) => (
                  <div key={m.project} className="sn-row">
                    <Building2 size={20} />
                    <div>
                      <strong>{m.school_name}</strong>
                      <small>
                        {m.site} ·{' '}
                        {m.project === config.project
                          ? 'This school'
                          : m.active
                            ? 'Connected'
                            : 'Paused'}
                      </small>
                    </div>
                    {m.project !== config.project && (
                      <>
                        {m.active && (
                          <a href={m.site} target="_blank" rel="noopener noreferrer">
                            Open school <ExternalLink size={14} />
                          </a>
                        )}
                        <Button
                          variant="secondary"
                          onClick={() =>
                            void run(async () => {
                              await api({
                                action: 'toggle',
                                project: m.project,
                                active: !m.active,
                              });
                              await reload();
                            })
                          }
                        >
                          {m.active ? 'Pause' : 'Resume'}
                        </Button>
                      </>
                    )}
                  </div>
                ))}
              </section>
              {connecting && review}
              <section className="sn-card">
                <header>
                  <h2>Consolidated report</h2>
                  {summary.rows.length > 0 && (
                    <Button
                      variant="secondary"
                      onClick={() => download('AOS-network.csv', networkCsv(summary), 'text/csv')}
                    >
                      <Download size={16} /> Export CSV
                    </Button>
                  )}
                </header>
                {options.size ? (
                  <>
                    <Field label="Matching period">
                      <select value={current} onChange={(e) => setPeriod(e.target.value)}>
                        {[...options].map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <div className="sn-stats">
                      {[
                        [
                          'Schools reporting',
                          summary.rows.length + ' / ' + members.filter((m) => m.active).length,
                        ],
                        ['Included enrolment', summary.learners ?? '—'],
                        ['Attendance', percent(summary.attendance)],
                        ['Mean score', percent(summary.mean)],
                      ].map(([label, n]) => (
                        <div key={label}>
                          <small>{label}</small>
                          <strong>{n}</strong>
                        </div>
                      ))}
                    </div>
                    <p>
                      Only the latest report per school for these dates counts. Attendance is
                      weighted by register marks and the mean by complete subject results. Current
                      grades can include unverified results.
                    </p>
                    <div className="sn-table">
                      <table>
                        <thead>
                          <tr>
                            {[
                              'School',
                              'Learners',
                              'Attendance',
                              'Mean score',
                              'Issued in Ghana',
                            ].map((t) => (
                              <th key={t}>{t}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {summary.rows.map(({ report: r, issuedAt }) => (
                            <tr key={r.project}>
                              <td>{r.school}</td>
                              <td>{r.learners ?? '—'}</td>
                              <td>
                                {percent(
                                  r.attendance
                                    ? (100 * r.attendance.attended) / r.attendance.recorded
                                    : null,
                                )}
                              </td>
                              <td>
                                {percent(
                                  r.performance
                                    ? r.performance.points / r.performance.results
                                    : null,
                                )}
                              </td>
                              <td>{dateTime(issuedAt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p>
                      Enrolment includes {summary.schools} schools. Attendance covers{' '}
                      {summary.registers} and scores cover {summary.assessments}. A dash means
                      missing or suppressed data.
                    </p>
                  </>
                ) : (
                  <p>
                    No reports available yet. Create a network report here or connect a school with
                    a reviewed report.
                  </p>
                )}
                <div className="sn-note">
                  <ShieldCheck size={19} /> Each measure needs at least 10 learners per school.
                  Network rates require 3 qualifying schools. Paused schools stay out of totals.
                </div>
                <Button
                  variant="secondary"
                  onClick={() => {
                    choose(1);
                    setKind('network');
                  }}
                >
                  Prepare this school’s report
                </Button>
              </section>
            </>
          )}
          {tab === 1 && (
            <>
              <section className="sn-card">
                <h2>Share a reviewed snapshot</h2>
                <p>
                  Each key reads one fixed report. It cannot change records or retrieve later
                  changes. Share keys securely with approved recipients only.
                </p>
                {issued ? (
                  <div className="sn-note">
                    <strong>Copy this access key now</strong>
                    <p>
                      It will only appear once. Expires {dateTime(issued.expires)} Ghana time.
                      Revocation stops future reads. Previously downloaded copies remain with
                      recipients.
                    </p>
                    <Field label="One-time key display">
                      <input
                        readOnly
                        autoComplete="off"
                        value={issued.key}
                        onFocus={(e) => e.target.select()}
                      />
                    </Field>
                    <Button
                      onClick={() => {
                        void navigator.clipboard.writeText(issued.key).then(
                          () => setNotice('Key copied.'),
                          () => setError('Select the key and copy it manually.'),
                        );
                      }}
                    >
                      Copy key
                    </Button>{' '}
                    <Button variant="secondary" onClick={clear}>
                      Done
                    </Button>
                  </div>
                ) : (
                  <form
                    className="sn-form"
                    onChange={() => setPreview(undefined)}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(async () => setPreview(await api(request)));
                    }}
                  >
                    <Field label="Report type">
                      <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
                        {kinds.map((k) => (
                          <option key={k} value={k}>
                            {titles[k]}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {kind === 'emis' ? (
                      <>
                        <Field label="Reviewed Ghana report">
                          <select
                            value={archive}
                            required
                            onChange={(e) => setArchive(e.target.value)}
                          >
                            <option value="">Choose an archive</option>
                            {info.archives.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.school_year} · T{a.term} · {a.as_of} · {a.pack}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <p>
                          Uses reviewed census sheets from{' '}
                          <Link to="/ghana-reporting">Ghana reporting</Link>. This does not submit a
                          government return.
                        </p>
                      </>
                    ) : (
                      <>
                        <Field label={'Term · ' + year}>
                          <select
                            value={selectedTerm}
                            onChange={(e) => setTerm(Number(e.target.value))}
                          >
                            {[1, 2, 3].map((t) => (
                              <option key={t} value={t}>
                                Term {t}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field label="From">
                          <input
                            type="date"
                            required
                            max={asOf}
                            value={from}
                            onChange={(e) => setFrom(e.target.value)}
                          />
                        </Field>
                        <Field label="Through">
                          <input
                            type="date"
                            required
                            min={from}
                            max={today()}
                            value={asOf}
                            onChange={(e) => setAsOf(e.target.value)}
                          />
                        </Field>
                        <p>
                          {kind === 'accounting'
                            ? 'Daily fee receipts and approved expenses in pesewas. Check the accounting basis before import.'
                            : kind === 'education'
                              ? 'School-wide enrolment, attendance, grade totals and evidence coverage. Cohorts under 10 are suppressed.'
                              : 'Publishing adds this school to the matching period. Use identical dates across participating schools.'}
                        </p>
                      </>
                    )}
                    {previewButton}
                  </form>
                )}
              </section>
              {review}
              <details className="sn-card">
                <summary>API instructions for recipients</summary>
                <p>
                  Use a server-side HTTPS POST with the supplied key in the Authorization header.
                  Keep the key out of URLs and browser code.
                </p>
                <pre>
                  {'POST ' +
                    endpoint +
                    '\nAuthorization: Bearer <access-key>\nContent-Type: application/json\n\n' +
                    JSON.stringify({ action: 'read', scope: kind })}
                </pre>
                <p>
                  Version 1 returns a report ID, issue time and frozen report. Keys expire after the
                  chosen period or 1,000 reads. An invalid, revoked or mismatched key returns HTTP
                  403.
                </p>
              </details>
            </>
          )}
          {tab === 2 && (
            <section className="sn-card">
              <h2>Report access</h2>
              <p>
                Review recipients, expiry and successful reads. Times use Ghana time. Revoking a key
                leaves existing copies intact.
              </p>
              {!info.grants.length && <p>No keys issued.</p>}
              {info.grants.map((g) => {
                const active =
                  !g.revoked_at && Date.parse(g.expires_at) > Date.now() && g.read_count < 1000;
                return (
                  <div key={g.id} className="sn-row">
                    <div>
                      <strong>
                        {g.recipient} · {titles[g.scope]}
                      </strong>
                      <small>
                        {g.revoked_at
                          ? 'Revoked ' + dateTime(g.revoked_at)
                          : g.read_count >= 1000
                            ? 'Read limit reached'
                            : (active ? 'Expires ' : 'Expired ') + dateTime(g.expires_at)}{' '}
                        · {g.read_count} reads
                        {g.last_read ? ' · Last read ' + dateTime(g.last_read) : ''}
                      </small>
                      <small>
                        Issued {dateTime(g.issued_at)} · {g.id}
                      </small>
                    </div>
                    <Button
                      variant="secondary"
                      onClick={() =>
                        void run(async () => saveJson(await api({ action: 'download', id: g.id })))
                      }
                    >
                      Download
                    </Button>
                    {active && (
                      <Button
                        variant="secondary"
                        onClick={() => {
                          if (
                            window.confirm('Revoke access to this report for ' + g.recipient + '?')
                          )
                            void run(async () => {
                              await api({ action: 'revoke', id: g.id });
                              await reload();
                              setNotice('Access revoked.');
                            });
                        }}
                      >
                        Revoke
                      </Button>
                    )}
                  </div>
                );
              })}
            </section>
          )}
        </fieldset>
      )}
    </div>
  );
}
