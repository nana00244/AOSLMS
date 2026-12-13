import { Button } from '../components/ui';
import { download } from '../store';
import { serialize, type Identity } from './inputs';
import type { useReportingDraft } from './useReportingDraft';

export function SyncBar({
  cloud,
  online,
  identity,
  reset,
}: {
  cloud: ReturnType<typeof useReportingDraft>;
  online: boolean;
  identity: Identity;
  reset: () => void;
}) {
  const { draft, conflict, storageError, problem, busy, loaded } = cloud;
  const message = !online
    ? 'Offline · Sync resumes when this page reconnects.'
    : problem ||
      (busy
        ? draft.dirty
          ? 'Saving shared inputs…'
          : 'Checking Supabase…'
        : draft.dirty
          ? 'Changes waiting to sync'
          : !loaded
            ? 'Connecting to Supabase…'
            : draft.version
              ? 'Saved to Supabase · Version ' +
                draft.version +
                ' · ' +
                new Date(draft.changedAt!).toLocaleString('en-GB', { timeZone: 'Africa/Accra' }) +
                ' GMT'
              : 'Shared school draft · Changes save automatically');
  return (
    <div className="gh-stack gh-tip">
      {conflict?.inputs ? (
        <div className="gh-card gh-stack" role="alert">
          <h3>Another device saved different inputs</h3>
          <p>
            Sync paused. The form shows this device’s copy. Compare it with shared version{' '}
            {conflict.version} before choosing. Save inputs downloads your local copy.
          </p>
          <div className="gh-actions">
            <Button
              variant="secondary"
              onClick={() =>
                download(
                  'shared-inputs-v' + conflict.version + '.json',
                  serialize(identity, conflict.inputs!),
                  'application/json',
                )
              }
            >
              Download shared inputs
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                if (confirm('Replace your unsynced inputs with the shared copy?'))
                  cloud.resolve(conflict, false);
              }}
            >
              Use shared version
            </Button>
            <Button
              disabled={!online}
              onClick={() => {
                if (
                  confirm(
                    'Replace shared version ' +
                      conflict.version +
                      ' with this device’s inputs for all administrators?',
                  )
                )
                  cloud.resolve(conflict, true);
              }}
            >
              Keep this device’s version
            </Button>
          </div>
        </div>
      ) : (
        <div className="gh-row">
          <div role="status">
            <b>{message}</b>
            <br />
            {draft.dirty
              ? storageError
                ? 'Download inputs before leaving.'
                : 'Unsynced changes kept on this device.'
              : 'Inputs and inventory are shared with school administrators for ' +
                identity.year +
                '.'}
          </div>
          <Button variant="secondary" disabled={!online || busy} onClick={() => void cloud.sync()}>
            {draft.dirty ? 'Save now' : 'Refresh inputs'}
          </Button>
          <Button variant="ghost" disabled={!loaded || busy || !online} onClick={reset}>
            Reset inputs
          </Button>
        </div>
      )}
      {storageError && (
        <div role="alert">
          Device storage unavailable. Download a backup before leaving this page.
        </div>
      )}
    </div>
  );
}
