import { it, expect } from 'vitest';
import { profileRequest } from '../../supabase/functions/learning-hub/profile.ts';
const skills = new Map([
  ['m1', { subject: 'Mathematics' }],
  ['sc1', { subject: 'Science' }],
]);
const teacher = {
  id: 'teacher1',
  active: true,
  role: 'Teacher',
  classes: ['JHS 1'],
  classAllowedSubjects: { 'JHS 1': ['sub_math'] },
};
const learner = { studentId: 'one', classId: 'JHS 1' };
const activity = {
  ...learner,
  id: crypto.randomUUID(),
  year: '2026/2027',
  subject: 'Mathematics',
  skillId: 'm1',
  language: 'English',
  channel: 'Paper',
  kind: 'Activity',
  message: 'Try measuring a chair.',
  date: '2026-10-05',
  due: '2026-10-10',
};
function service(history = [], prior = [], contacts = []) {
  const records = [
    {
      student_id: 'one',
      class_id: 'JHS 1',
      subject: 'Science',
      document: { message: 'Restricted' },
    },
  ];
  records.push(...contacts);
  const rows = {
    learner_family_entries: records,
    learning_support_plans: prior,
    workspace_entries: [
      { section: 'students', value: { id: 'one', classId: 'JHS 1', classHistory: history } },
      { section: 'settings', entry_key: 'o:year', value: '2026/2027' },
    ],
    learning_hub_attempts: [
      { student_id: 'one', lesson_id: 'sc1' },
      { student_id: 'one', lesson_id: 'm1' },
      { student_id: 'other', lesson_id: 'm1' },
    ],
  };
  const client = {
    from(table) {
      let selected = rows[table] ?? [];
      return {
        select() {
          return this;
        },
        eq(k, v) {
          selected = selected.filter((r) => (k === 'value->>id' ? r.value.id : r[k]) === v);
          return this;
        },
        order() {
          return this;
        },
        range(a, b) {
          return { data: selected.slice(a, b + 1) };
        },
        maybeSingle() {
          return { data: selected[0] };
        },
        single() {
          return this.maybeSingle();
        },
        insert(record) {
          if (records.some((r) => r.id === record.id)) return { error: { code: '23505' } };
          records.push(record);
          return {};
        },
      };
    },
  };
  return (input, user = teacher) => profileRequest(client, user, input, skills);
}
it('enforces identity, assignment and subject on profile reads', async () => {
  const call = service();
  const request = { action: 'learner-profile', ...learner };
  const result = await call(request);
  expect(result.status).toBe(200);
  const data = await result.json();
  expect(data.years).toEqual([]);
  expect(data.family).toEqual([]);
  expect(data.attempts.map((a) => a.lessonId)).toEqual(['m1']);
  expect((await call({ ...request, studentId: 'other' })).status).toBe(403);
  expect((await call({ ...request, classId: 'JHS 2' })).status).toBe(403);
  expect((await call(request, { ...teacher, role: 'Student' })).status).toBe(403);
});
it('accepts exact retries once and rejects mismatched reply, plan, school year and subject', async () => {
  const call = service();
  const write = (entry) => call({ action: 'family-entry', entry });
  expect((await write(activity)).status).toBe(200);
  expect((await write(activity)).status).toBe(200);
  expect((await write({ ...activity, message: 'Different' })).status).toBe(409);
  expect((await write({ ...activity, year: '2024/2025' })).status).toBe(409);
  expect((await write({ ...activity, planId: crypto.randomUUID() })).status).toBe(403);
  expect((await write({ ...activity, subject: 'Science' })).status).toBe(403);
  const response = { ...activity, id: crypto.randomUUID(), kind: 'Response', replyTo: activity.id };
  delete response.due;
  expect((await write({ ...response, skillId: 'other' })).status).toBe(403);
  expect((await write(response)).status).toBe(200);
  const data = await (await call({ action: 'learner-profile', ...learner })).json();
  expect(data.family).toHaveLength(2);
});

it('shares only contact preferences across assigned subjects and validates delivery against the original', async () => {
  const call = service();
  const write = (entry, user) => call({ action: 'family-entry', entry }, user);
  const science = { ...teacher, id: 'teacher2', classAllowedSubjects: { 'JHS 1': ['sub_sci'] } };
  const { skillId, due, ...base } = activity;
  const preference = {
    access: 'No phone',
    permission: false,
    alternative: 'Aunt',
    time: 'Friday',
    at: new Date().toISOString(),
  };
  const pref = {
    ...base,
    id: crypto.randomUUID(),
    kind: 'Conversation',
    subject: 'Science',
    preference,
    message: 'Private science note',
  };
  expect((await write(pref, science)).status).toBe(200);
  const data = await (await call({ action: 'learner-profile', ...learner })).json();
  expect(data.contact).toEqual({
    id: pref.id,
    preference,
    language: pref.language,
    channel: 'Paper',
  });
  expect(JSON.stringify(data)).not.toContain('Private science');
  expect((await write(activity)).status).toBe(200);
  const evidence = {
    ...base,
    id: crypto.randomUUID(),
    kind: 'Conversation',
    skillId,
    delivery: { activity: activity.id, status: 'Delivered', at: new Date().toISOString() },
  };
  expect((await write({ ...evidence, skillId: 'sc1' })).status).toBe(403);
  expect((await write(evidence)).status).toBe(200);
});

it('rejects outbound phone activities and scheduled calls without recorded consent', async () => {
  const call = service();
  for (const entry of [
    { ...activity, channel: 'SMS' },
    { ...activity, callOn: '2026-10-07' },
  ]) {
    expect((await call({ action: 'family-entry', entry })).status).toBe(403);
  }
});

it('carries open support, replies and recommendations only for verified prior rooms in the assigned subject', async () => {
  const base = {
    id: crypto.randomUUID(),
    student_id: 'one',
    class_id: 'B6',
    subject: 'Mathematics',
  };
  const support = {
    ...base,
    document: { kind: 'support', skillId: 'm1', lesson: 'Share counters' },
  };
  const decision = {
    ...base,
    id: crypto.randomUUID(),
    document: { kind: 'decision', skillId: 'm1', reason: 'Check with strips' },
  };
  const contact = { ...base, id: activity.id, document: { ...activity, classId: 'B6' } };
  const call = service(
    [{ from: 'B6' }],
    [support, decision, { ...support, subject: 'Science' }, { ...support, class_id: 'B5' }],
    [
      contact,
      { ...contact, document: { ...contact.document, kind: 'Conversation', message: 'private' } },
    ],
  );
  const profile = await (await call({ action: 'learner-profile', ...learner })).json();
  expect(profile.plans).toHaveLength(1);
  expect(profile.plans[0]).toMatchObject({ originClass: 'B6', classId: 'JHS 1' });
  expect(profile.recommendations[0].reason).toBe('Check with strips');
  expect(profile.family).toHaveLength(1);
  expect(profile.family[0].originClass).toBe('B6');
  const { due, ...reply } = activity;
  expect(
    (
      await call({
        action: 'family-entry',
        entry: { ...reply, id: crypto.randomUUID(), kind: 'Response', replyTo: activity.id },
      })
    ).status,
  ).toBe(200);
});
