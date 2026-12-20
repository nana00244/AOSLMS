import { expect, it } from 'vitest';
import { reminders } from './reminders';
import { dashboard } from './model';
import { learnerSkills, openSince } from '../learnerProfile/skillsModel';
const day = '2026-10-15';
const student = { id: 'one', name: 'Adjoa', classId: 'JHS 1', status: 'Active' };
const gap = {
  student,
  key: 'one',
  stage: 'Plan support',
  categories: ['all', 'gap'],
  gapSince: '2026-10-01',
  href: 'plan',
  profile: 'profile',
};
const overdue = {
  ...gap,
  stage: 'Reassessment',
  action: 'Reassess',
  key: 'two',
  due: '2026-10-10',
  categories: ['all', 'overdue'],
};
const family = {
  ...gap,
  stage: 'Family reply',
  key: 'three',
  due: day,
  categories: ['all', 'family'],
};
const daily = (actions, seen) => reminders(actions, 'Teacher', 'today', day, seen);
const alerts = (a) => reminders([a], 'Administrator', 'alerts', day);

it('prioritises late checks, includes today and excludes future follow-ups and early family contact', () => {
  const items = daily([
    gap,
    family,
    overdue,
    { ...family, key: 'future', due: '2026-10-16' },
    {
      ...overdue,
      key: 'scheduled',
      stage: 'Retention',
      due: '2026-10-16',
      categories: ['all', 'gap', 'immediate'],
    },
    { ...gap, key: 'ready', stage: 'Teach', due: day },
  ]);
  expect(items.map((r) => r.item.key)).toEqual(['two', 'ready', 'three', 'one']);
  expect(items[0].action).toBe(overdue.action);
});
it('routes a weak outcome with a future retention date to review instead of early testing', () => {
  const [r] = daily([
    { ...gap, stage: 'Retention', categories: ['all', 'gap', 'review'], due: '2026-10-21' },
  ]);
  expect(r.href).toBe('profile');
  expect(r.action).toBe('Review support');
});
it('orders reviewed prompts last without hiding a changed result or counting it as resolved', () => {
  const [first] = daily([overdue]);
  const seen = new Set([first.token]);
  expect(daily([overdue, gap], seen).map((r) => r.reviewed)).toEqual([false, true]);
  expect(daily([{ ...overdue, event: 'new' }], seen)[0].reviewed).toBe(false);
  expect(daily([{ ...overdue, due: day }], seen)[0].reviewed).toBe(false);
  expect(daily([{ ...overdue, stage: 'Retention' }], seen)[0].reviewed).toBe(false);
});
it('applies exact age thresholds only to current skill gaps for administrators', () => {
  expect(alerts(gap)[0]).toMatchObject({ days: 14, threshold: 14 });
  expect(alerts({ ...gap, gapSince: '2026-10-02' })).toHaveLength(0);
  for (const flag of ['review', 'immediate']) {
    const urgent = { ...gap, categories: ['all', 'gap', flag], gapSince: '2026-10-08' };
    expect(alerts(urgent)[0]).toMatchObject({ days: 7, threshold: 7 });
    expect(alerts({ ...urgent, gapSince: '2026-10-09' })).toHaveLength(0);
  }
  for (const item of [
    family,
    overdue,
    { ...gap, gapSince: undefined },
    { ...gap, gapSince: '2026-10-30' },
  ])
    expect(alerts(item)).toHaveLength(0);
  for (const role of ['Teacher', 'Student', 'Accountant'])
    expect(reminders([gap], role, 'alerts', day)).toHaveLength(0);
  for (const role of ['Student', 'Accountant'])
    expect(reminders([gap], role, 'today', day)).toHaveLength(0);
});
const skillId = 'b7-math-add-fractions';
const attempt = (date, correct) => ({
  studentId: student.id,
  lessonId: skillId,
  correct,
  total: 5,
  createdAt: date + 'T10:00:00Z',
});
it('resets after mastery in a mixed chronology, including a later-entered paper result', () => {
  const plan = {
    studentId: 'one',
    id: 'check',
    classId: student.classId,
    subject: 'Mathematics',
    document: {
      kind: 'check',
      skillId,
      result: { date: '2026-10-05', correct: 4, total: 5, recordedAt: '2026-10-14T12:00:00Z' },
    },
  };
  const history = [
    attempt('2026-10-07', 1),
    attempt('2026-09-01', 1),
    attempt('2026-10-13', 2),
    attempt('2026-10-19', 5),
  ];
  const record = learnerSkills(student, [plan], history, day)[0];
  expect(openSince(record)).toBe('2026-10-07');
  expect(
    openSince(learnerSkills(student, [plan], [...history, attempt(day, 4)], day)[0]),
  ).toBeUndefined();
  const owner = { role: 'Administrator', active: true };
  const input = {
    pupils: [student],
    attempts: [history[2]],
    plans: [plan],
    family: [],
    gapStarts: [{ studentId: 'one', skillId, since: openSince(record) }],
  };
  const result = dashboard(owner, [student], input, [], day, '2026/2027');
  expect(alerts(result.actions[0])[0].days).toBe(8);
  expect(
    dashboard(owner, [student], { ...input, attempts: [attempt(day, 4)] }, [], day, '2026/2027')
      .actions,
  ).toHaveLength(0);
});
