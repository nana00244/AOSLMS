import { extension, resourceFileError, resourceFormats } from './services/resourceMedia';
import { supabase } from './supabase';
import { campusId } from './currentSchool';
import { matchesSchool } from './schoolScope';
import type { State } from './data';
import { changesBetween } from './backendAccess';
import { mergeRegisterRefresh } from './saveAcknowledgement';
import type { ScoreImportRequest } from './scoreImport';
import type { PendingSave } from './pendingSaves';

export class BackendError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}
export const isAccessDenied = (error: unknown) =>
  error instanceof BackendError &&
  !isMfaRequired(error) &&
  (error.status === 401 || error.status === 403);
export const isMfaRequired = (error: unknown) =>
  error instanceof BackendError && error.status === 403 && error.code === 'MFA_REQUIRED';

export async function invokeBackend(name: string, body: unknown, expectedOwner?: string) {
  if (!supabase) throw new Error('Supabase is not configured');
  if (typeof navigator !== 'undefined' && navigator.onLine === false)
    throw new Error('Offline: this action needs an internet connection.');
  let headers: Record<string, string> | undefined;
  if (expectedOwner) {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (!data.session || data.session.user.id !== expectedOwner)
      throw new BackendError('Sign in with the account that created these pending entries.', 401);
    headers = { Authorization: `Bearer ${data.session.access_token}` };
  }
  const { data, error } = await supabase.functions.invoke(name, {
    body: body as Record<string, unknown>,
    headers,
    signal: AbortSignal.timeout(60000),
  });
  if (error) {
    if (error.context instanceof Response) {
      const detail = await error.context.json().catch(() => null);
      if (
        error.context.status === 403 &&
        detail?.code === 'MFA_REQUIRED' &&
        typeof window !== 'undefined'
      )
        window.dispatchEvent(new Event('aos-mfa-required'));
      throw new BackendError(
        detail?.error || `Request failed (${error.context.status})`,
        error.context.status,
        detail?.code,
      );
    }
    throw error;
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
export interface Snapshot {
  state: State;
  revision: number;
}
export interface SaveAcknowledgement {
  confirmed: true;
  revision: number;
  baseRevision: number;
  changes: import('./backendAccess').Change[];
}
export type SaveResult = Snapshot | SaveAcknowledgement;
export function loadWorkspace(): Promise<Snapshot>;
export function loadWorkspace(
  knownRevision: number | undefined,
  current?: Snapshot,
): Promise<Snapshot | { unchanged: true; revision: number }>;
export async function loadWorkspace(
  knownRevision?: number,
  current?: Snapshot,
): Promise<Snapshot | { unchanged: true; revision: number }> {
  const result = await invokeBackend('workspace', {
    action: 'load',
    knownRevision,
    ...(campusId && current ? { registerDelta: true } : {}),
  });
  if (!result.registerDelta) return result;
  return mergeRegisterRefresh(current, result) ?? loadWorkspace();
}
export const commitPendingSave = (save: PendingSave): Promise<SaveResult> =>
  invokeBackend(
    'workspace',
    {
      action: 'save-pending',
      response: 'ack',
      operationId: save.id,
      academicCycleId: save.academicCycleId,
      changes: save.changes,
      event: save.event,
      scoreRequest: save.scoreRequest,
    },
    save.owner,
  );
export const commitPendingSaves = (saves: PendingSave[]): Promise<SaveResult> =>
  invokeBackend(
    'workspace',
    {
      action: 'save-batch',
      response: 'ack',
      saves: saves.map((save) => ({
        operationId: save.id,
        academicCycleId: save.academicCycleId,
        changes: save.changes,
        event: save.event,
      })),
    },
    saves[0]?.owner,
  );
export const importScoreSheet = (
  snapshot: Snapshot,
  request: ScoreImportRequest,
): Promise<Snapshot> =>
  invokeBackend('workspace', { action: 'import-scores', revision: snapshot.revision, request });
export const saveWorkspace = (snapshot: Snapshot, next: State, event?: string): Promise<Snapshot> =>
  invokeBackend('workspace', {
    action: 'save',
    revision: snapshot.revision,
    changes: changesBetween(snapshot.state, next),
    event,
  });

export async function uploadLearningFile(
  file: File,
  kind: 'submission' | 'resource' = 'submission',
): Promise<string> {
  if (!supabase) throw new Error('Supabase is not configured');
  if (kind === 'resource') {
    const error = resourceFileError(file);
    if (error) throw new Error(error);
  } else if (file.size > 5 * 1024 * 1024) throw new Error('Choose a file smaller than 5 MB');
  const { data } = await supabase.auth.getUser();
  if (!data.user || !matchesSchool(data.user.app_metadata, campusId))
    throw new Error('Sign in to this school before uploading');
  const path = `${data.user.id}/${crypto.randomUUID()}/${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const { error } = await supabase.storage.from('learning-files').upload(path, file, {
    upsert: false,
    contentType: kind === 'resource' ? resourceFormats[extension(file.name)] : file.type,
  });
  if (error) throw error;
  return path;
}
async function learningFileUrl(path: string, resourceId?: string) {
  const { url } = await invokeBackend('workspace', { action: 'file-url', path, resourceId });
  return url as string;
}
export async function previewLearningFile(resourceId: string, path: string, signal: AbortSignal) {
  const response = await fetch(await learningFileUrl(path, resourceId), {
    signal,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('File unavailable. Try reopening the resource.');
  return response.blob();
}
export async function downloadLearningFile(path: string) {
  const url = await learningFileUrl(path);
  const link = document.createElement('a');
  link.href = url;
  link.rel = 'noopener noreferrer';
  link.click();
}
