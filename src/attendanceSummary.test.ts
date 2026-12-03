import { describe, expect, it } from 'vitest';
import { attendanceSummary } from './attendanceSummary';
import { schoolDaysInMonth } from './schoolDays';
import type { State } from './data';

describe('report attendance from the term register', () => {
  it('uses school session days for pupils with missing marks and scoped snapshots', () => {
    const attendance: State['attendance'] = {};
    const counts = [14, 16, 14, 3];
    ['2026-09', '2026-10', '2026-11', '2026-12'].forEach((month, i) => {
      schoolDaysInMonth(month)
        .filter((day) => day >= '2026-09-08' && day <= '2026-12-03')
        .forEach((day, n) => {
          attendance[`${day}|1|other`] = 'Present';
          if (n < counts[i]) attendance[`${day}|1|pupil`] = 'Present';
          else if (i === 0 && n < counts[i] + 2) attendance[`${day}|1|pupil`] = 'Absent';
        });
    });
    expect(attendanceSummary(attendance, 'pupil', 1)).toEqual({ attended: 47, total: 63 });
    const scoped = Object.fromEntries(
      Object.entries(attendance).filter(([key]) => key.endsWith('|pupil')),
    );
    expect(
      attendanceSummary(scoped, 'pupil', 1, {
        attendanceSource: 'register',
        attendanceTotal: '63',
      }),
    ).toEqual({ attended: 47, total: 63 });
    expect(
      attendanceSummary(attendance, 'pupil', 1, {
        attendanceAttended: '21',
        attendanceTotal: '23',
      }),
    ).toEqual({ attended: 47, total: 63 });
  });
  it('accumulates three months, counts late as attended and isolates students and terms', () => {
    const attendance: State['attendance'] = {};
    const days = ['2026-09', '2026-10', '2026-11'].flatMap(schoolDaysInMonth);
    days.forEach((day, i) => {
      attendance[`${day}|1|S1`] =
        i === 0 ? 'Absent' : i === 1 ? 'Excused' : i === 2 ? 'Late' : 'Present';
      attendance[`${day}|2|S1`] = 'Absent';
      attendance[`${day}|1|S2`] = 'Absent';
    });
    attendance['2026-10-17|1|S1'] = 'Present';
    attendance['2026-02-30|1|S1'] = 'Present';
    expect(attendanceSummary(attendance, 'S1', 1)).toEqual({ attended: 63, total: 65 });
    attendance['2026-09-01|1|S1'] = 'Late';
    expect(attendanceSummary(attendance, 'S1', 1)).toEqual({ attended: 64, total: 65 });
    delete attendance['2026-09-01|1|S1'];
    expect(attendanceSummary(attendance, 'S1', 1)).toEqual({ attended: 63, total: 65 });
    expect(attendanceSummary(attendance, 'S1', 3)).toEqual({ attended: 0, total: 0 });
  });

  it('distinguishes no records from recorded absences', () => {
    expect(attendanceSummary({}, 'S1', 1)).toEqual({ attended: 0, total: 0 });
    expect(attendanceSummary({ '2026-09-01|1|S1': 'Absent' }, 'S1', 1)).toEqual({
      attended: 0,
      total: 1,
    });
  });
});
