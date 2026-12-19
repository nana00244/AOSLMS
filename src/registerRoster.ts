import { today, type State, type Student, type Settings } from './data.ts';

type Membership = Pick<Student, 'classId' | 'classHistory'>;
export type RegisterStudent = Pick<Student, 'id' | 'name' | 'status' | 'classId' | 'classHistory'>;

export function registerRoster(
  state: Pick<State, 'students' | 'formerRegisterStudents'>,
): RegisterStudent[] {
  return [...state.students, ...(state.formerRegisterStudents ?? [])];
}

/** The transfer date is the first day in the destination. A later move closes that stay. */
export function classOnDate(student: Membership, date: string) {
  return student.classHistory?.find((move) => date < move.date)?.from ?? student.classId;
}

/** Preserve the class for a completed term when the student moves in a later term. */
export function reportPeriod(student: Membership, term: number, year?: string) {
  const moves =
    student.classHistory?.filter((move) => year === undefined || move.year === year) ?? [];
  const next = moves.find((move) => move.term > term);
  const start = moves.filter((move) => move.term <= term).at(-1)?.date ?? '';
  return { classId: next?.from ?? student.classId, start };
}

export function transferStudent(
  student: Student,
  destination: string,
  settings: Pick<Settings, 'year' | 'term'>,
  date = today(),
): Student {
  if (destination === student.classId) return student;
  const history = [...(student.classHistory ?? [])];
  const previous = history.at(-1);
  if (date > today() || (previous && date < previous.date))
    throw Error('Check the transfer date against the last transfer and today.');
  // Multiple changes on one day have a single effective destination.
  const from = previous?.date === date ? history.pop()!.from : student.classId;
  if (from !== destination) history.push({ from, date, year: settings.year, term: settings.term });
  return { ...student, classId: destination, classHistory: history };
}

// Shared by offline change creation and the server for older clients.
export function preserveTransfer(before: Student, after: Student, settings: Settings) {
  if (before.classId === after.classId) {
    return after.classHistory || !before.classHistory
      ? after
      : { ...after, classHistory: before.classHistory };
  }
  // Keep the date chosen on the device, even if the queued save arrives after midnight.
  const last = before.classHistory?.at(-1);
  const requested = after.classHistory?.at(-1);
  const appended =
    requested && requested.from === before.classId && (!last || requested.date > last.date);
  const reversed =
    last &&
    last.from === after.classId &&
    after.classHistory?.length === before.classHistory!.length - 1;
  const date = appended ? requested.date : reversed ? last.date : today();
  const cycle = appended && requested.year === settings.year ? requested : settings;
  return {
    ...after,
    classHistory: transferStudent(before, after.classId, cycle, date).classHistory,
  };
}
