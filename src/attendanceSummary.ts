import type { State } from './data';
import { isSchoolAttendanceKey } from './schoolDays';

/** The full term register is the source of report attendance, across every month. */
export function attendanceSummary(
  attendance: State['attendance'],
  studentId: string,
  term: number,
) {
  let attended = 0;
  let total = 0;
  for (const [key, status] of Object.entries(attendance)) {
    const [, recordedTerm, recordedStudent] = key.split('|');
    if (
      recordedTerm !== String(term) ||
      recordedStudent !== studentId ||
      !isSchoolAttendanceKey(key)
    )
      continue;
    total++;
    if (status === 'Present' || status === 'Late') attended++;
  }
  return { attended, total };
}
