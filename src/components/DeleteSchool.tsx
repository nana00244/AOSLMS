import { useState } from 'react';
import type { Campus } from '../groups/model';
import type { GroupDevice } from '../groups/offline';
import { Button, Field, Modal } from './ui';

export function DeleteSchool({
  schools,
  device,
  close,
  onDeleted,
}: {
  schools: Campus[];
  device: GroupDevice;
  close: () => void;
  onDeleted: (message: string) => void;
}) {
  const [id, setId] = useState(schools.length === 1 ? schools[0].id : '');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const school = schools.find((s) => s.id === id);
  const linked = school?.kind === 'linked';
  const action = linked ? 'Remove link' : 'Delete school';
  return (
    <Modal title={action} onClose={() => !busy && close()}>
      <div className="settings-column">
        {schools.length > 1 && (
          <Field label="School to remove">
            <select
              value={id}
              disabled={busy}
              onChange={(e) => {
                setId(e.target.value);
                setConfirm('');
                setError('');
              }}
            >
              <option value="">Choose a school</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.kind === 'hosted' ? s.slug : s.setup.site})
                </option>
              ))}
            </select>
          </Field>
        )}
        {school && (
          <>
            <strong>{school.name}</strong>
            {school.kind === 'linked' ? (
              <p>
                Remove the link to {school.setup.site} and its reports from this group. The
                independent school keeps its records.
              </p>
            ) : (
              <>
                <p>
                  {school.setup.district} · {school.slug} · {school.learners} learners
                </p>
                <p>
                  This permanently deletes the school, its accounts, records, website, files and
                  recovery copies from Supabase. You cannot undo this.
                </p>
              </>
            )}
            <Field label={`Type ${school.name} to confirm`}>
              <input
                autoComplete="off"
                disabled={busy}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </Field>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="modal-actions">
          <Button variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={busy || !school || confirm !== school.name}
            onClick={async () => {
              if (!school || busy || confirm !== school.name) return;
              setBusy(true);
              setError('');
              try {
                await device.removeSchool(school.id, {
                  action: 'delete-school',
                  campus: school.id,
                  revision: school.revision,
                  kind: school.kind,
                  confirm,
                });
                onDeleted(school.name + (linked ? ' removed from the group.' : ' deleted.'));
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : 'Refresh the school list and check the deletion.',
                );
                setBusy(false);
              }
            }}
          >
            {busy ? 'Removing…' : action}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
