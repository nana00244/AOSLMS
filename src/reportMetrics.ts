import { rank, studentGrades, type State } from './data';

export interface ReportMetrics {
  grades: ReturnType<typeof studentGrades>;
  classSize: number;
  position: number;
  subjectPositions: Record<string, number>;
}

/** One grade calculation per class member, reused across every report and rank. */
export function buildReportMetrics(state: State, classIds: readonly string[]) {
  const included = new Set(classIds);
  const classes = new Map<
    string,
    { id: string; grades: ReportMetrics['grades']; average: number }[]
  >();
  for (const student of state.students) {
    if (!included.has(student.classId)) continue;
    const grades = studentGrades(state, student);
    const average = grades.length
      ? grades.reduce((sum, grade) => sum + grade.sba + grade.exam, 0) / grades.length
      : 0;
    const peers = classes.get(student.classId) ?? [];
    peers.push({ id: student.id, grades, average });
    classes.set(student.classId, peers);
  }
  const result = new Map<string, ReportMetrics>();
  for (const peers of classes.values()) {
    const averages = peers.map((peer) => peer.average);
    const subjectScores = new Map<string, number[]>();
    for (const peer of peers) {
      for (const grade of peer.grades) {
        const scores = subjectScores.get(grade.subject) ?? [];
        scores.push(grade.sba + grade.exam);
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
