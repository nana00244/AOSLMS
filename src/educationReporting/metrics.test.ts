import { expect, it } from 'vitest';
import { emptyState } from '../emptyState';
import { gradeKey, studentGrades, type Student } from '../data';
import { metrics } from './metrics';

const scope = { term: 2, from: '2026-09-07', asOf: '2026-09-15' };
const classId = 'Basic 4';
const pupil = (id: string, changes: Partial<Student> = {}): Student => ({
  id,
  name: 'Private name',
  guardian: 'Private guardian',
  phone: '0123456789',
  classId,
  gender: 'Female',
  dob: '2016-09-15',
  status: 'Active',
  enrolled: scope.from,
  ...changes,
});
function school(...students: Student[]) {
  const state = emptyState();
  state.classes = [classId, 'JHS 1'];
  state.students = students;
  state.settings.term = 1;
  return state;
}
it('reconciles active admission cutoffs, exact birthdays and unknown attributes without exporting identity', () => {
  const state = school(
    pupil('private-a'),
    pupil('private-b', { dob: '2016-09-16', gender: ' m ', enrolled: scope.asOf }),
    pupil('private-c', { gender: '', dob: '', enrolled: '' }),
    pupil('private-d', { classId: 'JHS 1', gender: 'F' }),
    pupil('private-e', { enrolled: '2026-09-16' }),
    pupil('private-f', { status: 'Graduated' }),
    pupil('private-g', { status: 'Inactive' }),
  );
  const r = metrics(state, scope);
  expect(r.byClass).toEqual({ 'Basic 4': 3, 'JHS 1': 1 });
  expect(r.total).toBe(4);
  expect(r.enrolment[0].rows.at(-1)).toEqual(['School total', 1, 2, 1, 4, 50, 1, 1]);
  expect(r.enrolment[1].rows).toEqual([
    [classId, 'Unknown', 0, 0, 1, 1],
    [classId, 9, 1, 0, 0, 1],
    [classId, 10, 0, 1, 0, 1],
    ['JHS 1', 10, 0, 1, 0, 1],
  ]);
  expect(r.enrolment[2].rows.map((row) => row[1])).toEqual([4, 1, 1, 1, 0, 7]);
  expect(r.issues.some((i) => i.severity === 'error')).toBe(false);
  expect(JSON.stringify(r)).not.toMatch(/private|0123456789|2016-09-1/i);
});
it('excludes duplicate identities, bad classes and invalid admission dates and reports invalid ages', () => {
  const state = school(
    pupil('x'),
    pupil('x'),
    pupil('y', { classId: 'Unknown class' }),
    pupil('z', { enrolled: '2026-02-29' }),
    pupil('b', { dob: '2016-02-30' }),
    pupil('c', { dob: '2026-09-12' }),
  );
  state.attendance['2026-09-08|2|x'] = 'Present';
  const r = metrics(state, scope);
  expect(r.total).toBe(2);
  expect(r.enrolment[1].rows).toEqual([[classId, 'Unknown', 0, 2, 0, 2]]);
  expect(r.issues.filter((i) => i.severity === 'error')).toHaveLength(4);
  expect(r.attendanceRate).toBeNull();
});
it('weights actual statuses across classes and separates partial registers from unrecorded weekdays', () => {
  const state = school(
    pupil('a'),
    pupil('b', { enrolled: '2026-09-08' }),
    pupil('c', { classId: 'JHS 1', enrolled: '2026-09-15' }),
    pupil('d', { status: 'Graduated' }),
  );
  state.attendance = {
    '2026-09-07|2|a': 'Present',
    '2026-09-07|2|b': 'Absent',
    '2026-09-08|2|a': 'Late',
    '2026-09-08|2|b': 'Absent',
    '2026-09-09|2|a': 'Excused',
    '2026-09-15|2|c': 'Present',
    '2026-09-15|2|d': 'Late',
    '2026-09-15|1|a': 'Absent',
    '2026-09-12|2|a': 'Absent',
    '2026-09-16|2|a': 'Excused',
    '2026-09-31|2|a': 'Present',
  };
  const r = metrics(state, scope);
  expect(r.attendance[0].rows.at(-1)).toEqual(['School total', 2, 1, 1, 1, 5, 60, 1]);
  expect(r.attendance[1].rows).toEqual([
    [classId, 7, 3, 4, 5, 1],
    ['JHS 1', 1, 1, 0, 1, 0],
  ]);
  expect(r.attendanceRate).toBe(60);
  expect(r.issues.map((i) => i.message).join(' ')).toMatch(/before admission/);
  expect(r.issues.map((i) => i.message).join(' ')).toMatch(/weekend/);
  expect(r.issues.map((i) => i.message).join(' ')).toMatch(/malformed/);
});
it('uses selected term gradebook pairs including zeroes, weights subjects and counts verified reports once', () => {
  const state = school(pupil('a'), pupil('b'), pupil('c', { classId: 'JHS 1' }));
  const math = 'Mathematics';
  state.grades = {
    [gradeKey('a', 2, math)]: { sba: 0, exam: 0, remark: '' },
    [gradeKey('a', 2, 'History')]: { sba: 30, exam: null, remark: '' },
    [gradeKey('b', 2, math)]: { sba: 50, exam: 40, remark: '' },
    [gradeKey('c', 2, 'Social Studies')]: { sba: 30, exam: 30, remark: '' },
    [gradeKey('a', 1, math)]: { sba: 50, exam: 50, remark: '' },
  };
  state.verified = ['a|1', 'b|2', 'b|2'];
  const r = metrics(state, scope);
  expect(r.academics[0].rows.at(-1)).toEqual(['School total', 3, 1, 3, 21, 50]);
  expect(r.academics[1].rows[0]).toEqual([classId, math, 2, 0, 25, 20, 45]);
  expect(r.academics[1].rows.find((row) => row[1] === 'History')).toEqual([
    classId,
    'History',
    0,
    2,
    null,
    null,
    null,
  ]);
  expect(r.academicMean).toBe(50);
  expect(state.settings.term).toBe(1);
});
it('uses the same derived coursework as the gradebook, including legacy submission marks', () => {
  const state = school(pupil('a'));
  state.grades[gradeKey('a', 2, 'Mathematics')] = { sba: 50, exam: 20, remark: '' };
  state.assignments.push({
    id: 'quiz',
    title: 'Quiz',
    classId,
    subject: 'Mathematics',
    term: 'Term 2',
    points: 15,
    category: 'Quiz',
    description: '',
    due: scope.asOf,
  });
  state.submissions.push({
    id: 'legacy',
    assignmentId: 'quiz',
    studentId: 'a',
    text: '',
    link: '',
    date: scope.asOf,
    score: 15,
  });
  const selected = { ...state, settings: { ...state.settings, term: 2 } };
  const first = studentGrades(selected, state.students[0])[0];
  expect(first.sba).toBe(10);
  expect(metrics(state, scope).academicMean).toBe(first.sba + first.exam);
});
it('excludes invalid component marks and flags impossible results for correction', () => {
  const state = school(pupil('a'));
  state.grades[gradeKey('a', 2, 'Mathematics')] = { sba: 12, exam: 51, remark: '' };
  const r = metrics(state, scope);
  expect(r.academicMean).toBeNull();
  expect(r.issues.some((i) => i.area === 'Academics' && i.severity === 'error')).toBe(true);
});
it('keeps empty cohorts at zero counts with unavailable percentages and means', () => {
  const r = metrics(school(), scope);
  expect(r.attendanceRate).toBeNull();
  expect(r.academicMean).toBeNull();
  expect(r.total).toBe(0);
  for (const sheet of [...r.enrolment, ...r.academics, ...r.attendance]) {
    expect(sheet.name.length).toBeLessThanOrEqual(31);
    expect(sheet.rows.every((row) => row.length === sheet.headers.length)).toBe(true);
  }
});
