import type { State, Student } from './data';
import { classOnDate, registerRoster, reportPeriod } from './registerRoster';
import { isWeekday } from './schoolDays';
import type { ReportConduct } from './reportAttitudes';

/** A saved register is one weekday with at least one mark for this class and term. */
export function termRegister(
  state: Pick<State, 'students' | 'attendance' | 'formerRegisterStudents'> &
    Partial<Pick<State, 'settings'>>,
  term: number,
) {
  const pupils = new Map(registerRoster(state).map((s) => [s.id, s]));
  const periods = new Map(
    [...pupils].map(([id, s]) => [id, reportPeriod(s, term, state.settings?.year)]),
  );
  const sessions = new Map<string, Set<string>>();
  const attended = new Map<string, number>();
  for (const [key, status] of Object.entries(state.attendance)) {
    const [date, recordedTerm, id, extra] = key.split('|');
    const pupil = pupils.get(id);
    const cls = pupil && classOnDate(pupil, date);
    if (!cls || extra !== undefined || recordedTerm !== String(term) || !isWeekday(date)) continue;
    const dates = sessions.get(cls) ?? new Set<string>();
    dates.add(date);
    sessions.set(cls, dates);
    const period = periods.get(id)!;
    if (
      cls === period.classId &&
      date >= period.start &&
      (status === 'Present' || status === 'Late')
    )
      attended.set(id, (attended.get(id) ?? 0) + 1);
  }
  return {
    sessions,
    summary(student: Pick<Student, 'id' | 'classId'>, studentView?: ReportConduct) {
      // Only a pupil's private snapshot lacks classmates' marks. Staff always use
      // the live register, including a pending undo that has not synced yet.
      const saved =
        studentView?.attendanceSource === 'class-register'
          ? Number(studentView.attendanceTotal)
          : NaN;
      const period = periods.get(student.id);
      const days = sessions.get(period?.classId ?? student.classId);
      const count = period?.start
        ? [...(days ?? [])].filter((date) => date >= period.start).length
        : (days?.size ?? 0);
      return {
        attended: attended.get(student.id) ?? 0,
        total: Number.isSafeInteger(saved) && saved >= count ? saved : count,
      };
    },
  };
}
