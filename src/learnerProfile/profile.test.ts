import { it, expect } from 'vitest';
import { seed, gradeKey } from '../data';
import { version } from '../bece/bank';
import { archivedMarks, visibleRecord, profileAccess } from './permissions';
import { familySchema, combineFamily, validReply } from './familyModel';
import { beceEvidence, assessmentHistory, courseworkItems } from './assessmentModel';
import type { Attempt } from '../bece/types';

const state = seed();
const student = state.students[0];
const id = student.id,
  room = student.classId;
const teacher = {
  ...state.users.find((u) => u.role === 'Teacher')!,
  classes: [room],
  classAllowedSubjects: { [room]: ['sub_math'] },
};
const entry = { studentId: id, classId: room, subject: 'Mathematics' };
const activity = {
  ...entry,
  id: crypto.randomUUID(),
  year: state.settings.year,
  kind: 'Activity' as const,
  language: 'Twi',
  channel: 'Paper' as const,
  message: 'Try folding the paper.',
  date: '2026-10-10',
  due: '2026-10-17',
};
it('scopes profile data by active role, class, learner and subject', () => {
  expect(visibleRecord(teacher, id, room, entry)).toBe(true);
  expect(visibleRecord(teacher, id, room, { ...entry, classId: 'another room' })).toBe(false);
  expect(visibleRecord(teacher, id, room, { ...entry, subject: 'Science' })).toBe(false);
  expect(visibleRecord(teacher, 'other', room, entry)).toBe(false);
  expect(profileAccess({ ...teacher, active: false }, room)).toBe(false);
  for (const role of ['Accountant', 'Student'] as const)
    expect(profileAccess({ ...teacher, role }, room)).toBe(false);
});
it('requires a dated family activity and a matching response without cross-learner links', () => {
  expect(familySchema.parse(activity)).toEqual(activity);
  for (const extra of [
    { due: undefined },
    { due: '2026-09-01' },
    { date: '2026-02-30' },
    { message: '   ' },
    { pending: true },
    { planId: crypto.randomUUID() },
    { phone: '12345' },
    { kind: 'Response' },
  ])
    expect(familySchema.safeParse({ ...activity, ...extra }).success).toBe(false);
  const reply = familySchema.parse({
    ...activity,
    kind: 'Response',
    id: crypto.randomUUID(),
    replyTo: activity.id,
    due: undefined,
  });
  expect(validReply(reply, activity)).toBe(true);
  for (const change of [
    { studentId: 'different' },
    { subject: 'Science' },
    { date: '2026-10-09' },
    { planId: 'x' },
    { skillId: 'x' },
  ])
    expect(validReply({ ...reply, ...change }, activity)).toBe(false);
  expect(combineFamily([activity], [activity, reply])).toHaveLength(2);
  expect(combineFamily([activity], [activity])[0].pending).toBeUndefined();
});
it('shows historical marks without fabricating missing components or confusing zero and absent', () => {
  const document = {
    students: [student],
    term: 3,
    grades: { [gradeKey(id, 3, 'Mathematics')]: { sba: 0, exam: 41, remark: '' } },
    submissions: [],
    assignments: [],
  };
  const years = archivedMarks(id, [{ year: '2025/2026', document }]);
  expect(years).toHaveLength(1);
  expect(years[0]).toMatchObject({ studentId: id, sba: 0, exam: 41 });
  const inputs = {
    student,
    state: { ...state, grades: {}, assignments: [] },
    years: [...years, { ...years[0], studentId: 'someone else' }],
  };
  const rows = assessmentHistory(inputs);
  expect(rows.filter((r) => r.year === '2025/2026').map((r) => r.total)).toEqual([41]);
  expect(rows.filter((r) => r.year === state.settings.year).every((r) => r.total === null)).toBe(
    true,
  );
  const scoped = assessmentHistory({ ...inputs, subjects: ['sub_math'], currentTermOnly: true });
  expect(scoped).toHaveLength(1);
  expect(scoped[0]).toMatchObject({ subject: 'Mathematics', term: state.settings.term });
});
it('uses individual coursework scores and feedback for the chosen learner', () => {
  const a = {
    id: 'assignment',
    classId: room,
    subject: 'Mathematics',
    term: 'Term 2',
    points: 20,
    category: 'Quiz',
    title: 'Quiz',
    description: '',
    due: '2026-09-01',
    scores: {
      [id]: { score: 0, feedback: 'Check steps.' },
      other: { score: 20, feedback: 'Private' },
    },
  };
  const rows = courseworkItems({ ...state, assignments: [a] }, student, a.subject, 2);
  expect(rows[0]).toMatchObject({ status: '0 / 20', feedback: 'Check steps.' });
  expect(courseworkItems({ ...state, assignments: [a] }, student, a.subject, 1)).toEqual([]);
});
it('separates pending written work from objective BECE performance and excludes other learners', () => {
  const drill: Attempt = {
    ...entry,
    id: 'a',
    version,
    mode: 'drill',
    submittedAt: '2026-09-10T09:00:00Z',
    questions: [0, 1],
    answers: [0, null],
    correct: 1,
    written: [],
  };
  const evidence = beceEvidence(student, [
    drill,
    { ...drill, id: 'b', studentId: 'other' },
    {
      ...drill,
      id: 'c',
      mode: 'written',
      questions: [],
      answers: [],
      written: [{ index: 0, response: 'Steps' }],
    },
  ]);
  expect(evidence.history.map((r) => r.score)).toEqual(['1 / 2 · 50%', 'Awaiting marking']);
  expect(evidence.history[1].pending).toBe(true);
  expect(evidence.byTopic.reduce((sum, r) => sum + r.total, 0)).toBe(2);
});
