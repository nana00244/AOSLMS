import { expect, it } from 'vitest';
import { classTotals } from './classTotals';
import { gradeKey, seed } from './data';

it('ranks combined term scores within one class, distinguishing missing marks from zero', () => {
  const state = seed();
  const cls = 'JHS 2';
  state.settings.term = 2;
  state.students = state.students.slice(0, 6).map((pupil, i) => ({
    ...pupil,
    id: String(i),
    classId: i === 5 ? 'Basic 1' : cls,
  }));
  state.grades = {};
  for (const [id, sba, exam] of [
    ['1', 20, 30],
    ['2', 0, 0],
    ['3', 40, 10],
  ] as const) {
    state.grades[gradeKey(id, 2, 'English Language')] = { sba, exam, remark: '' };
  }
  state.grades[gradeKey('4', 1, 'English Language')] = { sba: 50, exam: 50, remark: '' };
  const card = { ...state.assignments[0], classId: cls, subject: 'Mathematics', term: 'Term 2' };
  state.assignments = [
    { ...card, id: 'ex', category: 'Exercise', points: 15, scores: { '0': { score: 12 } } },
    { ...card, id: 'exam', category: 'Exam', points: 100, scores: { '0': { score: 80 } } },
  ];
  state.grades[gradeKey('0', 2, 'English Language')] = { sba: 23, exam: 16, remark: '' };
  const { subjects, rows } = classTotals(state, cls);
  expect(subjects).toContain('Social Studies');
  expect(rows[0].scores.slice(0, 3)).toEqual([48, 39, null]);
  expect(rows.map((row) => [row.total, row.position])).toEqual([
    [87, '1st'],
    [50, '2nd'],
    [50, '2nd'],
    [0, '4th'],
    [null, null],
  ]);
});
