import { expect, it } from 'vitest';
import { emptyState } from './emptyState';
import { seed, type User } from './data';
import { applyChanges, changesBetween, projectWorkspace } from './backendAccess';
import { classOnDate, registerRoster, transferStudent } from './registerRoster';
import { termRegister } from './attendanceSummary';
import { attendanceImportEntries } from './attendanceImport';
import { workspaceSchema } from './validation';
import { metrics } from './educationReporting/metrics';

function setup() {
  const state = emptyState();
  state.settings.year = '2026/2027';
  state.settings.term = 2;
  state.classes = ['One', 'Two'];
  const pupil = { ...seed().students[0], id: 'P', classId: 'One', enrolled: '2026-09-07' };
  state.students = [pupil, { ...pupil, id: 'A' }, { ...pupil, id: 'B', classId: 'Two' }];
  state.attendance = {
    '2026-09-07|2|P': 'Present',
    '2026-09-08|2|B': 'Late',
    '2026-09-09|2|P': 'Late',
    '2026-09-10|2|B': 'Absent',
    '2026-06-01|1|P': 'Present',
  };
  const admin: User = {
    id: 'admin',
    name: 'Admin',
    email: 'admin@test.org',
    classes: [],
    active: true,
    role: 'Administrator',
  };
  const next = {
    ...state,
    students: [
      transferStudent(pupil, 'Two', state.settings, '2026-09-09'),
      ...state.students.slice(1),
    ],
  };
  return workspaceSchema.parse(
    applyChanges(state, admin, changesBetween(state, next)),
  ) as typeof state;
}
it('keeps former sessions and counts only new-class sessions from the transfer date', () => {
  const state = setup();
  const [pupil, a, b] = state.students;
  const register = termRegister(state, 2);
  expect(register.summary(pupil)).toEqual({ attended: 1, total: 2 });
  expect(register.summary(a)).toEqual({ attended: 0, total: 1 });
  expect(register.summary(b)).toEqual({ attended: 1, total: 3 });
  expect(termRegister(state, 1).summary(pupil)).toEqual({ attended: 1, total: 1 });
  const result = metrics(state, { term: 2, from: '2026-09-07', asOf: '2026-09-10' });
  expect(result.attendance[1].rows).toEqual([
    ['One', 4, 1, 3, 2, 1],
    ['Two', 4, 3, 1, 5, 2],
  ]);
});
it('allows only the teacher responsible for the day to correct or undo it', () => {
  const state = setup();
  const teacher: User = {
    id: 'teacher',
    name: 'Teacher',
    email: 'teacher@test.org',
    classes: ['One'],
    active: true,
    role: 'Teacher',
  };
  const other = { ...teacher, classes: ['Two'] };
  const old = projectWorkspace(state, teacher);
  expect(old.students.map((s) => s.id)).toEqual(['A']);
  expect(old.formerRegisterStudents?.[0]).not.toHaveProperty('guardian');
  expect(old.attendance['2026-09-07|2|P']).toBe('Present');
  expect(old.attendance['2026-09-09|2|P']).toBeUndefined();
  expect(termRegister(old, 2).summary(old.students[0]).total).toBe(1);
  const undo = [{ collection: 'attendance', id: '2026-09-07|2|P', before: 'Present' }];
  expect(() => applyChanges(state, other, undo)).toThrow('Class or subject');
  const corrected = applyChanges(state, teacher, undo);
  expect(corrected.attendance['2026-09-07|2|P']).toBeUndefined();
  expect(corrected.attendance['2026-09-09|2|P']).toBe('Late');
  expect(projectWorkspace(state, other).attendance['2026-09-07|2|P']).toBeUndefined();
  const file = {
    className: 'One',
    month: '2026-09',
    ignoredCells: 0,
    rows: [
      {
        admission: 'P',
        name: state.students[0].name,
        marks: { '2026-09-07': 'Absent', '2026-09-09': 'Present' } as const,
      },
    ],
  };
  expect(attendanceImportEntries(file, registerRoster(old), 'One', 2)).toEqual({
    '2026-09-07|2|P': 'Absent',
  });
  expect(attendanceImportEntries(file, state.students, 'Two', 2)).toEqual({
    '2026-09-09|2|P': 'Present',
  });
});
it('keeps repeated transfers separate and collapses corrections on the same day', () => {
  const state = setup();
  const moved = transferStudent(state.students[0], 'One', state.settings, '2026-09-10');
  expect(['2026-09-08', '2026-09-09', '2026-09-10'].map((d) => classOnDate(moved, d))).toEqual([
    'One',
    'Two',
    'One',
  ]);
  expect(transferStudent(moved, 'Two', state.settings, '2026-09-10')).toEqual(state.students[0]);
  state.students[0] = moved;
  expect(termRegister(state, 2).summary(moved)).toEqual({ attended: 0, total: 0 });
});
it('records an unannotated move and preserves it when an older client edits the student', () => {
  const state = setup();
  const admin: User = {
    id: 'admin',
    name: 'Admin',
    email: 'admin@test.org',
    classes: [],
    active: true,
    role: 'Administrator',
  };
  const first = state.students[0];
  const after = { ...first, classId: 'Three' };
  const saved = applyChanges(state, admin, [
    { collection: 'students', id: first.id, before: first, after },
  ]);
  const moved = saved.students[0];
  expect(moved.classHistory?.at(-1)?.from).toBe('Two');
  const edited = applyChanges(saved, admin, [
    {
      collection: 'students',
      id: moved.id,
      before: moved,
      after: { ...moved, name: 'Updated', classHistory: undefined },
    },
  ]);
  expect(edited.students[0].classHistory).toEqual(moved.classHistory);
});
