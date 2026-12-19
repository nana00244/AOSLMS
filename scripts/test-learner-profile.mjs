import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const admin = '00000000-0000-4000-8000-000000000001';
const teacher = '00000000-0000-4000-8000-000000000002';
try {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table public.profiles(id uuid primary key,active boolean,role text);
 insert into public.profiles values ('${admin}',true,'Administrator'),('${teacher}',true,'Teacher');
 create table public.academic_year_archives(year text primary key,document jsonb);
 grant select on public.profiles,public.academic_year_archives to service_role;`);
  await db.exec(
    readFileSync('supabase/migrations/20261214064549_learner_family_participation.sql', 'utf8'),
  );
  await db.query("insert into public.academic_year_archives values('2025/2026',$1)", [
    JSON.stringify({
      settings: { term: 3 },
      students: [
        { id: 'a', name: 'Private', classId: 'JHS 1' },
        { id: 'b', classId: 'JHS 2' },
      ],
      grades: { 'a|1|Science': { exam: 10 }, 'b|1|Science': { exam: 45 } },
      submissions: [],
      assignments: [],
    }),
  ]);
  const entry = {
    id: teacher,
    studentId: 'a',
    classId: 'JHS 1',
    subject: 'Science',
    kind: 'Conversation',
    message: 'Discussed the revision timetable.',
  };
  const insert = (data) =>
    db.query(
      "insert into public.learner_family_entries(id,student_id,class_id,subject,created_by,document) values ($1,'a','JHS 1','Science',$2,$3)",
      [teacher, admin, JSON.stringify(data)],
    );
  const history = async (actor) =>
    (await db.query("select * from public.learner_grade_sources($1,'a')", [actor])).rows;
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    await assert.rejects(insert(entry), /permission denied/);
    await assert.rejects(history(admin), /permission denied/);
    await assert.rejects(
      db.query('select * from public.learner_family_entries'),
      /permission denied/,
    );
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  assert.equal((await history(teacher)).length, 0);
  const saved = await history(admin);
  assert.deepEqual(saved[0].document.grades, { 'a|1|Science': { exam: 10 } });
  assert.ok(!JSON.stringify(saved).includes('Private'));
  await assert.rejects(insert({ ...entry, studentId: 'b' }), /check constraint/);
  await insert(entry);
  await assert.rejects(insert(entry), /duplicate key/);
  await assert.rejects(db.exec('delete from public.learner_family_entries'), /permission denied/);
  await assert.rejects(
    db.exec("update public.learner_family_entries set subject='Other'"),
    /permission denied/,
  );
  console.log(
    'PASS: journal writes, duplicate IDs, learner identity, restricted grants and administrator-only grade sources.',
  );
} finally {
  await db.close();
}
