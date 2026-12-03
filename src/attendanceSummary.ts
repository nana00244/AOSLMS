import type { State } from './data';
import { isSchoolAttendanceKey } from './schoolDays';
import type { ReportConduct } from './reportAttitudes';

/** The full term register is the source of report attendance, across every month. */
export function attendanceSummary(
  attendance: State['attendance'],
  studentId: string,
  term: number,
  report?: ReportConduct,
) {
  let attended = 0;
  const schoolDays = new Set<string>();
  for (const [key, status] of Object.entries(attendance)) {
    const [, recordedTerm, recordedStudent] = key.split('|');
    if (recordedTerm !== String(term) || !isSchoolAttendanceKey(key)) continue;
    schoolDays.add(key.split('|')[0]);
    if (recordedStudent === studentId && (status === 'Present' || status === 'Late')) attended++;
  }
  // Server-calculated school totals remain available in student/teacher-scoped snapshots.
  // Older arbitrary overrides must never be trusted.
  const savedTotal = report?.attendanceSource === 'register' ? Number(report.attendanceTotal) : NaN;
  const total =
    Number.isSafeInteger(savedTotal) && savedTotal >= 0
      ? Math.max(savedTotal, schoolDays.size)
      : schoolDays.size;
  return { attended, total };
}
