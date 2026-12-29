import { workspaceRecordDelta } from '../../../src/workspaceDelta.ts';
import { readReportSignatures, storeReportSignatures } from './signatures.ts';
import {
  protectAcademicYear,
  requireCurrentCycle,
  validNextYear,
} from '../../../src/academicYear.ts';
import { normalizePhotoChanges, storeStudentPhotos } from '../../../src/studentPhotos.ts';
import { signStudentPhotos } from './photos.ts';
import { scopedSave } from './scopedSave.ts';
import { createSnapshotCache } from '../../../src/workspaceSnapshotCache.ts';
import { authenticate, json, serveApi, readJson, errorResponse } from '../_shared/http.ts';
import { applyChanges, projectWorkspace } from '../../../src/backendAccess.ts';
import { workspaceSchema } from '../../../src/validation.ts';
import { emptyState } from '../../../src/emptyState.ts';
import { applyScoreImport } from '../../../src/scoreImport.ts';
import { parsePendingRecovery, previewPendingRecovery } from '../../../src/pendingRecovery.ts';
import { isFastSave } from '../../../src/saveBatch.ts';
import { rebaseChanges, recordValue, overlayChanges } from '../../../src/saveRecovery.ts';

export const toUser = (p: any) => ({
  id: p.id,
  name: p.full_name,
  email: p.email,
  ...(p.username ? { username: p.username } : {}),
  role: p.role,
  active: p.active,
  classes: p.classes,
  classAllowedSubjects: p.class_allowed_subjects,
  ...(p.student_id ? { studentId: p.student_id } : {}),
});

const primaryCache = createSnapshotCache();

