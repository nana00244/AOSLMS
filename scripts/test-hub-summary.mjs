import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const sql = (name) =>
  readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
  `);
  await db.exec(sql('20261028161503_learning_hub.sql'));
  await db.exec(sql('20261213091000_learning_activity_summaries.sql'));
  await db.exec(sql('20261213164500_teaching_plans.sql'));
  await db.exec(`
    set role service_role;
    insert into teaching_plans(owner_id,author,school_year,term,class_id,subject,document)
      values('00000000-0000-4000-8000-000000000001','Teacher','2026/2027',1,'four','Mathematics','{}');
  `);
  await assert.rejects(db.exec('update teaching_plans set shared=true'), /check constraint/);
  await assert.rejects(
    db.exec("update teaching_plans set status='approved',reviewer_id=owner_id,reviewed_at=now()"),
    /check constraint/,
  );
  await db.exec(`
    set role service_role;
    insert into learning_hub_assignments(id, lesson_id, class_id, student_ids, due_date)
      values('00000000-0000-4000-8000-000000000001','fractions','four',array['p'],current_date);
    insert into learning_hub_attempts(student_id, lesson_id, score,correct,total,created_at)
      select 'p','fractions', (n % 2)*100, n%2,1,
        '2020-01-01'::timestamptz + n * interval '1 minute' from generate_series(1,100001) n;
    insert into learning_hub_attempts(student_id, lesson_id, score,correct,total,assignment_id)
      values ('other','fractions',100,1,1,null), ('p','restricted',100,1,1,null),
             ('p','fractions',80,4,5,'00000000-0000-4000-8000-000000000001');
    insert into learning_hub_readings(student_id,lesson_id)
      values('p','fractions'), ('other','fractions'), ('p','restricted');
  `);
  const summary = async (assignments) =>
    (
      await db.query(
        "select hub_activity_summary(array['p'],array['fractions'],$1::uuid[]) as summary",
        [assignments],
      )
    ).rows[0].summary;
  const { attempts, readings } = await summary([]);
  assert.equal(attempts.length, 15);
  assert.equal(readings.length, 1);
  assert.ok(
    [...attempts, ...readings].every(
      (r) => r.student_id === 'p' && r.lesson_id === 'fractions' && !r.assignment_id,
    ),
  );
  assert.equal(
    attempts.reduce((n, a) => n + a.attempt_count, 0),
    100001,
  );
  assert.equal(
    attempts.reduce((n, a) => n + a.score_sum, 0),
    5000100,
  );
  assert.equal(attempts.find((a) => a.attempt_count).score, 100);
  const assigned = await summary(['00000000-0000-4000-8000-000000000001']);
  assert.equal(
    assigned.attempts.reduce((n, a) => n + a.attempt_count, 0),
    100002,
  );
  assert.equal(assigned.attempts.find((a) => a.assignment_id).score_sum, 80);
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    await assert.rejects(db.query('select * from teaching_plans'), /permission denied/);
    await assert.rejects(summary([]), /permission denied/);
  }
  console.log(
    'Hub rollup verified with 100,001 attempts, assignment and subject filters, exact totals and role grants.',
  );
} finally {
  await db.close();
}
