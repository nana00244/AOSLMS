import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const actor = crypto.randomUUID();
const op = crypto.randomUUID();
const r = { correct: 1, total: 3, date: '2026-10-05', recordedAt: '2026-10-05T09:00:00Z' };
const p = {
  id: crypto.randomUUID(),
  studentId: 'a',
  classId: 'B7',
  subject: 'Maths',
  document: { kind: 'check', skillId: 'fractions', result: r },
};
async function save(plan, reason = null, operation = crypto.randomUUID(), owner = actor) {
  return (
    await db.query('select public.save_recovery_evidence($1,$2,$3,$4) as result', [
      owner,
      operation,
      JSON.stringify(plan),
      reason,
    ])
  ).rows[0].result;
}
const conflict = (fn) => assert.rejects(fn, (e) => e.code === 'PT409');
try {
  const original = readFileSync(
    'supabase/migrations/20261213091000_learning_activity_summaries.sql',
    'utf8',
  );
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create table public.profiles(id uuid primary key,full_name text,role text,active boolean);
 insert into public.profiles values ('${actor}','Tutor','Teacher',true);
 grant select on public.profiles to service_role;
 create table public.learning_hub_attempts(student_id text,lesson_id text,created_at timestamptz,correct int,total int);
 grant select on public.learning_hub_attempts to service_role;
 insert into public.learning_hub_attempts values ('b','fractions','2026-10-05T09:00:00Z',2,3);
 ${original.slice(original.indexOf('create table public.learning_support_plans'), original.indexOf('create table public.bece_attempts'))}
 grant select,insert,update on public.learning_support_plans to service_role;`);
  await db.exec(readFileSync('supabase/migrations/20261220041000_recovery_evidence.sql', 'utf8'));
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    await assert.rejects(() => save(p), /permission denied/);
    await assert.rejects(
      () => db.query('select * from public.recovery_receipts'),
      /permission denied/,
    );
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  await assert.rejects(
    () => save(p, null, op, crypto.randomUUID()),
    (e) => e.code === '42501',
  );
  const first = await save(p, null, op);
  assert.deepEqual(await save(p, null, op), first);
  await conflict(() => save({ ...p, studentId: 'b' }, null, op));
  const update = {
    ...p,
    updatedAt: first.updated_at,
    document: { ...p.document, result: { ...r, correct: 2 } },
  };
  await conflict(() => save(update));
  await conflict(() =>
    save(
      { ...update, document: { ...p.document, result: { ...r, correct: 2, total: 5 } } },
      'wrong total',
    ),
  );
  const correction = crypto.randomUUID();
  const second = await save(update, 'Checked script', correction);
  assert.deepEqual(second.corrections[0].before, r);
  assert.equal(second.corrections[0].after.correct, 2);
  assert.equal(second.corrections[0].actor, actor);
  assert.deepEqual(await save(update, 'Checked script', correction), second);
  await conflict(() => save(update, 'Stale correction'));
  await conflict(() => save(p, null, op));
  await conflict(() => save({ ...p, id: crypto.randomUUID() }));
  const plan = {
    ...p,
    id: crypto.randomUUID(),
    document: {
      kind: 'support',
      skillId: 'fractions',
      baseline: {
        ...r,
        correct: 2,
        source: 'Diagnostic',
        studentId: p.studentId,
        skillId: 'fractions',
      },
      reviewedBy: 'Tutor',
      lesson: 'Lesson',
      reviewedOn: r.date,
      reassessOn: '2026-10-12',
      retainOn: '2026-10-26',
    },
  };
  await conflict(() =>
    save({
      ...plan,
      document: { ...plan.document, baseline: { ...plan.document.baseline, correct: 3 } },
    }),
  );
  await conflict(() =>
    save({ ...plan, document: { ...plan.document, reviewedBy: 'Other staff' } }),
  );
  const group = await save(plan);
  const hubPlan = {
    ...plan,
    id: crypto.randomUUID(),
    studentId: 'b',
    document: {
      ...plan.document,
      baseline: { ...plan.document.baseline, studentId: 'b', source: 'Learning Hub' },
    },
  };
  await conflict(() =>
    save({
      ...hubPlan,
      document: { ...hubPlan.document, baseline: { ...hubPlan.document.baseline, correct: 1 } },
    }),
  );
  assert.equal((await save(hubPlan)).student_id, 'b');
  await assert.rejects(
    () => save({ ...plan, id: crypto.randomUUID() }),
    (e) => e.code === '23505',
  );
  const delivery = {
    ...plan,
    updatedAt: group.updated_at,
    document: { ...plan.document, deliveredOn: r.date },
  };
  const delivered = await save(delivery);
  await conflict(() =>
    save({
      ...delivery,
      updatedAt: delivered.updated_at,
      document: { ...delivery.document, lesson: 'Overwritten' },
    }),
  );
  const test = {
    ...delivery,
    updatedAt: delivered.updated_at,
    document: { ...delivery.document, reassessment: { ...r, date: '2026-10-12' } },
  };
  const assessed = await save(test);
  const fixed = await save(
    {
      ...test,
      updatedAt: assessed.updated_at,
      document: { ...test.document, reassessment: { ...test.document.reassessment, correct: 3 } },
    },
    'Verified mark',
  );
  const retained = await save({
    ...test,
    updatedAt: fixed.updated_at,
    document: { ...fixed.document, retention: { ...r, date: '2026-10-26' } },
  });
  assert.deepEqual(retained.corrections, fixed.corrections);
  assert.equal(retained.corrections[0].stage, 'reassessment');
  console.log(
    'Recovery evidence SQL passed: permissions, replay, conflict, original scores, correction chain and follow-up.',
  );
} finally {
  await db.close();
}
