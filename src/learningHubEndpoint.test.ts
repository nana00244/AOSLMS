import { beforeAll, expect, it, vi } from 'vitest';
import { indicatorLessonId } from './learningHub/indicatorLessonId';

const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), serviceClient: vi.fn() }));
let handler: (request: Request) => Promise<Response>;
vi.mock('../supabase/functions/_shared/http.ts', async () => ({
  ...(await import('../supabase/functions/_shared/security')),
  serveApi: (fn: typeof handler) => {
    handler = fn;
  },
  authenticate: mocks.authenticate,
  serviceClient: mocks.serviceClient,
}));
beforeAll(async () => {
  const endpoint = '../supabase/functions/learning-hub/index.ts';
  await import(/* @vite-ignore */ endpoint);
});
const send = (body: unknown) =>
  handler(
    new Request('http://localhost/learning-hub', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
const assignmentId = '00000000-0000-4000-8000-000000000001';
function school(role: 'Student' | 'Teacher', lessonId: string) {
  const roster = [
    { id: 'p1', classId: 'B4', status: 'Active' },
    { id: 'p2', classId: 'B5' },
  ];
  const saved = new Map<string, any>();
  const rpc = vi.fn().mockResolvedValue({
    data: {
      attempts: [
        {
          id: 'attempt',
          student_id: 'p1',
          lesson_id: lessonId,
          score: 100,
          total: 1,
          correct: 1,
          attempt_count: 200,
          score_sum: 15900,
        },
        { id: 'foreign', student_id: 'p2', lesson_id: lessonId },
      ],
      readings: [],
    },
  });
  const client = {
    rpc,
    from: (table: string) => {
      let cohort: string[] = [];
      let id = '';
      let update: Record<string, unknown> | undefined;
      let match: string | null | undefined;
      const query = {
        select: () => query,
        order: () => query,
        eq: (k: string, v: string) => {
          if (k === 'id') id = v;
          if (k === 'marked_at') match = v;
          return query;
        },
        is: () => {
          match = null;
          return query;
        },
        insert: (row: any) => {
          id = row.id;
          saved.set(id, row);
          return query;
        },
        update: (fields: Record<string, unknown>) => {
          update = fields;
          return query;
        },
        maybeSingle: () => {
          const row = saved.get(id);
          if (update) {
            if ((row.marked_at ?? null) !== match) return { data: null };
            Object.assign(row, update);
          }
          return { data: row };
        },
        in: (_: string, ids: string[]) => {
          cohort = ids;
          return query;
        },
        upsert: (row: any) => {
          if (!saved.has(row.id)) saved.set(row.id, row);
          return { error: null };
        },
        single: () => ({ data: saved.get(id) }),
        range: () => ({
          data:
            table === 'workspace_entries'
              ? roster
              : table === 'bece_attempts' || table === 'learning_support_plans'
                ? [...saved.values()]
                : table === 'learning_hub_assignments'
                  ? [{ id: assignmentId, class_id: 'B4', student_ids: ['p1'], lesson_id: lessonId }]
                  : table === 'learning_hub_attempts'
                    ? [...saved.values()].filter((a) => cohort.includes(a.student_id))
                    : [],
        }),
      };
      return query;
    },
  };
  mocks.authenticate.mockResolvedValue({
    client,
    profile: {
      id: 'actor',
      active: true,
      role,
      student_id: role === 'Student' ? 'p1' : undefined,
      classes: ['B4'],
      class_allowed_subjects: { B4: ['Mathematics'] },
    },
  });
  return { saved, rpc };
}

it('scopes staff summaries by class and subject before loading, and checks returned rows again', async () => {
  const { rpc } = school('Teacher', 'b7-math-fractions');
  const result = await send({ action: 'load', summary: true });
  expect(result.status).toBe(200);
  expect(rpc.mock.calls[0][0]).toBe('hub_activity_summary');
  const args = rpc.mock.calls[0][1];
  expect(args.pupil_ids).toEqual(['p1']);
  expect(args.lesson_ids).toContain('b7-math-fractions');
  expect(args.lesson_ids).not.toContain('b7-science-matter');
  const snapshot = await result.json();
  expect(snapshot.attempts).toEqual([
    expect.objectContaining({ studentId: 'p1', attemptCount: 200, scoreSum: 15900 }),
  ]);
  expect(snapshot.lessons).toEqual([]);
});

it('grades the corrected arithmetic item, deduplicates retries and reloads the same assignment', async () => {
  const lessonId = indicatorLessonId('Mathematics', 'B5.2.2.1.1');
  const { saved, rpc } = school('Student', lessonId);
  const body = {
    action: 'submit-adaptive',
    assignmentId,
    lessonId,
    attemptId: crypto.randomUUID(),
    completedAt: new Date().toISOString(),
    responses: [{ questionId: 'B5.2.2.1.1_q15', numericInput: '174' }],
  };
  const bad = await send({
    ...body,
    responses: [{ questionId: 'B5.2.2.1.1_q15', numericInput: 'not a number' }],
  });
  expect(bad.status).toBe(400);
  expect(saved.size).toBe(0);
  for (let i = 0; i < 2; i++) {
    const response = await send(body);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      assignmentId,
      lessonId,
      studentId: 'p1',
      score: 100,
    });
  }
  expect(saved.size).toBe(1);
  const snapshot = await (await send({ action: 'load', summary: true })).json();
  expect(snapshot.attempts).toEqual([expect.objectContaining({ assignmentId, score: 100 })]);
  expect(rpc).not.toHaveBeenCalled();
});

