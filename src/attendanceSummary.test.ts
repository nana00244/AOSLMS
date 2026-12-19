import { expect, it } from 'vitest';
import { termRegister } from './attendanceSummary';
import { seed, type State } from './data';
import { schoolDaysInMonth } from './schoolDays';

const [a, b, c] = seed().students;
const pupils = [
  { ...a, id: 'A', classId: 'One' },
  { ...b, id: 'B', classId: 'One' },
  { ...c, id: 'C', classId: 'Two' },
];
const [first, peer, other] = pupils;

it('counts each saved weekday once per class across months, including partial registers', () => {
  const attendance: State['attendance'] = {};
  const register = () => termRegister({ students: pupils, attendance }, 1);
  const days = ['2026-09', '2026-10', '2026-11'].flatMap(schoolDaysInMonth);
  days.forEach((day) => {
    attendance[day + '|1|C'] = 'Present';
  });
  attendance['2026-09-01|1|A'] = 'Absent';
  attendance['2026-09-01|1|B'] = 'Present';
  attendance['2026-10-01|1|B'] = 'Excused';
  attendance['2026-11-02|1|A'] = 'Late';
  attendance['2026-10-17|1|A'] = 'Present';
  attendance['2026-02-30|1|A'] = 'Present';
  attendance['2026-10-02|2|A'] = 'Present';
  attendance['2026-10-02|1|unknown'] = 'Present';
  expect(register().summary(first)).toEqual({ attended: 1, total: 3 });
  expect(register().summary(peer)).toEqual({ attended: 1, total: 3 });
  expect(register().summary(other)).toEqual({ attended: 65, total: 65 });
  attendance['2026-09-01|1|A'] = 'Late';
  expect(register().summary(first)).toEqual({ attended: 2, total: 3 });
  delete attendance['2026-09-01|1|A'];
  expect(register().summary(first)).toEqual({ attended: 1, total: 3 });
  delete attendance['2026-09-01|1|B'];
  expect(register().summary(first)).toEqual({ attended: 1, total: 2 });
  expect(register().summary(other).total).toBe(65);
});

it('uses only class-derived totals for a private student snapshot and ignores legacy school totals', () => {
  const register = termRegister(
    { students: [first], attendance: { '2026-09-01|1|A': 'Absent' } },
    1,
  );
  expect(register.summary(first, { attendanceSource: 'register', attendanceTotal: '63' })).toEqual({
    attended: 0,
    total: 1,
  });
  expect(
    register.summary(first, { attendanceSource: 'class-register', attendanceTotal: '49' }),
  ).toEqual({ attended: 0, total: 49 });
  expect(termRegister({ students: pupils, attendance: {} }, 1).summary(first)).toEqual({
    attended: 0,
    total: 0,
  });
});
