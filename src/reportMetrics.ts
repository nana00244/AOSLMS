import { rank, studentGrades, type CourseworkCategory, type State } from './data.ts';

export interface ReportMetrics {
  grades: ReturnType<typeof studentGrades>;
  classSize: number;
  position: number;
  subjectPositions: Record<string, number>;
}

/** One grade calculation per class member, reused across every report and rank. */
export function buildReportMetrics(state: State, classIds: readonly string[]) {
  const included = new Set(classIds);
  // Reuse the class-wide coursework denominators for each subject in this term.
  const counts = new Map<string, Map<string, Map<CourseworkCategory, number>>>();
  const classes = new Map<
    string,
    { id: string; grades: ReportMetrics['grades']; average: number }[]
  >();
  for (const student of state.students) {
    if (!included.has(student.classId)) continue;
    const classCounts = counts.get(student.classId) ?? new Map();
    counts.set(student.classId, classCounts);
    const grades = studentGrades(state, student, classCounts);
    const complete = grades.filter((grade) => grade.complete);
    const average = complete.length
      ? complete.reduce((sum, grade) => sum + grade.sba + grade.exam, 0) / complete.length
      : 0;
    const peers = classes.get(student.classId) ?? [];
    peers.push({ id: student.id, grades, average });
    classes.set(student.classId, peers);
  }
  const result = new Map<string, ReportMetrics>();
  for (const peers of classes.values()) {
    const averages = peers
      .filter((peer) => peer.grades.every((g) => g.complete))
      .map((peer) => peer.average);
    const subjectScores = new Map<string, number[]>();
    for (const peer of peers) {
      for (const grade of peer.grades) {
        const scores = subjectScores.get(grade.subject) ?? [];
        if (grade.complete) scores.push(grade.sba + grade.exam);
        subjectScores.set(grade.subject, scores);
      }
    }
    for (const peer of peers) {
      result.set(peer.id, {
        grades: peer.grades,
        classSize: peers.length,
        position: rank(peer.average, averages),
        subjectPositions: Object.fromEntries(
          peer.grades.map((grade) => [
            grade.subject,
            rank(grade.sba + grade.exam, subjectScores.get(grade.subject) ?? []),
          ]),
        ),
      });
    }
  }
  return result;
}
