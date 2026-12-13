import { changesBetween } from './backendAccess';
import type { State } from './data';
import { workspaceSchema } from './validation';

const MAX_UPLOAD = 64 * 1024 * 1024;
const OPERATOR = 'Keep this file and ask the school operator for assistance.';
const FORMAT = 'aos-backup-v2';

export async function checksum(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function workspaceExport(data: State, project: string) {
  const payload = JSON.stringify({ project, createdAt: new Date().toISOString(), state: data });
  return JSON.stringify({ format: FORMAT, checksum: await checksum(payload), payload });
}

export async function readWorkspaceBackup(file: Blob, project: string, current: State) {
  if (file.size > MAX_UPLOAD) throw Error('Browser upload limit is 64 MiB. ' + OPERATOR);
  const envelope = JSON.parse(await file.text());
  if (
    ![FORMAT, 'aos-backup-v1'].includes(envelope?.format) ||
    typeof envelope.payload !== 'string' ||
    (await checksum(envelope.payload)) !== envelope.checksum
  )
    throw Error('The backup checksum is invalid. No records were changed.');
  const decoded = JSON.parse(envelope.payload);
  const legacy = envelope.format === 'aos-backup-v1';
  if (!legacy && decoded?.project !== project)
    throw Error('This backup belongs to another school project.');
  const state: State = legacy ? decoded : decoded.state;
  if (!workspaceSchema.safeParse(state).success)
    throw Error('This file does not contain a valid LMS school workspace.');
  // A historical role-scoped snapshot could silently remove records omitted by the projection.
  if (
    !state.users.some((u) => u.role === 'Administrator' && current.users.some((c) => c.id === u.id))
  )
    throw Error('Choose a workspace backup exported by an administrator of this school.');
  if (
    state.settings.year !== current.settings.year ||
    state.settings.academicCycleId !== current.settings.academicCycleId
  )
    throw Error('This backup is from another academic year or cycle. ' + OPERATOR);
  const replacement = {
    ...state,
    users: current.users,
    logs: current.logs,
    teacherAssignments: current.teacherAssignments,
  };
  if (!workspaceSchema.safeParse(replacement).success)
    throw Error(
      'Some records refer to missing accounts. Review the backup with a school operator.',
    );
  const changes = changesBetween(current, replacement);
  // Browser restores use the same atomic save as ordinary edits. Never queue an
  // operation that would exceed the Edge Function body or change-count limits.
  if (changes.length > 10000 || new Blob([JSON.stringify(changes)]).size > 20 * 1024 * 1024 - 2048)
    throw Error('This restore is too large for one browser save. ' + OPERATOR);
  if (changes.some((c) => !Object.hasOwn(current, c.collection)))
    throw Error('This backup contains unsupported collections. Review it with a school operator.');
  return {
    replacement,
    previous: current,
    count: changes.length,
    removals: changes.filter((change) => change.after === undefined).length,
    legacy,
  };
}
