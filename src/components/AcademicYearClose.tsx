import { useState } from 'react';
import { validNextYear } from '../academicYear';
import { invokeBackend } from '../backend';
import { useStore } from '../store';
import { Button, Card, CardTitle, Field, Modal } from './ui';

export function AcademicYearClose({ unsaved }: { unsaved: boolean }) {
  const { data, user, connected, pendingCount, workspaceRevision, refresh, notify } = useStore();
  const [review, setReview] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const year = data.settings.year;
  if (!year.trim() || user?.role !== 'Administrator') return null;
  const blocked = !connected || !!pendingCount || unsaved || workspaceRevision === undefined;
  return (
    <Card>
      <CardTitle
        title="Close academic year"
        description="Keep all three terms for reprinting before opening a new Term 1."
      />
      {blocked && <p>Save your settings, connect and finish syncing before closing this year.</p>}
      <Button
        variant="secondary"
        disabled={blocked}
        onClick={() => {
          setError('');
          setReview(workspaceRevision);
        }}
      >
        Review year-end archive
      </Button>
      {review !== undefined && (
        <Modal title={`Close ${year}`} onClose={() => !busy && setReview(undefined)}>
          <form
            className="settings-column"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || blocked || review !== workspaceRevision) return;
              const fields = new FormData(e.currentTarget);
              const nextYear = String(fields.get('nextYear')).trim();
              const vacation = String(fields.get('vacation'));
              const reopening = String(fields.get('reopening'));
              if (!validNextYear(year, nextYear) || reopening <= vacation) {
                setError('Use a later year such as 2027/2028 and a reopening date after vacation.');
                return;
              }
              if (fields.get('confirm') !== year) {
                setError('Enter the current year exactly to confirm.');
                return;
              }
              setBusy(true);
              try {
                await invokeBackend(
                  'workspace',
                  { action: 'close-year', revision: review, year, nextYear, vacation, reopening },
                  user.id,
                );
                setReview(undefined);
                notify(`Archived ${year}. Opening ${nextYear}.`);
              } catch (err) {
                setError(
                  err instanceof Error
                    ? err.message
                    : 'Cannot confirm rollover. Reload and check the active year.',
                );
              } finally {
                await refresh().catch(() =>
                  notify('Reload and check the active year before continuing.'),
                );
                setBusy(false);
              }
            }}
          >
            <p>
              {data.students.length} learners · {Object.keys(data.grades).length} grade entries ·{' '}
              {data.assignments.length} assignments
            </p>
            <p>
              Assignments, submissions, attendance, marks, verification and remarks move into a
              read-only archive. Administrators can reprint reports from Report cards. This cannot
              be undone here.
            </p>
            <p>
              Current class placements, fees and Learning Hub history stay in place. Review
              promotions and new bills separately.
            </p>
            <Field label="Next academic year">
              <input name="nextYear" required placeholder="2027/2028" />
            </Field>
            <Field label="New Term 1 vacation">
              <input type="date" name="vacation" required />
            </Field>
            <Field label="New Term 2 reopening">
              <input type="date" name="reopening" required />
            </Field>
            <label>
              <input type="checkbox" required /> All staff devices have synced and the school has a
              backup.
            </label>
            <Field label={`Type ${year} to close this year`}>
              <input name="confirm" required autoComplete="off" />
            </Field>
            {review !== workspaceRevision && (
              <p role="alert">Records changed. Close this window and review again.</p>
            )}
            {error && <p role="alert">{error}</p>}
            <Button type="submit" disabled={busy || blocked || review !== workspaceRevision}>
              {busy ? 'Archiving…' : 'Archive and start Term 1'}
            </Button>
          </form>
        </Modal>
      )}
    </Card>
  );
}
