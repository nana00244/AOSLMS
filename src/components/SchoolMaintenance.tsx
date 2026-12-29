import { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useStore } from '../store';
import { invokeBackend } from '../backend';
import { campusId } from '../currentSchool';
import type { Home } from '../groups/model';
import { GroupDevice } from '../groups/offline';
import { Button, Card, CardTitle, Field, Modal } from './ui';
import { DeleteSchool } from './DeleteSchool';

export function SchoolMaintenance({ unsaved }: { unsaved: boolean }) {
  const { data, user, connected, pendingCount, workspaceRevision, refresh, notify } = useStore();
  const [term, setTerm] = useState(data.settings.term);
  const [review, setReview] = useState<number>();
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [group, setGroup] = useState<Home>();
  const { name, year } = data.settings;
  if (user?.role !== 'Administrator') return null;
  const blocked = !connected || !!pendingCount || unsaved || workspaceRevision === undefined;
  const phrase = `RESET TERM ${term}`;
  const changed = review !== workspaceRevision;
  const send = (body: unknown) => invokeBackend('proprietor', body, user.id);
  return (
    <Card>
      <CardTitle
        title="School records"
        description="Download a backup before making permanent changes."
      />
      {blocked && <p>Save settings, connect and finish syncing to continue.</p>}
      {year.trim() && (
        <>
          <Field label={`Term to reset in ${year}`}>
            <select
              value={term}
              onChange={(e) => setTerm(Number(e.target.value))}
              disabled={busy || review !== undefined}
            >
              {[1, 2, 3].map((t) => (
                <option key={t} value={t}>
                  Term {t}
                </option>
              ))}
            </select>
          </Field>
          <Button
            variant="secondary"
            disabled={busy || blocked}
            onClick={() => {
              setError('');
              setConfirm('');
              setReview(workspaceRevision);
            }}
          >
            <RotateCcw size={16} />
            Reset term
          </Button>
        </>
      )}
      {!campusId && (
        <>
          <h3>Added schools</h3>
          <p>
            Group owners can delete a hosted school or remove a report link. The primary school
            stays in place.
          </p>
          <Button
            variant="danger"
            disabled={busy || blocked}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                const home = await send({ action: 'home' });
                if (home.setup || !home.campuses?.length) setError('No added schools to remove.');
                else if (home.role !== 'Owner')
                  setError('Only the group owner can remove a school.');
                else setGroup(home);
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not load schools.');
              } finally {
                setBusy(false);
              }
            }}
          >
            <Trash2 size={16} />
            Delete school
          </Button>
        </>
      )}
      {error && review === undefined && <p role="alert">{error}</p>}
      {group && (
        <DeleteSchool
          schools={group.campuses}
          device={new GroupDevice(user.id, send, () => {})}
          close={() => setGroup(undefined)}
          onDeleted={(message) => {
            setGroup(undefined);
            notify(message);
          }}
        />
      )}
      {review !== undefined && (
        <Modal title={`Reset Term ${term}?`} onClose={() => !busy && setReview(undefined)}>
          <div className="settings-column">
            <strong>
              {name} · {year} · Term {term}
            </strong>
            <p>
              This permanently clears this term’s attendance, coursework, submissions, grades,
              reports, teaching plans, support decisions, resources, bills and payments.
            </p>
            <p>
              Other terms, archived years, learners, accounts and shared settings stay in place.
              Sync all staff devices first. You cannot undo this.
            </p>
            <Field label={`Type ${phrase} to confirm`}>
              <input
                value={confirm}
                disabled={busy}
                autoComplete="off"
                onChange={(e) => setConfirm(e.target.value)}
              />
            </Field>
            {changed && <p role="alert">Records changed. Close this window and review again.</p>}
            {error && <p role="alert">{error}</p>}
            <div className="modal-actions">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setReview(undefined);
                  setError('');
                }}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={busy || blocked || changed || confirm !== phrase}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  try {
                    const result = await invokeBackend(
                      'workspace',
                      { action: 'reset-term', year, term, revision: review, confirm },
                      user.id,
                    );
                    if (!Number.isSafeInteger(result?.revision) || result.revision <= review)
                      throw Error('Reset not confirmed. Refresh before continuing.');
                    setReview(undefined);
                    notify(`Term ${term} reset for ${year}.`);
                  } catch (e) {
                    setError(
                      e instanceof Error ? e.message : 'Check the term before trying again.',
                    );
                  } finally {
                    await refresh().catch(() =>
                      notify('Reload to check the latest records before continuing.'),
                    );
                    setBusy(false);
                  }
                }}
              >
                {busy ? 'Resetting…' : `Reset Term ${term}`}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </Card>
  );
}
