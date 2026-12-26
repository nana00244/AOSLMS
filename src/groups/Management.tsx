import { SchoolComparison } from '../interventions/ImpactTable';
import { useState } from 'react';
import { Field, Button } from '../components/ui';
import { download } from '../store';
import {
  consolidate,
  periodLabel,
  periodKey,
  networkCsv,
  percent,
  type NetworkReport,
} from '../exchange/model';
import type { Home, Workspace } from './model';
import type { Actions } from './School';
type Report = NetworkReport['report'];
function Figures({ r }: { r: Report }) {
  return (
    <div className="gp-item">
      <div>
        <strong>{r.school}</strong>
        <p>{periodLabel(r.period)}</p>
      </div>
      <div>
        Enrolment <strong>{r.learners ?? '—'}</strong>
      </div>
      <div>
        Attendance{' '}
        <strong>
          {percent(r.attendance ? (100 * r.attendance.attended) / r.attendance.recorded : null)}
        </strong>
      </div>
      <div>
        Mean score{' '}
        <strong>
          {percent(r.performance ? r.performance.points / r.performance.results : null)}
        </strong>
      </div>
    </div>
  );
}
export function Reports({ home }: { home: Home }) {
  const periods = new Map(
    home.reports.map(({ report: r }) => [periodKey(r.period), periodLabel(r.period)]),
  );
  const [key, setKey] = useState(periods.keys().next().value ?? '');
  const data = consolidate(
    home.reports,
    home.campuses.map((c) => ({
      project: c.project,
      school_name: c.name,
      active: c.active,
      site: c.kind === 'linked' ? c.setup.site : '',
    })),
    key,
  );
  return (
    <section className="gp-box">
      <h2>Reviewed school reports</h2>
      {home.role !== 'Campus lead' && <SchoolComparison home={home} />}
      {!periods.size ? (
        <p>Open a hosted school and choose Report, or connect a school network report.</p>
      ) : (
        <>
          <div className="gp-row gp-between">
            <Field label="Reporting period">
              <select value={key} onChange={(e) => setKey(e.target.value)}>
                {[...periods].map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Button onClick={() => download('School-group.csv', networkCsv(data), 'text/csv')}>
              Download CSV
            </Button>
          </div>
          <div className="gp-notice">
            Reporting schools <b>{data.rows.length}</b> · Learners reported{' '}
            <b>{data.learners ?? '—'}</b> · Attendance <b>{percent(data.attendance)}</b> · Mean
            score <b>{percent(data.mean)}</b>
          </div>
          <p>
            Latest approved report for each active school in this exact period. A dash indicates
            missing or withheld data. Combined rates need three reporting schools per metric.
          </p>
          {data.rows.map(({ report, issuedAt }) => (
            <div key={report.project}>
              <Figures r={report} />
              <small>Issued {new Date(issuedAt).toLocaleString()}</small>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
export function Review({ school, run, call, done }: Actions & { school?: Workspace }) {
  const [key, setKey] = useState(''),
    [preview, show] = useState<{ report: Report; approval: string }>();
  const today = new Date().toISOString().slice(0, 10);
  const [from, start] = useState(today.slice(0, 8) + '01'),
    [asOf, end] = useState(today);
  const command = school
    ? {
        action: 'publish',
        campus: school.id,
        revision: school.revision,
        period: { from, asOf, term: school.setup.term, year: school.setup.year },
      }
    : { action: 'link', key: key.trim() };
  return (
    <form
      className="gp-box gp-stack"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          if (!preview) {
            show(await call(command));
            return;
          }
          const result = await call({ ...command, approval: preview.approval });
          await done(
            result.duplicate
              ? 'Report already connected.'
              : 'Report saved. Open Reports to compare schools.',
          );
        });
      }}
    >
      <h2>{school ? 'Review a group report' : 'Connect an existing school'}</h2>
      {school ? (
        <>
          <p>
            Attendance uses the dates below. Scores cover the entire term. Enrolment uses the
            current roll. Each measure needs at least ten distinct learners.
          </p>
          <div className="gp-row">
            <Field label="From">
              <input
                type="date"
                required
                value={from}
                max={asOf}
                onChange={(e) => {
                  start(e.target.value);
                  show(undefined);
                }}
              />
            </Field>
            <Field label="Through">
              <input
                type="date"
                required
                value={asOf}
                min={from}
                max={today}
                onChange={(e) => {
                  end(e.target.value);
                  show(undefined);
                }}
              />
            </Field>
          </div>
        </>
      ) : (
        <>
          <p>
            Ask the school administrator to open Schools &amp; integrations → Share a report and
            issue a School network key. This saves a reviewed snapshot. Repeat for each update. The
            key is never saved here.
          </p>
          <Field label="School network key">
            <input
              value={key}
              required
              type="password"
              autoComplete="off"
              onChange={(e) => {
                setKey(e.target.value);
                show(undefined);
              }}
            />
          </Field>
        </>
      )}
      {preview && (
        <>
          <Figures r={preview.report} />
          {!school && (
            <p>
              Source · {preview.report.site} · {preview.report.project}
            </p>
          )}
          <label>
            <input type="checkbox" required /> I have checked the school, period and figures for
            sharing with this group.
          </label>
        </>
      )}
      <Button>{preview ? 'Approve and save report' : 'Preview report'}</Button>
    </form>
  );
}
export function People({
  home,
  run,
  call,
  refresh,
}: Actions & { home: Home; refresh: () => Promise<Home> }) {
  const [choice, select] = useState(''),
    [invite, show] = useState<{ code: string; expires: string }>();
  return (
    <section className="gp-box">
      <h2>Invite someone</h2>
      <form
        className="gp-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            label = String(new FormData(form).get('label')).trim();
          void run(async () => {
            show(undefined);
            const data = await call({
              action: 'invite',
              label,
              ...(choice === 'new' ? { independent: true } : choice ? { campus: choice } : {}),
            });
            show(data);
            form.reset();
            select('');
            await refresh();
          });
        }}
      >
        <Field label="Access level">
          <select value={choice} onChange={(e) => select(e.target.value)}>
            <option value="">Proprietor · all schools</option>
            {home.campuses.map((c) =>
              c.active && c.kind === 'hosted' ? (
                <option key={c.id} value={c.id}>
                  Campus lead · {c.name}
                </option>
              ) : null,
            )}
            {home.canSponsor && <option value="new">Owner · separate new group</option>}
          </select>
        </Field>
        <p>
          {choice === 'new'
            ? 'Creates an independent group. You will have no access to its schools and cannot revoke ownership after activation.'
            : choice
              ? 'This person can edit learner records and share reports only for this school.'
              : 'Allows access to learner records in all hosted schools, including future schools, and management of schools and reports. Only you can grant or revoke access.'}
        </p>
        <Field label={choice === 'new' ? 'New group name' : 'Recipient name'}>
          <input required minLength={2} maxLength={100} name="label" />
        </Field>
        <Button>Create invitation</Button>
      </form>
      {invite && (
        <div className="gp-notice">
          <strong>One-time invitation</strong>
          <p>
            Send the code privately with {location.origin + location.pathname}#/proprietor. Choose
            “I have an invitation”. The code is shown once and expires{' '}
            {new Date(invite.expires).toLocaleString()}.
          </p>
          <code>{invite.code}</code>{' '}
          <Button variant="secondary" onClick={() => show(undefined)}>
            Hide code
          </Button>
        </div>
      )}
      <h2>Access history</h2>
      {home.access.map((a) => (
        <div className="gp-item" key={a.id}>
          <div>
            <strong>{a.label}</strong>
            <p>
              {a.new_group
                ? 'Independent owner'
                : a.campus_id
                  ? 'Campus lead · ' + home.campuses.find((c) => c.id === a.campus_id)?.name
                  : 'Group proprietor'}
            </p>
          </div>
          {a.new_group && a.claimed_at ? (
            'Transferred'
          ) : a.revoked_at ? (
            'Revoked'
          ) : !a.claimed_at && Date.parse(a.expires_at) < Date.now() ? (
            'Expired'
          ) : (
            <>
              <span>{a.claimed_at ? 'Active' : 'Pending'}</span>
              <Button
                variant="secondary"
                onClick={() => {
                  if (confirm('Revoke access for ' + a.label + '?'))
                    void run(async () => {
                      await call({ action: 'revoke', id: a.id });
                      show(undefined);
                      await refresh();
                    });
                }}
              >
                Revoke
              </Button>
            </>
          )}
        </div>
      ))}
    </section>
  );
}
