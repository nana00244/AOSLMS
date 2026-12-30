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
  await db.exec(sql('20261230053448_teaching_term_review.sql'));
  await db.exec(`
    create schema if not exists private;
    create table public.aos_campuses(id uuid primary key,kind text);
    create table public.profiles(id uuid primary key,role text,active boolean);
    insert into public.profiles values
      ('00000000-0000-4000-8000-000000000001','Teacher',true),
      ('00000000-0000-4000-8000-000000000002','Administrator',true),
      ('00000000-0000-4000-8000-000000000003','Administrator',false),
      ('00000000-0000-4000-8000-000000000004','Administrator',true);
  `);
  await db.exec(sql('20261230055314_planner_alerts.sql'));
  await testTermReview();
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

async function testTermReview() {
  const teacher = '00000000-0000-4000-8000-000000000001';
  const admin = '00000000-0000-4000-8000-000000000002';
  const query = "select review_teaching_terms($1,'School staff',$2,$3,$4::jsonb,$5)";
  const apply = (actor, head, action, groups, comment = '') =>
    db.query(query, [actor, head, action, JSON.stringify(groups), comment]);
  await db.exec('set role authenticated');
  await assert.rejects(apply(teacher, true, 'submit', []), /permission denied/);
  await db.exec('set role service_role');
  for (const course of ['Computing', 'Science']) {
    for (const doc of [
      {
        kind: 'term-scheme',
        scheme: {
          weeks: [
            { kind: 'Teaching' },
            { kind: 'Break' },
            { kind: 'Revision' },
            { kind: 'Teaching' },
          ],
        },
      },
      { week: 1 },
      { week: 3 },
      { week: 4 },
    ]) {
      await db.query(
        "insert into teaching_plans(owner_id,author,school_year,term,class_id,subject,document) values($1,'Teacher','2026/27',1,'B7',$2,$3::jsonb)",
        [teacher, course, JSON.stringify(doc)],
      );
    }
  }
  await db.query(
    "update teaching_plans set status='approved',reviewer_id=$1,reviewed_at=now(),feedback='Earlier approval' where document->>'week'='4'",
    [admin],
  );
  async function list() {
    const rows = (
      await db.query(
        'select id,updated_at::text as "updatedAt",subject,status,feedback,review_scheme_id,comments,document from teaching_plans order by subject,id',
      )
    ).rows;
    return rows;
  }
  const groups = async () => {
    const rows = await list();
    const version = ({ id, updatedAt }) => ({ id, updatedAt });
    return rows
      .filter((r) => r.document.kind)
      .map((s) => ({
        ...version(s),
        plans: rows.filter((p) => p.subject === s.subject && p.document.week).map(version),
      }));
  };
  const [one, two] = await groups();
  await assert.rejects(
    apply(teacher, false, 'submit', [{ ...one, plans: one.plans.slice(1) }]),
    /membership/,
  );
  await apply(teacher, false, 'submit', [one]);
  await apply(teacher, false, 'submit', [two]);
  async function alerts(event) {
    return (
      await db.query('select * from planner_alerts where event=$1 order by recipient', [event])
    ).rows;
  }
  const submitted = await alerts('submitted');
  assert.equal(submitted.length, 4);
  assert.ok(
    submitted.every(
      (a) => a.is_scheme && [admin, '00000000-0000-4000-8000-000000000004'].includes(a.recipient),
    ),
  );
  let current = await groups();
  await assert.rejects(apply(teacher, true, 'approve', current), /denied/);
  await assert.rejects(apply(admin, false, 'approve', current), /denied/);
  await apply(admin, true, 'comment', current, 'Check pacing');
  assert.equal((await alerts('comment')).length, 2);
  assert.ok((await alerts('comment')).every((a) => a.recipient === teacher && a.is_scheme));
  const changed = await groups();
  await assert.rejects(
    apply(
      admin,
      true,
      'approve',
      changed.map((g, i) => (i ? { ...g, plans: current[i].plans } : g)),
    ),
    /stale/,
  );
  assert.equal((await list()).filter((r) => r.status === 'submitted').length, 6);
  assert.equal((await list()).filter((r) => r.review_scheme_id).length, 4);
  await apply(admin, true, 'return', changed, 'Please revise');
  assert.equal((await list()).filter((r) => r.status === 'returned').length, 6);
  assert.equal((await alerts('returned')).length, 2);
  assert.equal((await alerts('submitted')).length, 0);
  for (const group of await groups()) await apply(teacher, false, 'submit', [group]);
  await apply(teacher, false, 'withdraw', [(await groups())[0]]);
  assert.equal((await list()).filter((r) => r.status === 'draft').length, 3);
  await apply(teacher, false, 'submit', [(await groups())[0]]);
  await apply(admin, true, 'approve', await groups(), 'Ready to teach');
  assert.equal((await alerts('approved')).length, 2);
  assert.equal((await alerts('submitted')).length, 0);
  const done = await list();
  assert.ok(done.every((r) => r.status === 'approved' && !r.review_scheme_id));
  assert.equal(done.filter((r) => r.feedback === 'Earlier approval').length, 2);
  assert.equal(done.filter((r) => r.comments.length === 3).length, 2);
  await db.exec("delete from teaching_plans where school_year='2026/27';");
  assert.equal((await alerts('approved')).length, 0);
  await db.query(
    "insert into teaching_plans(owner_id,author,school_year,term,class_id,subject,document) values($1,'Teacher','2026/27',1,'B7','Computing',$2)",
    [teacher, { week: 2 }],
  );
  await db.exec("update teaching_plans set status='submitted'");
  assert.equal((await alerts('submitted')).length, 2);
  await db.exec("update teaching_plans set feedback='Explain the example'");
  assert.equal((await alerts('comment')).length, 1);
  await db.query("update teaching_plans set status='approved',reviewer_id=$1,reviewed_at=now()", [
    admin,
  ]);
  const single = await alerts('approved');
  assert.equal(single.length, 1);
  assert.equal(single[0].recipient, teacher);
  assert.equal(single[0].week, 2);
  await db.exec("delete from teaching_plans where school_year='2026/27'; set role authenticated;");
  await assert.rejects(db.query('select * from planner_alerts'), /permission denied/);
  await db.exec('reset role');
  console.log('Verified single and grouped review alerts, recipients and cleanup.');
  console.log(
    'Atomic term review verified, including stale rollback, feedback, withdrawal and protected approvals.',
  );
}