it('grades BECE answers once, ignores cross-learner rows and denies self-marking or invented scores', async () => {
  const { saved } = school('Student', 'b7-math-fractions');
  const attempt = {
    id: crypto.randomUUID(),
    version: '2026.1',
    subject: 'Mathematics',
    mode: 'drill',
    questions: [0, 1],
    answers: [0, 1],
    written: [],
  };
  const action = 'bece-submit';
  expect((await send({ action, attempt: { ...attempt, correct: 2 } })).status).toBe(400);
  expect((await send({ action, attempt: { ...attempt, mode: 'mock' } })).status).toBe(400);
  for (const answers of [
    [0, 1],
    [0, 0],
  ]) {
    const result = await send({ action, attempt: { ...attempt, answers } });
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ studentId: 'p1', correct: 1, answers: [0, 1] });
  }
  expect(saved.size).toBe(1);
  saved.set('other', { student_id: 'p2' });
  expect(await (await send({ action: 'bece-history' })).json()).toHaveLength(1);
  expect((await send({ action: 'plans' })).status).toBe(403);
  expect(
    (await send({ action: 'bece-mark', id: attempt.id, marks: [0], feedback: '' })).status,
  ).toBe(403);
});
it('enforces teacher subjects, valid rubrics and conflicts on a second marker', async () => {
  const { saved } = school('Teacher', 'b7-math-fractions');
  const id = crypto.randomUUID();
  const row = {
    id,
    student_id: 'p1',
    class_id: 'B4',
    subject: 'Science',
    document: { version: '2026.1', written: [{ index: 0, response: 'Example' }] },
  };
  saved.set(id, row);
  const body = { action: 'bece-mark', id, marks: [0], feedback: 'Explain' };
  expect((await send(body)).status).toBe(403);
  row.subject = 'Mathematics';
  expect((await send({ ...body, marks: [1000] })).status).toBe(400);
  expect((await send(body)).status).toBe(200);
  expect((await send(body)).status).toBe(409);
  const reviewed = saved.get(id);
  const moderate = {
    ...body,
    moderate: true,
    markedAt: reviewed.marked_at,
    marks: [1],
    feedback: 'Part credit for the method.',
  };
  expect((await send(moderate)).status).toBe(403);
  reviewed.marked_by = 'other';
  expect((await send({ ...moderate, moderate: false })).status).toBe(403);
  expect((await send(moderate)).status).toBe(200);
  expect(reviewed.document.moderation.prior).toEqual([0]);
  expect((await send({ ...body, markedAt: reviewed.marked_at })).status).toBe(409);
});
it('saves only recognised skills for a teacher’s actual class and rejects premature follow-up', async () => {
  const { rpc } = school('Teacher', 'b7-math-fractions');
  const result = { correct: 1, total: 3, date: '2025-01-01', recordedAt: '2025-01-01T00:00:00Z' };
  const plan = {
    id: crypto.randomUUID(),
    studentId: 'p1',
    classId: 'B4',
    subject: 'Mathematics',
    document: { kind: 'check', skillId: 'b7-math-fractions', result },
  };
  const action = 'save-plan';
  expect((await send({ action, plan: { ...plan, studentId: 'p2' } })).status).toBe(403);
  expect(
    (await send({ action, plan: { ...plan, document: { ...plan.document, skillId: 'invented' } } }))
      .status,
  ).toBe(403);
  for (const bad of [
    { missedIds: ['a', 'a'] },
    { itemIds: ['a', 'b', 'c'], formVersion: 1 },
    { correct: 4 },
    { formVersion: 7 },
  ]) {
    expect(
      (
        await send({
          action,
          plan: { ...plan, document: { ...plan.document, result: { ...result, ...bad } } },
        })
      ).status,
    ).toBe(400);
  }
  expect(rpc).not.toHaveBeenCalled();
  const operationId = crypto.randomUUID();
  expect((await send({ action, plan, operationId })).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('save_recovery_evidence', {
    actor: 'actor',
    operation: operationId,
    entry: plan,
    reason: null,
  });
  const { worksheet, skillById } = await import('./recovery/content');
  const skill = skillById.get('b7-math-add-fractions')!;
  const itemIds = worksheet(skill, 'Diagnostic').map((q) => q.id);
  const paper = {
    ...plan,
    document: {
      ...plan.document,
      skillId: skill.id,
      result: { ...result, total: itemIds.length, itemIds, formVersion: 1 },
    },
  };
  expect((await send({ action, plan: paper })).status).toBe(200);
  expect(
    (
      await send({
        action,
        plan: { ...paper, document: { ...paper.document, skillId: plan.document.skillId } },
      })
    ).status,
  ).toBe(400);
  const support = {
    kind: 'support',
    skillId: plan.document.skillId,
    baseline: {
      ...result,
      studentId: plan.studentId,
      skillId: plan.document.skillId,
      source: 'Diagnostic',
    },
    lesson: 'Practice',
    reviewedBy: 'Teacher',
    reviewedOn: result.date,
    reassessOn: '2025-01-08',
    retainOn: '2025-01-22',
  };
  expect(
    (await send({ action, plan: { ...plan, document: { ...support, reassessment: result } } }))
      .status,
  ).toBe(400);
  expect(
    (await send({ action, plan: { ...plan, id: crypto.randomUUID(), document: support } })).status,
  ).toBe(200);
});

it('only links verified answered mock questions to the matching curriculum subject', async () => {
  const skillId = 'b7-math-add-fractions';
  const { saved, rpc } = school('Teacher', skillId);
  const attemptId = crypto.randomUUID();
  const recordedAt = '2025-01-02T10:00:00Z';
  saved.set(attemptId, {
    id: attemptId,
    student_id: 'p1',
    class_id: 'B4',
    subject: 'Mathematics',
    submitted_at: recordedAt,
    document: { mode: 'mock', version: '2026.1', questions: [2, 0, 1], answers: [1, 0, null] },
  });
  const link = (questions: number[], correct: number) =>
    send({
      action: 'save-plan',
      plan: {
        id: crypto.randomUUID(),
        studentId: 'p1',
        classId: 'B4',
        subject: 'Mathematics',
        document: {
          kind: 'check',
          skillId,
          result: {
            date: '2025-01-02',
            recordedAt,
            correct,
            total: questions.length,
            mapping: {
              activity: 'BECE mock',
              attemptId,
              questions,
              title: 'Mock',
              criterion: 'Fractions',
            },
          },
        },
      },
    });
  expect((await link([0, 2], 2)).status).toBe(403);
  expect((await link([0, 1], 1)).status).toBe(403);
  expect((await link([0, 0], 2)).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
  expect((await link([0, 2], 1)).status).toBe(200);
});

it('scopes review decisions and preserves the timing and flags of an offline last-form mock', async () => {
  school('Student', 'b7-math-fractions');
  const eq = vi.fn(() => query);
  const query: any = { select: () => query, eq, data: [{ form: 4, approved: false }] };
  mocks.serviceClient.mockReturnValue({ from: () => query });
  const review = {
    action: 'exam-forms',
    subject: 'Mathematics',
    edition: '2026.2',
    form: 4,
    approved: true,
  };
  expect((await send(review)).status).toBe(403);
  expect((await send({ action: 'impact-history' })).status).toBe(403);
  expect((await send({ action: 'save-impact' })).status).toBe(403);
  const started = Date.now() - 500000;
  const attempt = {
    id: crypto.randomUUID(),
    version: '2026.1',
    subject: review.subject,
    mode: 'mock',
    questions: Array.from({ length: 40 }, (_, i) => 160 + i),
    answers: Array(40).fill(0),
    written: [],
    conditions: {
      started,
      completed: started + 5000,
      offline: true,
      resumed: true,
      deadline: started + 1000,
      extra: false,
      clockChanged: false,
    },
  };
  const response = await send({ action: 'bece-submit', attempt });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    correct: 40,
    reviewFlags: expect.arrayContaining([
      'Form flagged by school',
      'Resumed',
      'Delayed upload',
      'Offline finish',
      'Check time limit',
    ]),
  });
  expect(eq).toHaveBeenCalledWith('subject', 'Mathematics');
  school('Teacher', 'b7-math-fractions');
  expect((await send({ ...review, subject: 'Science' })).status).toBe(403);
  expect((await send({ action: 'impact-history' })).status).toBe(403);
});

