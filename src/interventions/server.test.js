import { it, expect } from 'vitest';
import { dashboardRequest } from '../../supabase/functions/learning-hub/dashboard.ts';

const teacher = {
  role: 'Teacher',
  active: true,
  classes: ['JHS 1', 'JHS 2'],
  classAllowedSubjects: { 'JHS 1': ['sub_math'] },
};
const person = { id: 'one', classId: 'JHS 1', status: 'Active' };
const roster = [
  person,
  { ...person, id: 'former', status: 'Inactive' },
  { ...person, id: 'two', classId: 'JHS 2' },
  { ...person, id: 'other', classId: 'JHS 3' },
];
const skills = new Map([
  ['math', { subject: 'Mathematics' }],
  ['sci', { subject: 'Science' }],
]);
const common = { student_id: 'one', class_id: 'JHS 1', subject: 'Mathematics' };
const plan = {
  ...common,
  id: 'plan',
  document: {
    skillId: 'math',
    kind: 'support',
    lesson: 'private lesson',
    reviewedBy: 'private teacher',
  },
};
const entry = {
  ...common,
  id: 'activity',
  document: {
    id: 'activity',
    classId: 'JHS 1',
    studentId: 'one',
    subject: 'Mathematics',
    kind: 'Activity',
    message: 'private message',
  },
};
const hub = {
  id: 'a',
  student_id: 'one',
  lesson_id: 'math',
  correct: 1,
  total: 5,
  created_at: '2026-10-01T10:00:00Z',
};
const tables = {
  learning_support_plans: [
    plan,
    { ...plan, class_id: 'JHS 2', id: 'prior' },
    { ...plan, id: 'restricted', subject: 'Science', document: { kind: 'check', skillId: 'sci' } },
  ],
  learner_family_entries: [
    entry,
    { ...entry, document: { ...entry.document, kind: 'Conversation' } },
    { ...entry, document: { ...entry.document, studentId: 'former' } },
  ],
  learning_hub_attempts: [
    hub,
    { ...hub, id: 'b', lesson_id: 'sci' },
    { ...hub, id: 'c', student_id: 'other' },
    { ...hub, id: 'd', created_at: '2026-10-02T12:00:00Z' },
    { ...hub, id: 'e', student_id: 'two', lesson_id: 'sci' },
  ],
};
const client = {
  from(name) {
    return {
      select() {
        return this;
      },
      in(key, batch) {
        expect(batch.length).toBeLessThanOrEqual(32);
        this.batch = batch;
        return this;
      },
      order() {
        return tables[name].filter((r) => this.batch.includes(r.student_id));
      },
    };
  },
};
const read = async (query) => query();
it('restricts the projection to each assigned class and subject and omits private text', async () => {
  const response = await dashboardRequest(client, teacher, roster, skills, read);
  const data = await response.json();
  expect(data.pupils.map((p) => p.id)).toEqual(['one', 'two']);
  expect(data.attempts.map((a) => a.id)).toEqual(['d', 'e']);
  expect(data.plans.map((p) => p.id)).toEqual(['plan']);
  expect(data.family.map((e) => e.id)).toEqual(['activity']);
  expect(JSON.stringify(data)).not.toContain('private');
});
it('handles multiple pages of pupils and fails closed on partial reads', async () => {
  const people = Array.from({ length: 105 }, (_, i) => ({ ...person, id: 'p' + i }));
  const response = await dashboardRequest(client, teacher, [...people, ...roster], skills, read);
  const data = await response.json();
  expect(data.pupils).toHaveLength(107);
  expect(data.family).toHaveLength(1);
  await expect(
    dashboardRequest(client, teacher, roster, skills, async () => {
      throw Error('Unavailable');
    }),
  ).rejects.toThrow('Unavailable');
});
it('blocks learners, finance and inactive staff before reading their data', async () => {
  for (const user of [
    { ...teacher, role: 'Student' },
    { ...teacher, role: 'Accountant' },
    { ...teacher, active: false },
  ]) {
    const response = await dashboardRequest(null, user, roster, skills, read);
    expect(response.status).toBe(403);
  }
});
it('derives gap starts before compacting practice and drops earlier, unrelated and resolved gaps', async () => {
  const id = 'b7-math-add-fractions';
  const science = 'b7-science-elements';
  const bank = new Map([
    [id, { subject: 'Mathematics' }],
    [science, { subject: 'Science' }],
  ]);
  const attempt = (date, correct, lesson_id = id) => ({
    ...hub,
    id: date,
    lesson_id,
    correct,
    created_at: date + 'T08:00:00Z',
  });
  const history = [
    attempt('2026-10-09', 2),
    attempt('2026-10-01', 1),
    attempt('2026-10-05', 4),
    attempt('2026-10-07', 3),
    attempt('2026-10-08', 1, science),
  ];
  const readRows = async (query) => {
    const rows = query();
    return rows[0]?.lesson_id ? history : rows;
  };
  const response = await dashboardRequest(client, teacher, roster, bank, readRows);
  const data = await response.json();
  expect(data.attempts.map((a) => a.id)).toEqual(['2026-10-09']);
  expect(data.gapStarts).toEqual([{ studentId: 'one', skillId: id, since: '2026-10-07' }]);
  history.push(attempt('2026-10-10', 4));
  const cleared = await dashboardRequest(client, teacher, roster, bank, readRows);
  expect((await cleared.json()).gapStarts).toEqual([]);
});

it('projects a documented transfer to the assigned teacher and excludes the previous class teacher', async () => {
  const pupils = [
    {
      ...person,
      classHistory: [{ from: 'JHS 2', year: '2025/2026', term: 3, date: '2026-01-01' }],
    },
  ];
  const get = async (classes) =>
    (await dashboardRequest(client, { ...teacher, classes }, pupils, skills, read)).json();
  const current = await get(['JHS 1']);
  expect(current.plans.find((p) => p.id === 'prior')).toMatchObject({
    classId: 'JHS 1',
    originClass: 'JHS 2',
    document: { lesson: '', reviewedBy: '' },
  });
  expect((await get(['JHS 2'])).plans).toEqual([]);
});
