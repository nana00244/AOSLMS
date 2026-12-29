import type { State } from '../../../src/data.ts';

// Resolve only against the caller's school, class, subject and student projection.
export function visibleLearningFile(
  visible: State,
  request: {
    path?: unknown;
    resourceId?: unknown;
    assignmentId?: unknown;
    submissionId?: unknown;
  },
) {
  const { path, resourceId, assignmentId, submissionId } = request;
  if (typeof path !== 'string' || !path) return;
  if ([resourceId, assignmentId, submissionId].filter((id) => id !== undefined).length > 1) return;
  if (assignmentId !== undefined)
    return visible.assignments.find((a) => a.id === assignmentId && a.storagePath === path);
  if (resourceId !== undefined)
    return visible.resources.find((r) => r.id === resourceId && r.storagePath === path);
  // Older clients request resource and submission downloads by path alone.
  if (submissionId === undefined) {
    const resource = visible.resources.find((r) => r.storagePath === path);
    if (resource) return resource;
  }
  const submission = visible.submissions.find(
    (s) => s.storagePath === path && (submissionId === undefined || s.id === submissionId),
  );
  if (submission && visible.assignments.some((a) => a.id === submission.assignmentId))
    return submission;
}
