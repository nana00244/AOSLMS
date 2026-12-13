import type { HubAttempt, HubSnapshot } from './types';

export function attemptTotals(attempts: HubAttempt[]) {
  let count = 0,
    sum = 0;
  for (const row of attempts) {
    count += row.attemptCount ?? 1;
    sum += row.scoreSum ?? row.score;
  }
  return { count, average: count ? Math.round(sum / count) : null };
}

interface Evidence {
  attempts: HubAttempt[];
  latest?: HubAttempt;
  count: number;
  read: boolean;
}

export function newestFirst(a: HubAttempt, b: HubAttempt) {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id);
}

// Hub snapshots are replaced on each save/refresh. Index once for every view of that snapshot.
const indices = new WeakMap<HubSnapshot, ReturnType<typeof indexProgress>>();
const key = (student: string, lesson: string, assignment?: string) =>
  JSON.stringify([student, lesson, assignment]);
function indexProgress(snapshot: HubSnapshot) {
  const groups = new Map<string, Evidence>();
  const lessonIds = new Map<string, Set<string>>();
  const lessons = new Map(snapshot.lessons.map((l) => [l.id, l]));
  const include = (student: string, lesson: string) => {
    const ids = lessonIds.get(student) ?? new Set<string>();
    ids.add(lesson);
    lessonIds.set(student, ids);
  };
  for (const a of snapshot.assignments)
    for (const student of a.studentIds) include(student, a.lessonId);
  function entries(row: HubSnapshot['readings'][number]) {
    include(row.studentId, row.lessonId);
    return (row.assignmentId ? [undefined, row.assignmentId] : [undefined]).map((assignment) => {
      const id = key(row.studentId, row.lessonId, assignment);
      const group: Evidence = groups.get(id) ?? { attempts: [], count: 0, read: false };
      groups.set(id, group);
      return group;
    });
  }
  for (const a of snapshot.attempts) {
    for (const group of entries(a)) {
      group.attempts.push(a);
      group.count += a.attemptCount ?? 1;
      if (!group.latest || newestFirst(a, group.latest) < 0) group.latest = a;
    }
  }
  for (const r of snapshot.readings) for (const group of entries(r)) group.read = true;
  return { groups, lessons, lessonIds };
}

function progressIndex(snapshot: HubSnapshot) {
  let index = indices.get(snapshot);
  if (!index) {
    index = indexProgress(snapshot);
    indices.set(snapshot, index);
  }
  return index;
}

export function progressLessons(snapshot: HubSnapshot, studentId: string) {
  const { lessons, lessonIds } = progressIndex(snapshot);
  return [...(lessonIds.get(studentId) ?? [])].flatMap((id) => {
    const lesson = lessons.get(id);
    return lesson ? [lesson] : [];
  });
}

export function learningStatus(
  snapshot: HubSnapshot,
  studentId: string,
  lessonId: string,
  assignmentId?: string,
) {
  const { groups, lessons } = progressIndex(snapshot);
  const { attempts, latest, read, count }: Evidence = groups.get(
    key(studentId, lessonId, assignmentId),
  ) ?? { attempts: [], read: false, count: 0 };
  const lesson = lessons.get(lessonId);
  const hasQuestions = !!(lesson?.practiceQuestionCount ?? lesson?.questions.length);
  return {
    attempts,
    count,
    latest,
    read,
    complete: read && (!hasQuestions || !!latest),
    label: latest
      ? latest.score >= 80
        ? 'Proficient'
        : latest.score >= 50
          ? 'Developing'
          : 'Needs practice'
      : read
        ? 'Lesson read'
        : 'Not started',
  };
}
export function recommendation(score: number | undefined, read: boolean): string {
  if (score === undefined)
    return read
      ? 'Try the practice questions to check understanding.'
      : 'Read the worked examples, then try the practice questions.';
  if (score < 50)
    return 'Revisit the worked examples with a teacher. Explain each step aloud, then retry this skill.';
  if (score < 80)
    return 'Review the feedback on missed questions and practise this skill again before moving on.';
  return 'Ready for a challenge: explain your method to a classmate and explore another lesson in this strand.';
}
