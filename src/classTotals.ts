import {
  classSubjects,
  studentGrades,
  ordinal,
  rank,
  type CourseworkCategory,
  type State,
} from './data';

export function classTotals(state: State, classId: string) {
  const subjects = classSubjects(classId);
  const counts = new Map<string, Map<CourseworkCategory, number>>();
  const rows = state.students
    .filter((pupil) => pupil.classId === classId)
    .map((pupil) => {
      const scores = studentGrades(state, pupil, counts).map((grade) =>
        grade.complete ? grade.sba + grade.exam : null,
      );
      const marks = scores.filter((score) => score !== null);
      const total = marks.length ? marks.reduce((sum, mark) => sum + mark, 0) : null;
      return { pupil, scores, total };
    })
    .sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || a.pupil.name.localeCompare(b.pupil.name));
  const totals = rows.map((row) => row.total).filter((total) => total !== null);
  return {
    subjects,
    rows: rows.map((row) => ({
      ...row,
      position: row.total === null ? null : ordinal(rank(row.total, totals)),
    })),
  };
}
