import { it, expect } from 'vitest';
import { dashboard, learnerCount } from './model';
const year = '2026/2027';
const user = {
  id: 'teacher',
  role: 'Teacher',
  active: true,
  classes: ['JHS 1', 'JHS 2'],
  classAllowedSubjects: { 'JHS 1': ['sub_math'] },
};
const learner = { id: 'one', classId: 'JHS 1', status: 'Active', name: 'Adjoa' };
const other = { ...learner, id: 'two', classId: 'JHS 2', name: 'Esi' };
const roster = [learner, other];
const skillId = 'b7-math-add-fractions';
const result = (correct, date = '2026-09-01') => ({
  correct,
  total: 10,
  date,
  recordedAt: date + 'T08:00:00Z',
});
const base = { studentId: learner.id, classId: learner.classId, subject: 'Mathematics' };
const check = { ...base, id: 'check', document: { kind: 'check', skillId, result: result(4) } };
const support = {
  kind: 'support',
  skillId,
  baseline: { ...result(4), studentId: 'one', skillId, source: 'Diagnostic' },
  lesson: 'Paper',
  reviewedBy: 'Teacher',
  reviewedOn: '2026-09-02',
  deliveredOn: '2026-09-03',
  reassessOn: '2026-09-10',
  retainOn: '2026-09-24',
};
const plan = (changes = {}) => ({ ...base, id: 'plan', document: { ...support, ...changes } });
const home = {
  ...base,
  id: 'home',
  kind: 'Activity',
  year,
  skillId,
  date: '2026-09-03',
  due: '2026-09-10',
};
const attempt = {
  id: 'h',
  studentId: 'one',
  lessonId: skillId,
  correct: 8,
  total: 10,
  createdAt: '2026-09-28T10:00:00Z',
};
function view(plans = [], data = {}, local = [], day = '2026-10-01', people = roster) {
  return dashboard(
    user,
    people,
    { plans, pupils: people, attempts: [], family: [], ...data },
    local,
    day,
    year,
  );
}
it('counts each learner once per category across classes and excludes missing evidence', () => {
  const { actions, checked } = view([
    check,
    { ...check, id: 'second', document: { ...check.document, skillId: 'b7-math-fractions' } },
    {
      ...check,
      id: 'third',
      studentId: 'two',
      classId: 'JHS 2',
      document: { ...check.document, result: result(5) },
    },
  ]);
  expect(checked).toBe(2);
  expect(actions).toHaveLength(3);
  expect(learnerCount(actions, 'immediate')).toBe(1);
  expect(learnerCount(actions, 'gap')).toBe(2);
  expect(view().actions).toHaveLength(0);
});
it('separates teaching, due today, overdue reassessments and retention after mastery', () => {
  const untaught = view([plan({ deliveredOn: undefined })]).actions[0];
  expect(untaught.stage).toBe('Teach');
  expect(untaught.categories).not.toContain('overdue');
  expect(view([plan()], {}, [], '2026-09-10').actions[0].categories).not.toContain('overdue');
  expect(view([plan()]).actions[0].categories).toContain('overdue');
  const action = view([plan({ reassessment: result(8, '2026-09-10') })]).actions[0];
  expect(action.stage).toBe('Retention');
  expect(action.categories).toEqual(['all', 'overdue']);
});
it('flags measured lack of progress and regression, not absence, partial gains or a resolved skill', () => {
  const follow = (correct) => plan({ reassessment: result(correct, '2026-09-10') });
  for (const p of [plan(), follow(5)])
    expect(view([p]).actions[0].categories).not.toContain('review');
  expect(view([follow(4)]).actions[0].categories).toContain('review');
  expect(view([follow(3)], { attempts: [attempt] }).actions[0].categories).toEqual([
    'all',
    'overdue',
  ]);
  expect(
    view([follow(3)], { attempts: [{ ...attempt, correct: 6 }] }).actions[0].categories,
  ).not.toContain('review');
  const ended = plan({ reassessment: result(9, '2026-09-10'), retention: result(7, '2026-09-24') });
  expect(view([ended]).actions[0].detail).toContain('90% to 70%');
  expect(view([ended], { attempts: [attempt] }).actions).toEqual([]);
  const next = {
    ...plan({
      reviewedOn: '2026-09-26',
      deliveredOn: undefined,
      reassessOn: '2026-10-05',
      retainOn: '2026-10-20',
    }),
    id: 'new',
  };
  expect(view([ended, next]).actions[0].categories).not.toContain('review');
});
it('suppresses only a linked family response and reconciles local changes by ID', () => {
  const response = {
    ...base,
    year,
    id: 'reply',
    kind: 'Response',
    replyTo: 'home',
    skillId,
    date: '2026-09-08',
  };
  const data = {
    family: [
      home,
      { ...response, kind: 'Conversation' },
      { ...response, id: 'wrong', skillId: 'other' },
    ],
  };
  expect(view([], data).actions[0].categories).toEqual(['all', 'family']);
  expect(view([], { family: [home] }, [home, response])).toMatchObject({ actions: [], pending: 1 });
  expect(view([], { family: [home, response] }, [response])).toMatchObject({
    actions: [],
    pending: 0,
  });
  expect(view([], { family: [home] }, [{ ...response, year: 'old' }]).actions).toHaveLength(1);
});
it('drops previous class work, other subjects, withdrawn learners and missing roster matches', () => {
  const data = {
    family: [{ ...home, subject: 'Science' }],
    attempts: [{ ...attempt, lessonId: 'b7-science-elements', correct: 0 }],
  };
  expect(view([{ ...check, classId: 'JHS 2' }], data).actions).toEqual([]);
  for (const change of [{ classId: 'JHS 3' }, { status: 'Inactive' }])
    expect(view([check], {}, [], undefined, [{ ...learner, ...change }]).actions).toEqual([]);
  expect(view([check], { pupils: [other] })).toMatchObject({ actions: [], missing: 1 });
});
