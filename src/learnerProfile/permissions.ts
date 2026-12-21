import { canTeach } from '../backendAccess.ts';
import { studentGrades, type User, type State } from '../data.ts';
import { emptyState } from '../emptyState.ts';
export function profileAccess(user: User, room: string, subject?: string) {
  return user.active && (user.role === 'Administrator' || canTeach(user, room, subject));
}
// Only the server's recorded class transitions authorise historical continuity.
export type Enrolment = Pick<import('../data.ts').Student, 'classId' | 'classHistory'>;
export function handoverRoom(pupil: Enrolment | undefined, origin: string) {
  if (
    pupil &&
    (pupil.classId === origin || pupil.classHistory?.some((move) => move.from === origin))
  )
    return pupil.classId;
}
export function visibleRecord(
  user: User,
  studentId: string,
  room: string,
  entry: { studentId: string; classId: string; subject: string },
) {
  return (
    entry.studentId === studentId &&
    (user.role === 'Administrator' || entry.classId === room) &&
    profileAccess(user, room, entry.subject)
  );
}
export function archivedMarks(
  id: string,
  rows: {
    year: string;
    document: Pick<State, 'students' | 'grades' | 'submissions' | 'assignments'> & { term: number };
  }[],
) {
  return rows.flatMap(({ year, document: d }) => {
    const s = d.students.find((r) => r.id === id);
    if (!s) return [];
    const state = emptyState();
    return [3, 2, 1].flatMap((term) => {
      const source = {
        ...state,
        ...d,
        settings: { ...state.settings, term },
        assignments: d.assignments.filter((a) => a.term || term === d.term),
      };
      return studentGrades(source, s)
        .filter((g) => g.recorded)
        .map((g) => ({
          studentId: id,
          classId: s.classId,
          subject: g.subject,
          year,
          term,
          sba: g.hasSba ? g.sba : null,
          exam: g.hasExam ? g.exam : null,
        }));
    });
  });
}