serveApi(async (request) => {
  if (request.method === 'OPTIONS') return json({});
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const { client, profile } = await authenticate(request, 'workspace');
    // Hosted requests never share a snapshot across calls or schools.
    const snapshotCache = client.campusId ? createSnapshotCache(false) : primaryCache;
    const input = await readJson(request, 20 * 1024 * 1024);
    if (['archive-years', 'archive-read', 'close-year', 'reset-term'].includes(input.action)) {
      if (!profile.active || profile.role !== 'Administrator')
        return json({ error: 'Administrator access required.' }, 403);
      if (input.action === 'reset-term') {
        if (
          !Number.isSafeInteger(input.revision) ||
          input.revision < 0 ||
          typeof input.year !== 'string' ||
          !input.year.trim() ||
          ![1, 2, 3].includes(input.term) ||
          input.confirm !== `RESET TERM ${input.term}`
        )
          return json({ error: 'Check the term and confirmation.' }, 400);
        const { data, error } = await (client.baseClient ?? client).rpc('reset_school_term', {
          actor: profile.id,
          cid: client.campusId ?? null,
          expected_revision: input.revision,
          school_year_label: input.year,
          selected_term: input.term,
        });
        if (error) throw error;
        return json({ revision: data });
      }
      if (input.action === 'close-year') {
        if (
          !Number.isSafeInteger(input.revision) ||
          typeof input.year !== 'string' ||
          typeof input.nextYear !== 'string' ||
          !validNextYear(input.year, input.nextYear) ||
          ![input.vacation, input.reopening].every(
            (date) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date),
          ) ||
          input.reopening <= input.vacation
        )
          return json({ error: 'Check the next year and dates.' }, 400);
        const { data, error } = await client.rpc('close_academic_year', {
          expected_revision: input.revision,
          actor: profile.id,
          current_year_label: input.year,
          next_year_label: input.nextYear,
          vacation_date: input.vacation,
          reopening_date: input.reopening,
        });
        if (error) throw error;
        return json({ revision: data });
      }
      const archives = client.from('academic_year_archives');
      if (input.action === 'archive-years') {
        const { data, error } = await archives
          .select('year')
          .order('archived_at', { ascending: false });
        if (error) throw error;
        return json({ years: data.map((item: { year: string }) => item.year) });
      }
      if (typeof input.year !== 'string') return json({ error: 'Choose a year.' }, 400);
      const { data, error } = await archives.select('document').eq('year', input.year).single();
      if (error) throw error;
      return json({ state: readReportSignatures({ ...emptyState(), ...data.document }) });
    }
    const saves = input.action === 'save-batch' ? input.saves : [input];
    if (!Array.isArray(saves)) return json({ error: 'Invalid save batch' }, 400);
    const reportFieldsChanged = saves.some((save: any) =>
      save.changes?.some((change: any) =>
        ['attendance', 'conduct', 'students'].includes(change.collection),
      ),
    );
    if (input.action === 'photo-urls')
      return json(await signStudentPhotos(client, profile, input.photos));
    if (
      input.response === 'ack' &&
      (!reportFieldsChanged ||
        (profile.role === 'Teacher' &&
          saves.every(
            (save: any) =>
              save.changes?.length <= 2000 &&
              save.changes.every((change: any) => change.collection === 'attendance'),
          ))) &&
      (input.action === 'save-batch' || (input.action === 'save-pending' && isFastSave(input)))
    ) {
      const result = await scopedSave(client, profile, input);
      if (!('reload' in result)) return json(result);
      // The save succeeded but another revision arrived before we read its totals.
      // Load one consistent view without submitting the teacher's edits a second time.
      input.action = 'load';
      delete input.knownRevision;
    }
    if (
      ![
        'load',
        'preview-recovery',
        'save-batch',
        'save-pending',
        'save',
        'import-scores',
        'file-url',
      ].includes(input.action)
    )
      return json({ error: 'Unknown action' }, 400);
    const requestWasSave = ['save-batch', 'save-pending', 'save', 'import-scores'].includes(
      input.action,
    );
    const readSnapshot = (knownRevision: number | null = null) =>
      snapshotCache.read(
        client,
        knownRevision,
        knownRevision !== null && input.registerDelta === true && profile.role === 'Administrator',
      );
    const stored = await readSnapshot(
      input.action === 'load' &&
        Number.isSafeInteger(input.knownRevision) &&
        input.knownRevision >= 0
        ? input.knownRevision
        : null,
    );
    if (stored.unchanged) return json({ unchanged: true, revision: stored.revision });
    if (stored.registerDelta) return json(stored);
    // Snapshot caching must never preserve an actor's revoked role/class privileges.
    const profiles = stored.profiles.map((p: any) => (p.id === profile.id ? profile : p));
    const snapshotProfile = profiles.find((p: any) => p.id === profile.id);
    if (!snapshotProfile?.active) return json({ error: 'Account is inactive' }, 403);
    const user = toUser(profile);
    const initialDocument = { ...emptyState(), ...stored.document, users: profiles.map(toUser) };
    let state = readReportSignatures(initialDocument);
    if (input.action === 'preview-recovery') {
      const saves = parsePendingRecovery(JSON.stringify(input.saves), profile.id);
      for (const save of saves)
        save.changes = await normalizePhotoChanges(state.students, save.changes);
      const receipts = await client
        .from('workspace_save_receipts')
        .select('operation_id,revision')
        .eq('actor', profile.id)
        .in(
          'operation_id',
          saves.map((save) => save.id),
        );
      if (receipts.error) throw receipts.error;
      if (receipts.data.some((r: any) => Number(r.revision) > stored.revision))
        throw new Error('Records changed while checking the file. Preview it again.');
      return json({
        rows: previewPendingRecovery(
          state,
          user,
          saves,
          new Set(receipts.data.map((r: any) => r.operation_id)),
        ),
        revision: stored.revision,
      });
    }
    const initialState = state;
    let savedSnapshot: any;
    const commitDelta = async (event: string, operationId: string | null = null) => {
      protectAcademicYear(initialState.settings, state.settings);
      state = {
        ...state,
        students: await storeStudentPhotos(client, state.students, initialState.students),
      };
      const document = storeReportSignatures(state);
      const delta = workspaceRecordDelta(initialDocument, document);
      const committed = await client.rpc('commit_workspace_delta', {
        expected_revision: stored.revision,
        delta,
        actor: profile.id,
        event,
        operation_id: operationId,
      });
      if (committed.error) throw committed.error;
      if (!committed.data.alreadyApplied && !delta.profiles && !delta.studentIds)
        savedSnapshot = { ...stored, document, revision: committed.data.revision };
    };
    if (input.action === 'save-batch' || (input.action === 'save-pending' && isFastSave(input))) {
      const saves = input.action === 'save-batch' ? input.saves : [input];
      if (
        !Array.isArray(saves) ||
        saves.length < 1 ||
        saves.length > 10 ||
        saves.some(
          (save: any) =>
            !save ||
            !isFastSave(save) ||
            save.changes.length > 10000 ||
            typeof save.operationId !== 'string' ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
              save.operationId,
            ),
        ) ||
        new Set(saves.map((save: any) => save.operationId)).size !== saves.length
      )
        throw new Error('Invalid save batch');
      const receipts = await client
        .from('workspace_save_receipts')
        .select('operation_id,revision')
        .eq('actor', profile.id)
        .in(
          'operation_id',
          saves.map((save: any) => save.operationId),
        );
      if (receipts.error) throw receipts.error;
      if (receipts.data.some((r: any) => Number(r.revision) > stored.revision))
        throw new Error('Conflict: records changed. Reload and try again.');
      const completed = new Set(receipts.data.map((r: any) => r.operation_id));
      const remaining = saves.filter((save: any) => !completed.has(save.operationId));
      const initial = state;
      for (const save of remaining) {
        requireCurrentCycle(initial.settings, save);
        state = workspaceSchema.parse(
          applyChanges(state, user, rebaseChanges(state, save.changes)),
        ) as typeof state;
      }
      if (remaining.length) {
        // Only explicitly edited keys are written; schema normalization must not
        // rewrite unrelated records as a side effect of a small edit.
        const touched = new Map<string, any>();
        for (const save of remaining)
          for (const change of save.changes)
            touched.set(JSON.stringify([change.collection, change.id]), change);
        const changes = [...touched.values()]
          .map((change) => ({
            collection: change.collection,
            id: change.id,
            before: recordValue(initial, change),
            after: recordValue(state, change),
          }))
          .filter((change) => JSON.stringify(change.before) !== JSON.stringify(change.after));
        state = overlayChanges(initial, changes);
        const committed = await client.rpc('commit_workspace_maps_once', {
          expected_revision: stored.revision,
          changes,
          actor: profile.id,
          operations: remaining.map((save: any) => ({
            id: save.operationId,
            event: typeof save.event === 'string' ? save.event : 'School records updated',
          })),
        });
        if (committed.error) throw committed.error;
        // CAS guarantees state is the snapshot we committed. A duplicate receipt race
        // needs a fresh read because another request may have committed different work.
        if (!committed.data.alreadyApplied)
          savedSnapshot = {
            ...stored,
            document: storeReportSignatures(state),
            revision: committed.data.revision,
          };
      } else {
        // All receipts are at or before the snapshot revision checked above.
        savedSnapshot = stored;
      }
      input.action = 'load';
    }
    if (input.action === 'save-pending') {
      if (typeof input.operationId !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.operationId))
        throw new Error('Invalid save identifier');
      const receipt = await client
        .from('workspace_save_receipts')
        .select('revision')
        .eq('actor', profile.id)
        .eq('operation_id', input.operationId)
        .maybeSingle();
      if (receipt.error) throw receipt.error;
      if (!receipt.data) {
        requireCurrentCycle(state.settings, input);
        if (!Array.isArray(input.changes) || input.changes.length > 10000)
          throw new Error('Invalid change set');
        const changes = rebaseChanges(
          state,
          await normalizePhotoChanges(state.students, input.changes),
        );
        state = input.scoreRequest
          ? applyScoreImport(state, user, input.scoreRequest)
          : applyChanges(state, user, changes);
        state = workspaceSchema.parse(state) as typeof state;
        await commitDelta(
          typeof input.event === 'string' ? input.event : 'School records updated',
          input.operationId,
        );
      }
      input.action = 'load';
    }
    if (input.action === 'file-url') {
      const visible = projectWorkspace(state, user);
      // A preview must still belong to the visible resource when the file URL is issued.
      const record =
        input.resourceId !== undefined
          ? visible.resources.find((r) => r.id === input.resourceId && r.storagePath === input.path)
          : [...visible.resources, ...visible.submissions].find(
              (r) => r.storagePath === input.path,
            );
      if (!record) return json({ error: 'File is not available to your account' }, 403);
      const uploader = String(input.path).split('/')[0];
      if (!/^[a-f0-9-]{36}$/i.test(uploader)) return json({ error: 'Invalid file path' }, 400);
      const owner = await client.from('profiles').select('id').eq('id', uploader).maybeSingle();
      if (!owner.data || owner.error) return json({ error: 'School file unavailable' }, 403);
      const { data: signed, error: signedError } = await client.storage
        .from('learning-files')
        .createSignedUrl(input.path, 60, { download: record.filename || true });
      if (signedError) throw signedError;
      return json({ url: signed.signedUrl });
    }
    if (input.action === 'save' || input.action === 'import-scores') {
      if (input.revision !== stored.revision)
        return json({ error: 'Conflict: records changed. Reload and try again.' }, 409);
      state =
        input.action === 'import-scores'
          ? applyScoreImport(state, user, input.request)
          : applyChanges(
              state,
              user,
              rebaseChanges(state, await normalizePhotoChanges(state.students, input.changes)),
            );
      state = workspaceSchema.parse(state) as typeof state;
      await commitDelta(
        input.action === 'import-scores'
          ? `Assessment upload: ${input.request.classId}, ${input.request.subject}, ${input.request.sheet.category}, term ${input.request.sheet.term}`
          : typeof input.event === 'string'
            ? input.event
            : 'School records updated',
      );
    } else if (input.action !== 'load') return json({ error: 'Unknown action' }, 400);
    // Loads reuse the snapshot already read. Only writes need a post-commit read.
    const current =
      requestWasSave && reportFieldsChanged
        ? await readSnapshot()
        : savedSnapshot || (requestWasSave ? await readSnapshot() : stored);
    snapshotCache.remember(current);
    const currentProfiles = client.campusId
      ? current.profiles
      : current.profiles.map((p: any) => (p.id === profile.id ? profile : p));
    const currentUser = currentProfiles.find((p: any) => p.id === profile.id);
    if (!currentUser?.active) return json({ error: 'Account is inactive' }, 403);
    state = readReportSignatures({
      ...emptyState(),
      ...current.document,
      users: currentProfiles.map(toUser),
      logs: [],
    });
    if (currentUser.role === 'Administrator') {
      const { data: logs, error: logError } =
        current.audit && !savedSnapshot
          ? { data: current.audit, error: null }
          : await client
              .from('audit_log')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(1000);
      if (logError) throw logError;
      state.logs = logs.map((l: any) => ({
        id: String(l.id),
        action: l.action,
        actor: state.users.find((u: any) => u.id === l.actor_id)?.name || 'System',
        date: l.created_at,
        type: 'Server',
      }));
    }
    return json({
      state: projectWorkspace(state, toUser(currentUser)),
      revision: current.revision,
    });
  } catch (error) {
    return errorResponse(error, 'Workspace request failed');
  }
});
