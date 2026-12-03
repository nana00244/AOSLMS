import { describe, expect, it } from 'vitest';
import { attendanceSummary } from './attendanceSummary';
import { schoolDaysInMonth } from './schoolDays';
import type { State } from './data';

describe('report attendance from the term register', () => {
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
    expect(attendanceSummary(attendance, 'S1', 1)).toEqual({ attended: 63, total: 64 });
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
