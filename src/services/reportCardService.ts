import { classSubjects, gradeKey, gradeLetter, type Grade, type State } from '../data';

export interface StudentReportCard {
  id: string;
  studentId: string;
  studentName: string;
  classId: string;
  term: number;
  year: string;
  subjects: (Grade & { subject: string; total: number | null; grade: string })[];
  overall: number | null;
  overallGrade: string;
  teacherRemark: string;
  certified: boolean;
}

/** Return this student's current and recorded reports, with verification controlling export. */
export const reportCardService = {
  getReportCardsForStudent(state: State, studentId: string): StudentReportCard[] {
    const student = state.students.find((entry) => entry.id === studentId);
    if (!student) return [];
    const reportTerms = [
      `${studentId}|${state.settings.term}`,
      ...state.verified,
      ...Object.keys(state.grades),
      ...Object.keys(state.remarks),
      ...Object.keys(state.conduct),
    ]
      .filter((key) => key.startsWith(`${studentId}|`))
      .map((key) => Number(key.split('|')[1]))
      .filter((term) => Number.isInteger(term) && term >= 1 && term <= 3);
    return [...new Set(reportTerms)]
      .sort((a, b) => b - a)
      .map((term) => {
        const subjects = classSubjects(student.classId).map((subject) => {
          const grade = state.grades[gradeKey(student.id, term, subject)] || {
            sba: null,
            exam: null,
            remark: '',
          };
          const total = grade.sba == null || grade.exam == null ? null : grade.sba + grade.exam;
          return { ...grade, subject, total, grade: total === null ? '—' : gradeLetter(total) };
        });
        const overall =
          subjects.length && subjects.every((item) => item.total !== null)
            ? subjects.reduce((sum, item) => sum + (item.total ?? 0), 0) / subjects.length
            : null;
        return {
          id: `${student.id}|${term}`,
          studentId: student.id,
          studentName: student.name,
          classId: student.classId,
          term,
          year: state.settings.year,
          subjects,
          overall,
          overallGrade: overall === null ? '—' : gradeLetter(overall),
          teacherRemark: state.remarks[`${student.id}|${term}`] || '',
          certified: state.verified.includes(`${student.id}|${term}`),
        };
      });
  },
};
