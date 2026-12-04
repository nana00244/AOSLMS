import type { Assignment, FeedbackType, Submission } from './data';

/** Compare the values displayed in the grid, including pre-slot legacy marks. */
export function courseworkCellChanged(
  assignment: Assignment,
  submission: Submission | undefined,
  studentId: string,
  slotKey: string,
  firstSlot: boolean,
  next: { score: number | null; feedbackType: FeedbackType; feedbackReason: string },
) {
  const entry = assignment.slotScores?.[studentId]?.[slotKey];
  const score = entry
    ? entry.score
    : firstSlot
      ? (assignment.scores?.[studentId]?.score ?? submission?.score)
      : undefined;
  const feedback =
    entry?.feedbackReason ??
    (firstSlot ? (assignment.scores?.[studentId]?.feedback ?? submission?.feedback) : '');
  return (
    (score ?? null) !== next.score ||
    (entry?.feedbackType ?? 'none') !== next.feedbackType ||
    (feedback ?? '').trim() !== next.feedbackReason
  );
}
