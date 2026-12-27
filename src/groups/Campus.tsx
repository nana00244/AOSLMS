import { useState } from 'react';
import { Button, Field } from '../components/ui';
import { download } from '../store';
import type { Actions } from './School';
import type { Campus, Records } from './model';
import { schoolUrl } from '../currentSchool';
export function CampusLinks({
  school,
  lead,
  run,
  done,
  call,
}: Actions & { school: Campus; lead: boolean }) {
  const [show, set] = useState(false);
  return (
    <div className="gp-links">
      <div className="gp-row">
        <a
          className="btn btn-secondary"
          href={schoolUrl(school.id)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open LMS ↗
        </a>
        <a href={schoolUrl(school.id, '/school')} target="_blank" rel="noopener noreferrer">
          School website ↗
        </a>
        {school.adminReady && (
          <a href={schoolUrl(school.id, '/school-admin')} target="_blank" rel="noopener noreferrer">
            Website editor ↗
          </a>
        )}
      </div>
      <details>
        <summary>Share school addresses</summary>
        <p>Staff and learners</p>
        <code>{schoolUrl(school.id)}</code>
        <p>Public website</p>
        <code>{schoolUrl(school.id, '/school')}</code>
      </details>
      {!lead && school.adminReady === false && (
        <>
          <Button variant="secondary" onClick={() => set(!show)}>
            {show ? 'Cancel' : 'Activate first administrator'}
          </Button>
          {show && (
            <form
              className="gp-stack"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void run(async () => {
                  if (f.get('password') !== f.get('confirm'))
                    throw Error('The passwords do not match.');
                  await call({
                    action: 'school-admin',
                    campus: school.id,
                    name: f.get('name'),
                    username: f.get('username'),
                    password: f.get('password'),
                  });
                  set(false);
                  await done(
                    'Administrator activated. Use Open LMS to sign in and set up the authenticator.',
                  );
                });
              }}
            >
              <p>
                Have the first administrator choose a private password. This account manages only{' '}
                {school.name}.
              </p>
              <Field label="Administrator name">
                <input name="name" required minLength={2} maxLength={100} />
              </Field>
              <Field
                label="School username"
                hint="3–32 letters, numbers, dots, hyphens or underscores"
              >
                <input name="username" autoComplete="off" minLength={3} maxLength={32} required />
              </Field>
              <Field label="New password">
                <input
                  name="password"
                  autoComplete="new-password"
                  type="password"
                  required
                  minLength={12}
                  maxLength={128}
                />
              </Field>
              <Field label="Repeat password">
                <input name="confirm" type="password" autoComplete="new-password" required />
              </Field>
              <Button>Create school administrator</Button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
export function SchoolYears({ id, call, run }: { id: string } & Pick<Actions, 'call' | 'run'>) {
  const [health, showHealth] = useState<{
    version: number;
    failed: boolean;
    waiting: number;
    last: string;
    checked: string;
    reason: string;
  }>();
  const [years, set] = useState<{ year: string; archived_at: string; records: Records }[]>();
  return (
    <section>
      <h3>Academic year rollover</h3>
      <p>
        Sync every device first. The school administrator can open Settings, choose Review year-end
        archive and confirm the next year and dates. The LMS keeps the roll and starts Term 1 with
        new attendance and assessments. Review class placements separately.
      </p>
      <div className="gp-row">
        <a
          className="btn btn-primary"
          href={schoolUrl(id, '/settings')}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open school settings ↗
        </a>
        <Button
          variant="secondary"
          onClick={() => run(async () => set(await call({ action: 'years', campus: id })))}
        >
          View closed years
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            run(async () => showHealth(await call({ action: 'backup-status', campus: id })))
          }
        >
          Check backup health
        </Button>
      </div>
      {health && (
        <div role="status">
          <strong>
            {health.failed || !health.last || Date.now() - Date.parse(health.last) > 36 * 3600000
              ? 'Backup needs attention'
              : health.waiting || !health.checked
                ? 'Verification pending'
                : 'Backup verified'}
          </strong>
          <p>
            Schema v{health.version} · {health.reason} ·{' '}
            {health.last ? new Date(health.last).toLocaleString() : 'No recovery point yet'}
          </p>
          <p>
            {health.waiting} files awaiting verification.{' '}
            {health.checked
              ? 'Database restore tested ' + new Date(health.checked).toLocaleString()
              : 'Awaiting a database restore rehearsal.'}
          </p>
        </div>
      )}
      {years && !years.length && <p>No closed years yet.</p>}
      {years?.map((y) => (
        <div key={y.year} className="gp-item">
          <b>{y.year}</b>
          <span>{y.records.pupils.length} learners</span>
          <Button
            variant="secondary"
            onClick={() =>
              download(
                'register-' + y.year.replace('/', '-') + '.json',
                JSON.stringify(y, null, 2),
                'application/json',
              )
            }
          >
            Download register
          </Button>
        </div>
      ))}
    </section>
  );
}
