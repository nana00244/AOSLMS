import { useState, useEffect } from 'react';
import { useStore } from '../store';
import { invokeBackend } from '../backend';
import { Button } from '../components/ui';
import { localRecovery } from '../recovery/offline';
import { pendingFamily } from '../learnerProfile/api';
import { skillLabels } from '../recovery/outcomes';
import type { Snapshot } from './model';
import { schoolImpact, type TermImpact } from './impact';
import { ImpactTable, ratio } from './ImpactTable';
type Props = {
  snapshot: Snapshot;
  refresh: () => void;
  connected: boolean;
  busy: boolean;
  pending: number;
};
export function ImpactCentre(props: Props) {
  const [open, toggle] = useState(false);
  return (
    <details className="impact" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Learning improvement and intervention effectiveness</summary>
      {open && <Summary {...props} />}
    </details>
  );
}
function Summary({ snapshot: s, refresh, connected, busy, pending }: Props) {
  const { user, data } = useStore();
  const [room, setRoom] = useState(''),
    [subject, setSubject] = useState('');
  const [rows, set] = useState<TermImpact[]>([]);
  const [message, say] = useState(''),
    [saving, save] = useState(false),
    [shared, share] = useState(false);
  const [local, count] = useState<number>();
  const { year, term } = data.settings;
  const rooms = [...new Set(s.pupils.map((p) => p.classId))].sort();
  const subjects = [...new Set([...skillLabels.values()].map((v) => v.subject))].sort();
  const m = schoolImpact(s, room, subject);
  useEffect(() => {
    let active = true;
    Promise.all([localRecovery(user!), pendingFamily(user!.id)])
      .then(([r, f]) => {
        if (active) count(r.queue.length + Math.max(pending, f.length));
      })
      .catch(() => {
        if (active) count(undefined);
      });
    if (connected)
      invokeBackend('learning-hub', { action: 'impact-history' }, user!.id)
        .then((list) => {
          if (active) {
            set(list);
            say('');
          }
        })
        .catch(() => {
          if (active) say('Unable to load approved snapshots. Refresh to retry.');
        });
    return () => {
      active = false;
    };
  }, [s, connected, user, pending]);
  async function publish() {
    if (
      !confirm(
        'Approve these school totals for ' +
          year +
          ' term ' +
          term +
          '? This replaces the previous snapshot for this term. ' +
          (shared
            ? 'Group owners and proprietors can see the totals.'
            : 'Keep this snapshot private to this school.'),
      )
    )
      return;
    save(true);
    try {
      set(
        await invokeBackend(
          'learning-hub',
          { action: 'save-impact', year, term: Number(term), expected: m, shared },
          user!.id,
        ),
      );
      say('Snapshot approved.');
      share(false);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Refresh and retry.');
    } finally {
      save(false);
    }
  }
  return (
    <>
      <p>
        Current roster and cumulative records as of {s.asOf.slice(0, 10)}. Pending recovery and
        family submissions for this account on this device · {local ?? 'unknown'}. Other offline
        devices cannot report until they reconnect. {connected ? '' : 'Offline copy.'}
      </p>
      <div className="bc-row">
        <label>
          Class scope{' '}
          <select value={room} onChange={(e) => setRoom(e.target.value)}>
            <option value="">Whole school</option>
            {rooms.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label>
          Subject scope{' '}
          <select value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">All subjects</option>
            {subjects.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <Button variant="secondary" disabled={busy || !connected} onClick={refresh}>
          Refresh evidence
        </Button>
      </div>
      <div className="impact-grid">
        {[
          [
            'Learners needing immediate reteaching',
            m.immediate + ' of ' + m.learners,
            m.affected +
              ' learners with ' +
              m.gaps +
              ' gaps below 80% · ' +
              m.awaiting +
              ' awaiting support',
          ],
          [
            'Learners without skill evidence',
            m.missing,
            m.recent +
              ' checked within 42 days · ' +
              m.stale +
              ' last checked over 42 days ago · ' +
              m.insufficient +
              ' with no repeat skill check',
          ],
          [
            'Interventions delivered / planned',
            ratio(m.delivered, m.planned),
            m.excluded + ' excluded after evidence withdrawal',
          ],
          [
            'Reassessments completed / due',
            ratio(m.checked, m.due),
            m.overdue + ' overdue · ' + m.onTime + ' completed on schedule',
          ],
          [
            'Improved / reassessed',
            ratio(m.improved, m.checked),
            m.failed + ' flat or lower · ' + m.recovered + ' reached 80%',
          ],
          [
            'Retention checks / due',
            ratio(m.retentionChecked, m.retentionDue),
            ratio(m.retained, m.retentionChecked) + ' at 80% or more on both checks',
          ],
          [
            'Family activities with replies',
            ratio(m.replied, m.home),
            'Each activity counts once across channels',
          ],
          [
            'Taught class skills with evidence',
            ratio(m.assessed, m.taught),
            'At least one learner assessed in the class',
          ],
        ].map(([label, value, detail]) => (
          <div key={label}>
            <b>{label}</b>
            <strong>{value}</strong>
            <small>{detail}</small>
          </div>
        ))}
      </div>
      <p>
        Reteaching uses the latest score below 50%. Improvement means a higher score than baseline.
        Missing checks can skew results. Changes in scores alone cannot show what caused the change.
        A dash means there is no denominator.
      </p>
      {!room && (
        <ImpactTable
          label="Class breakdown"
          rows={rooms.map((name) => ({ name, m: schoolImpact(s, name, subject) }))}
        />
      )}
      {!subject && (
        <ImpactTable
          label="Subject breakdown"
          rows={subjects
            .map((name) => ({ name, m: schoolImpact(s, room, name) }))
            .filter((r) => r.m.missing < r.m.learners || r.m.taught || r.m.home || r.m.planned)}
        />
      )}
      <h3>
        Term review · {year} · Term {term}
      </h3>
      {room || subject ? (
        <p>Clear both filters to approve school totals.</p>
      ) : (
        <div className="bc-row">
          <label>
            <input
              type="checkbox"
              disabled={m.learners < 10}
              checked={shared}
              onChange={(e) => share(e.target.checked)}
            />{' '}
            Share summary with group owners and proprietors (minimum 10 learners)
          </label>
          <Button disabled={!connected || saving || busy || !!local} onClick={publish}>
            Approve school snapshot
          </Button>
        </div>
      )}
      <p role="status">{message}</p>
      {rows.length ? (
        <ImpactTable
          label="Approved school snapshots · roster and evidence at approval"
          rows={rows.map((r) => ({
            name:
              r.year +
              ' T' +
              r.term +
              ' · ' +
              r.published_at.slice(0, 10) +
              (r.shared ? ' · shared' : ''),
            m: r.metrics,
          }))}
        />
      ) : (
        <p>Approve a snapshot each term to track progress over time.</p>
      )}
    </>
  );
}
