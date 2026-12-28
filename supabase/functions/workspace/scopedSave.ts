import { emptyState } from '../../../src/emptyState.ts';
import { readReportSignatures } from './signatures.ts';
import { applyChanges, projectWorkspace } from '../../../src/backendAccess.ts';
import { isFastSave } from '../../../src/saveBatch.ts';
import { recordValue, rebaseChanges, overlayChanges } from '../../../src/saveRecovery.ts';
import { workspaceSchema } from '../../../src/validation.ts';
import { requireCurrentCycle } from '../../../src/academicYear.ts';

export async function scopedSave(client: any, profile: any, input: any) {
  const saves = input.action === 'save-batch' ? input.saves : [input];
  if (
    !Array.isArray(saves) ||
    !saves.length ||
    saves.length > 10 ||
    saves.some(
      (s) =>
        !s ||
        !isFastSave(s) ||
        s.changes.length > 2000 ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s.operationId) ||
        s.changes.some((c: any) => typeof c.id !== 'string' || !c.id || c.id.length > 20000),
    ) ||
    new Set(saves.map((s) => s.operationId)).size !== saves.length
  )
    throw Error('Invalid save batch');
  const requested = saves.flatMap((s) => s.changes);
  const register =
    client.campusId &&
    profile.role === 'Teacher' &&
    requested.length > 0 &&
    requested.length <= 2000 &&
    requested.every((c: any) => c.collection === 'attendance');
  const read = register
    ? await client.rpc('campus_attendance', {
        action: 'context',
        keys: requested.map((c: any) => c.id),
        operations: saves.map((s) => s.operationId),
      })
    : await client.rpc('read_workspace_save_context', {
        changes: requested.map(({ collection, id }: any) => ({ collection, id })),
      });
  if (read.error) throw read.error;
  const stored = read.data;
  const p = stored.profiles.find((p: any) => p.id === profile.id);
  if (!p?.active) throw Error('Account is inactive');
  const user = {
    id: p.id,
    name: p.full_name,
    email: p.email,
    role: p.role,
    active: p.active,
    classes: p.classes,
    ...(p.username ? { username: p.username } : {}),
    classAllowedSubjects: p.class_allowed_subjects || {},
    ...(p.student_id ? { studentId: p.student_id } : {}),
  };
  const initial = readReportSignatures({ ...emptyState(), ...stored.document, users: [user] });
  // SQL NULL aggregates represent empty requested maps.
  for (const c of requested) (initial as any)[c.collection] ||= {};
  const receipts = register
    ? { data: stored.receipts }
    : await client
        .from('workspace_save_receipts')
        .select('operation_id,revision')
        .eq('actor', profile.id)
        .in(
          'operation_id',
          saves.map((s) => s.operationId),
        );
  if (receipts.error) throw receipts.error;
  if (receipts.data.some((r: any) => r.revision > stored.revision))
    throw Error('Conflict: records changed. Reload and try again.');
  const confirmed = new Set(receipts.data.map((r: any) => r.operation_id));
  const remaining = saves.filter((s) => !confirmed.has(s.operationId));
  let state = initial;
  for (const save of remaining) {
    requireCurrentCycle(initial.settings, save);
    state = workspaceSchema.parse(
      applyChanges(state, user, rebaseChanges(state, save.changes)),
    ) as typeof state;
  }
  const touched = [
    ...new Map(requested.map((c: any) => [JSON.stringify([c.collection, c.id]), c])).values(),
  ] as any[];
  const delta = touched
    .map((c) => ({
      collection: c.collection,
      id: c.id,
      before: recordValue(initial, c),
      after: recordValue(state, c),
    }))
    .filter((c) => JSON.stringify(c.before) !== JSON.stringify(c.after));
  state = overlayChanges(initial, delta);
  let revision = stored.revision;
  let conduct;
  if (remaining.length) {
    const operations = remaining.map((s) => ({
      id: s.operationId,
      event: typeof s.event === 'string' ? s.event : 'School records updated',
    }));
    let commit = register
      ? await client.rpc('campus_attendance', {
          action: 'save',
          revision: stored.revision,
          changes: delta,
          operations,
        })
      : null;
    if (commit?.error) throw commit.error;
    if (!commit?.data)
      commit = await client.rpc('commit_workspace_maps_once', {
        expected_revision: stored.revision,
        changes: delta,
        actor: profile.id,
        operations,
      });
    if (commit.error) throw commit.error;
    if (commit.data.alreadyApplied) throw Error('Conflict: records changed. Reload and try again.');
    revision = commit.data.revision;
    conduct = commit.data.conduct;
  }
  if (conduct) state = { ...state, conduct };
  const visible = projectWorkspace(state, user);
  const changes = touched.map((c) => ({
    collection: c.collection,
    id: c.id,
    after: recordValue(visible, c),
  }));
  if (conduct) {
    for (const [id, after] of Object.entries(visible.conduct))
      changes.push({ collection: 'conduct', id, after });
  } else if (touched.some((c) => c.collection === 'attendance')) {
    // One mark can add or remove a class day for pupils who were not edited.
    // Read the database-calculated reports, including transfer and term effects.
    const reports = await client.rpc('read_workspace_save_context', {
      changes: visible.students.flatMap((pupil) =>
        [1, 2, 3].map((term) => ({ collection: 'conduct', id: pupil.id + '|' + term })),
      ),
    });
    if (reports.error) throw reports.error;
    if (reports.data.revision !== revision) return { reload: true, revision, changes: [] };
    const confirmed = projectWorkspace(
      { ...state, conduct: reports.data.document.conduct || {} },
      user,
    );
    for (const [id, after] of Object.entries(confirmed.conduct))
      changes.push({ collection: 'conduct', id, after });
  }
  return {
    confirmed: true,
    revision,
    baseRevision: stored.revision,
    changes,
  };
}
