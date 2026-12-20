import type { User } from './data';
import { today } from './data';
import { readPendingSaves } from './pendingSaves';
import { confirmedAdaptiveIds, learningTransaction, ownerRange } from './learningHub/offlineHub';
import { readReviews, syncReviews } from './interventions/reviewSync';
import { pendingFamily, syncFamily } from './learnerProfile/api';
import { syncRecovery, type Change } from './recovery/offline';

export async function inventory(user: User) {
  const { id, role, studentId } = user;
  const staff = role === 'Teacher' || role === 'Administrator';
  const [saves, queue, family, reviews, readings, confirmed] = await Promise.all([
    readPendingSaves(id),
    staff
      ? learningTransaction<Change[]>('readonly', (db) =>
          db.get(JSON.stringify(['recovery-queue', id, role])),
        )
      : [],
    staff ? pendingFamily(id) : [],
    staff ? readReviews({ owner: id, role }, today()) : { pending: 0 },
    studentId ? learningTransaction('readonly', (db) => db.count(ownerRange('reading', id))) : 0,
    studentId ? confirmedAdaptiveIds(id) : new Set<string>(),
  ]);
  const practice = studentId
    ? (await import('./nacca/practiceHistory'))
        .loadPracticeHistory(studentId)
        .filter(
          (r) =>
            r.category === 'auto' &&
            r.studentId === studentId &&
            r.questions.length &&
            r.questions.every((q) => q.response !== undefined) &&
            !confirmed.has(r.id),
        ).length
    : 0;
  const rows = [
    {
      label: 'Attendance',
      count: saves.filter((s) => s.changes.some((c) => c.collection === 'attendance')).length,
    },
    {
      label: 'Assessments and scores',
      count: saves.filter(
        (s) =>
          s.scoreRequest ||
          s.changes.some((c) => ['grades', 'assignments', 'submissions'].includes(c.collection)),
      ).length,
    },
    {
      label: 'Other school records',
      count: saves.filter(
        (s) =>
          !s.scoreRequest &&
          s.changes.some(
            (c) => !['attendance', 'grades', 'assignments', 'submissions'].includes(c.collection),
          ),
      ).length,
    },
    ...(staff
      ? [
          {
            label: 'Diagnostics and interventions',
            count: (queue ?? []).filter((c) => c.plan).length,
          },
          { label: 'Practice assignments', count: (queue ?? []).filter((c) => c.practice).length },
          { label: 'Family entries', count: family.length },
          { label: 'Daily reviews', count: reviews.pending },
        ]
      : []),
    ...(studentId ? [{ label: 'Reading and practice', count: readings + practice }] : []),
  ];
  return {
    rows,
    total:
      saves.length + (queue?.length ?? 0) + family.length + reviews.pending + readings + practice,
    conflicts: saves.filter((s) => s.conflict).length,
    blocked: queue?.filter((c) => c.blocked).length ?? 0,
  };
}
export async function retryAll(user: User, workspace: () => Promise<void>) {
  const tasks = [workspace()];
  if (user.role === 'Teacher' || user.role === 'Administrator')
    tasks.push(
      syncFamily(user.id),
      syncRecovery(user),
      syncReviews({ owner: user.id, role: user.role }),
    );
  if (user.studentId)
    tasks.push(import('./learningHub/api').then((m) => m.syncHubOffline(user.id, user.studentId)));
  const results = await Promise.allSettled(tasks);
  if (results.some((x) => x.status === 'rejected'))
    throw Error(
      'Some records could not sync. Check access and connection, then review pending changes.',
    );
  return inventory(user);
}
