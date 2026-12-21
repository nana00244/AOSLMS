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

import * as outcomes from '../recovery/outcomes';
import { familySchema } from '../learnerProfile/familyModel';
import { reminders } from './reminders';
const decision = {
  ...base,
  id: 'choice',
  updatedAt: '2026-09-02T12:00:00Z',
  document: {
    kind: 'decision',
    purpose: 'Gap',
    year,
    term: 1,
    skillId,
    route: 'Individual lesson',
    ownerId: 'teacher',
    start: '2026-09-04',
    review: '2026-09-11',
    reason: 'Use strips',
    evidenceAt: result(4).recordedAt,
  },
};
it('keeps a gap open after assignment and escalates missed delivery to the head', () => {
  const action = view([check, decision]).actions[0];
  expect(action.decision?.id).toBe('choice');
  expect(action.categories).toContain('gap');
  expect(reminders([action], 'Administrator', 'alerts', '2026-09-07')[0]?.label).toBe(
    'Support overdue',
  );
  expect(
    view([check, { ...decision, document: { ...decision.document, year: '2024/2025' } }]).actions[0]
      .decision,
  ).toBeUndefined();
});
it('distinguishes missing, stale and low evidence on a taught indicator without inventing gaps', () => {
  const taught = [
    { classId: 'JHS 1', subject: 'Mathematics', skillId, year, term: 1, date: '2026-09-03' },
  ];
  const missing = view([], { taught });
  expect(
    missing.coverage?.find((c) => c.skillId === skillId && c.student.id === 'one')?.state,
  ).toBe('Unassessed');
  expect(missing.actions).toHaveLength(0);
  expect(
    view([check], { taught }).coverage.find((c) => c.skillId === skillId && c.student.id === 'one')
      .state,
  ).toBe('Stale');
  const low = { ...check, document: { ...check.document, result: result(2, '2026-09-20') } };
  expect(
    view([low], { taught }).coverage.find((c) => c.skillId === skillId && c.student.id === 'one')
      .state,
  ).toBe('Needs support');
});
it('reschedules an absence across vacation and keeps at least fourteen days for retention', () => {
  expect(typeof outcomes.reschedule).toBe('function');
  const d = outcomes.reschedule(support, '2026-09-11', '2026-09-21', 'Learner absent', 'Teacher', {
    vacation: '2026-09-12',
    reopening: '2026-09-21',
  });
  expect(d.reassessment).toBeUndefined();
  expect(d.reassessOn).toBe('2026-09-21');
  expect(d.retainOn).toBe('2026-10-05');
  expect(d.moves[0].from).toBe('2026-09-10');
  expect(() =>
    outcomes.reschedule(support, '2026-09-11', '2026-09-15', 'Learner absent', 'Teacher', {
      vacation: '2026-09-12',
      reopening: '2026-09-21',
    }),
  ).toThrow();
});
it('accepts a paper preference for a household without a phone and rejects SMS', () => {
  const entry = {
    ...base,
    id: crypto.randomUUID(),
    year,
    date: '2025-09-04',
    kind: 'Conversation',
    message: 'Contact preferences',
    language: 'Twi',
    channel: 'Paper',
    preference: {
      access: 'No phone',
      permission: false,
      alternative: 'Aunt',
      time: 'After class',
      at: '2025-09-04T14:00:00Z',
    },
  };
  expect(familySchema.safeParse(entry).success).toBe(true);
  expect(
    familySchema.safeParse({ ...entry, preference: { ...entry.preference, permission: true } })
      .success,
  ).toBe(false);
  expect(
    familySchema.safeParse({
      ...entry,
      channel: 'SMS',
      preference: { ...entry.preference, access: 'Basic phone', permission: true },
    }).success,
  ).toBe(true);
  expect(familySchema.safeParse({ ...entry, channel: 'SMS' }).success).toBe(false);
});

it('flags evidence before the term, then retires the baseline task when a fresh diagnostic arrives', () => {
  const chosen = {
    ...decision,
    document: { ...decision.document, purpose: 'Baseline', route: 'Baseline check' },
  };
  const data = { plans: [chosen, check], pupils: [learner], family: [], attempts: [] };
  const run = () => dashboard(user, [learner], data, [], '2026-10-01', year, 1, '2026-09-07');
  expect(run().coverage.find((r) => r.skillId === skillId)?.state).toBe('Stale');
  expect(run().actions.some((a) => a.stage === 'Baseline')).toBe(true);
  data.plans.push({
    ...check,
    id: 'next',
    document: { ...check.document, result: result(9, '2026-09-30') },
  });
  expect(run().coverage.find((r) => r.skillId === skillId)?.state).toBe('On track');
  expect(run().actions).toHaveLength(0);
});
it('moves a missed lesson only to a valid later school day and does not alter earlier evidence', () => {
  const initial = { ...support, deliveredOn: undefined };
  const calendar = { schoolClosures: ['2026-09-07', '2026-09-15'] };
  const moved = outcomes.reschedule(
    initial,
    '2026-09-04',
    '2026-09-08',
    'Learner absent',
    'teacher',
    calendar,
  );
  expect(moved.teachOn).toBe('2026-09-08');
  expect(moved.reassessOn).toBe('2026-09-16');
  expect(moved.baseline).toEqual(initial.baseline);
  for (const date of ['2026-09-04', '2026-09-05', '2026-09-07'])
    expect(() =>
      outcomes.reschedule(initial, '2026-09-04', date, 'Learner absent', 'teacher', calendar),
    ).toThrow();
  expect(() =>
    outcomes.reschedule(moved, '2026-09-04', '2026-09-11', 'Learner absent', 'teacher', calendar),
  ).toThrow();
});
it('preserves open gaps for the learners left out of an approved group', () => {
  const peer = { ...learner, id: 'peer', name: 'Akosua' };
  const rows = view(
    [check, plan({ ownerId: user.id }), { ...check, id: 'check2', studentId: peer.id }],
    {},
    [],
    undefined,
    [learner, peer],
  );
  expect(rows.actions.find((a) => a.student === peer)?.needsDecision).toBe(true);
  expect(rows.actions.find((a) => a.student === learner)?.ownerId).toBe(user.id);
});

it('only the scheduled call or an actual reply clears the telephone reminder', () => {
  const activity = { ...home, callOn: '2026-09-08' };
  const contact = {
    ...base,
    kind: 'Conversation',
    id: 'log',
    date: '2026-09-08',
    delivery: { activity: home.id, status: 'Delivered' },
  };
  const step = (channel) => view([], { family: [activity, { ...contact, channel }] }).actions[0];
  expect(step('Paper')).toMatchObject({ stage: 'Telephone follow-up', due: '2026-09-08' });
  expect(step('Phone')).toMatchObject({ stage: 'Family reply', due: '2026-09-10' });
});
it('uses the approved handover owner on a pending reassessment without changing its due date', () => {
  const assignment = {
    ...base,
    id: 'new',
    updatedAt: '2026-09-10T08:00:00Z',
    document: { kind: 'decision', purpose: 'Handover', year, term: 1, skillId, ownerId: 'next' },
  };
  const step = view([check, plan({ ownerId: 'old' }), assignment]).actions[0];
  expect(step).toMatchObject({ stage: 'Reassessment', due: '2026-09-10', ownerId: 'next' });
});