it('recalculates reviewed totals and enforces period, cohort and campus boundaries', async () => {
  const file = '../supabase/functions/learning-hub/outcomes.ts';
  const { outcomes } = await import(/* @vite-ignore */ file);
  const { schoolImpact } = await import('./interventions/impact');
  const report = {
    asOf: '2026-12-15T09:00:00Z',
    pupils: [{ id: 'learner', classId: 'B4' }],
    attempts: [],
    plans: [],
    family: [],
  };
  const expected = schoolImpact(report);
  const user = { role: 'Administrator', id: 'head', active: true };
  const school = crypto.randomUUID();
  const year = '2026/2027';
  const db: any = {
    select: () => db,
    eq: vi.fn(() => db),
    order: () => db,
    limit: () => ({ data: [] }),
    upsert: vi.fn(() => ({ error: null })),
    in: () => ({
      data: [
        { entry_key: 'o:year', value: year },
        { entry_key: 'o:term', value: 1 },
      ],
    }),
  };
  const client = { from: () => db };
  mocks.serviceClient.mockReturnValue(client);
  const save = (patch = {}) =>
    outcomes(
      user,
      school,
      { action: 'save-impact', year, term: 1, expected, shared: false, ...patch },
      client,
      Response.json(report),
    );
  expect((await save({ expected: { ...expected, improved: 10 } })).status).toBe(409);
  expect((await save({ term: 2 })).status).toBe(409);
  expect((await save({ shared: true })).status).toBe(400);
  expect(db.upsert).not.toHaveBeenCalled();
  expect((await save()).status).toBe(200);
  expect(db.upsert.mock.calls[0][0]).toEqual({
    school,
    approved_by: user.id,
    published_at: report.asOf,
    metrics: expected,
    shared: false,
    year,
    term: 1,
  });
  expect(db.eq).toHaveBeenCalledWith('school', school);
});
