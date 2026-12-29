import assert from 'node:assert/strict';
import { workspaceSchema } from '../src/validation.ts';
import { emptyState } from '../src/emptyState.ts';
import { workspaceRecordDelta } from '../src/workspaceDelta.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
const db = new PGlite({ extensions: { pgcrypto } });
let step = 'init';
try {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;
 create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,raw_app_meta_data jsonb);
 create table auth.mfa_factors(user_id uuid,status text);
 create function auth.uid() returns uuid language sql as $$select null::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select null::jsonb$$;
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text,owner uuid,owner_id text);
 create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
 grant usage on schema storage to service_role;
 grant select on storage.objects to service_role;
 alter default privileges in schema public grant all on tables to service_role;
 create publication supabase_realtime;`);
  for (const file of readdirSync('supabase/migrations')
    .filter((x) => x.endsWith('.sql'))
    .sort()) {
    step = file;
    await db.exec('begin;' + readFileSync('supabase/migrations/' + file, 'utf8') + '\ncommit;');
  }
  console.log('All migrations passed');
  step = 'provision';
  const owner = crypto.randomUUID(),
    campus = crypto.randomUUID(),
    other = crypto.randomUUID();
  const ns = 'school_' + campus.replaceAll('-', '');
  const setup = {
    name: 'Test Academy',
    address: 'Tema',
    district: 'Tema',
    region: 'Greater Accra',
    phone: '0240000000',
    email: 'test@example.org',
    contact: 'Test',
    classes: ['JHS 1'],
    term: 1,
    year: '2026/2027',
  };
  const sql = async (q, params = []) => (await db.query(q, params)).rows[0];
  const call = async (action, fields = {}) =>
    (
      await sql('select public.manage_aos_group($1,$2) r', [
        owner,
        JSON.stringify({ action, ...fields }),
      ])
    ).r;
  await sql("insert into auth.users(id,email) values($1,'owner@example.org')", [owner]);
  await sql("update public.profiles set active=true,role='Administrator' where id=$1", [owner]);
  // Reproduce Auth's two-step creation where the reserved email arrives before app metadata.
  const primaryRevision = () => sql('select revision from public.workspace_head where id');
  const originalRevision = await primaryRevision();
  for (const [email, portal] of [
    ['head@' + campus + '.schools.aoslms.invalid', 'school-v1'],
    ['owner@groups.aoslms.invalid', 'groups-v1'],
  ]) {
    const id = crypto.randomUUID();
    await sql('insert into auth.users(id,email) values($1,$2)', [id, email]);
    await sql('update auth.users set raw_app_meta_data=$1 where id=$2', [
      { aos_portal: portal },
      id,
    ]);
    assert.equal(await sql('select id from public.profiles where id=$1', [id]), undefined);
    assert.deepEqual(await primaryRevision(), originalRevision);
  }
  const primary = crypto.randomUUID();
  await sql("insert into auth.users(id,email) values($1,'head@users.aoslms.invalid')", [primary]);
  assert.equal((await sql('select id from public.profiles where id=$1', [primary])).id, primary);
  await db.exec('set role service_role');
  await call('create', { name: 'Test group' });
  await call('register', { campus, setup, project: 'a'.repeat(20) });
  await call('register', {
    campus: other,
    setup: { ...setup, name: 'Other' },
    project: 'b'.repeat(20),
  });
  const initial = await sql('select * from ' + ns + '.school_workspace');
  assert.equal(initial.document.settings.publicSite.brandName, setup.name);
  console.log('Hosted school provisioned');
  step = 'auth';
  const uid = crypto.randomUUID();
  await db.exec('reset role');
  await sql('insert into auth.users(id,raw_app_meta_data) values($1,$2)', [
    uid,
    { aos_portal: 'school-v1' },
  ]);
  await db.exec('set role service_role');
  assert.equal((await sql('select count(*)::int n from public.profiles where id=$1', [uid])).n, 0);
  const admin = {
    username: 'school.admin',
    role: 'Administrator',
    full_name: 'Test Admin',
    active: true,
    email: 'test@example.com',
  };
  await sql('select public.campus_account($1,$2,$3,$4,true)', [campus, owner, uid, admin]);
  const query = async (cmd, id = campus) =>
    (await sql('select public.campus_query($1,$2,$3) r', [id, uid, cmd])).r;
  const rpc = (fn, args) => query({ op: 'rpc', fn, args });
  const snap = () => rpc('read_workspace_snapshot_json', { known_revision: null });
  const read = { op: 'select', table_name: 'profiles', filters: [{ key: 'id', val: uid }] };
  assert.equal((await query(read))[0].role, 'Administrator');
  await assert.rejects(query(read, other), { code: '42501' });
  assert.equal(await rpc('reserve_api_request', { actor: uid, endpoint: 'workspace' }), true);
  let data = await snap();
  assert.equal(data.document.settings.name, setup.name);
  console.log('Account and snapshot passed', data.revision);
  step = 'proprietor sync';
  const pupil = crypto.randomUUID(),
    rec = {
      pupils: [{ id: pupil, name: 'Demo pupil', room: 'JHS 1', admission: 'X001' }],
      register: { [pupil + '|1|2026-01-05']: 'Present' },
      marks: { [pupil + '|1|Science']: 80 },
    };
  const open = () => call('open', { campus });
  await call('save', { campus, revision: (await open()).revision, records: rec });
  data = await snap();
  assert.equal(data.document.students[0].id, pupil);
  {
    const schedule = {
      id: crypto.randomUUID(),
      studentId: pupil,
      classId: 'JHS 1',
      subject: 'Science',
      document: {
        kind: 'decision',
        skillId: 'heat',
        purpose: 'Baseline',
        route: 'Baseline check',
        ownerId: uid,
        term: setup.term,
        year: setup.year,
        start: '2026-01-05',
        review: '2026-01-12',
        reason: 'New enrolment',
      },
    };
    const decide = (entry, operation = crypto.randomUUID()) =>
      rpc('save_recovery_evidence', { actor: uid, operation, entry, reason: null });
    const operation = crypto.randomUUID();
    const first = await decide(schedule, operation);
    assert.deepEqual(await decide(schedule, operation), first);
    const second = { ...schedule, id: crypto.randomUUID() };
    await assert.rejects(decide(second), { code: 'PT409' });
    await decide({ ...second, document: { ...schedule.document, previousId: schedule.id } });
    await assert.rejects(decide({ ...schedule, updatedAt: first.updated_at }), { code: 'PT409' });
    await assert.rejects(
      decide({
        ...second,
        id: crypto.randomUUID(),
        document: { ...schedule.document, purpose: 'Gap', evidenceAt: '2026-01-01T10:00:00Z' },
      }),
      { code: 'PT409' },
    );
    const result = { date: '2026-01-05', recordedAt: '2026-01-05T10:00:00Z', correct: 1, total: 5 };
    await decide({
      ...schedule,
      id: crypto.randomUUID(),
      document: { kind: 'check', skillId: 'heat', result },
    });
    await decide({
      ...schedule,
      id: crypto.randomUUID(),
      document: {
        ...schedule.document,
        purpose: 'Gap',
        route: 'Small group',
        evidenceAt: result.recordedAt,
      },
    });
    const attemptId = crypto.randomUUID();
    const mock = (questions, minute) =>
      decide({
        ...schedule,
        id: crypto.randomUUID(),
        document: {
          kind: 'check',
          skillId: 'other',
          result: {
            ...result,
            recordedAt: '2026-01-05T10:0' + minute + ':00Z',
            total: questions.length,
            mapping: {
              activity: 'BECE mock',
              attemptId,
              questions,
              title: 'Science',
              criterion: 'Particles',
            },
          },
        },
      });
    await mock([1, 3], 1);
    await assert.rejects(mock([3, 5], 2), { code: 'PT409' });
    const support = {
      ...schedule,
      id: crypto.randomUUID(),
      document: {
        kind: 'support',
        skillId: 'heat',
        ownerId: uid,
        reviewedBy: admin.full_name,
        lesson: 'Teach heat transfer',
        reviewedOn: '2026-01-05',
        teachOn: '2026-01-05',
        reassessOn: '2026-01-12',
        retainOn: '2026-02-02',
        baseline: { ...result, source: 'Diagnostic', studentId: pupil, skillId: 'heat' },
      },
    };
    const accepted = await decide(support);
    const move = {
      by: uid,
      reason: 'Learner absent',
      stage: 'Teach',
      on: '2026-01-05',
      from: '2026-01-05',
      to: '2026-01-06',
    };
    const update = {
      ...support,
      updatedAt: accepted.updated_at,
      document: { ...support.document, teachOn: move.to, reassessOn: '2026-01-13', moves: [move] },
    };
    await assert.rejects(
      decide({ ...update, document: { ...update.document, deliveredOn: move.to } }),
      { code: 'PT409' },
    );
    await assert.rejects(
      decide({ ...update, document: { ...update.document, moves: [{ ...move, by: owner }] } }),
      { code: 'PT409' },
    );
    const moved = await decide(update);
    assert.equal(moved.document.moves[0].reason, 'Learner absent');
    assert.equal(moved.document.reassessment, undefined);
    await assert.rejects(decide(update), { code: 'PT409' });
    const relocate = async (room, history) =>
      sql(
        'update ' +
          ns +
          ".workspace_entries set value=value||jsonb_build_object('classId',$1::text,'classHistory',$2::jsonb) where section='students' and value->>'id'=$3",
        [room, JSON.stringify(history), pupil],
      );
    const carried = {
      ...update,
      updatedAt: moved.updated_at,
      classId: 'JHS 2',
      document: { ...update.document, deliveredOn: move.to },
    };
    await assert.rejects(decide(carried), { code: 'PT409' });
    await relocate('JHS 2', [{ from: 'JHS 1', date: '2026-01-06', year: setup.year, term: 1 }]);
    await assert.rejects(decide({ ...carried, classId: 'JHS 1' }), { code: 'PT409' });
    const continuing = await decide(carried);
    assert.equal(continuing.class_id, 'JHS 1');
    assert.equal(continuing.document.deliveredOn, move.to);
    const assigned = await decide({
      ...schedule,
      id: crypto.randomUUID(),
      classId: 'JHS 2',
      document: {
        ...schedule.document,
        purpose: 'Handover',
        route: 'Transfer support',
        evidenceAt: result.recordedAt,
      },
    });
    assert.equal(assigned.document.purpose, 'Handover');
    await assert.rejects(
      decide({
        ...carried,
        updatedAt: continuing.updated_at,
        document: {
          ...continuing.document,
          lesson: 'Replace archived lesson',
          reassessment: { ...result, date: '2026-01-15' },
        },
      }),
      { code: 'PT409' },
    );
    await relocate('JHS 1', []);
    await assert.rejects(
      decide({
        ...update,
        updatedAt: moved.updated_at,
        document: { ...update.document, retainOn: '2026-02-05' },
      }),
      { code: 'PT409' },
    );
  }
  assert.equal(data.document.attendance['2026-01-05|1|' + pupil], 'Present');
  step = 'LMS full document and editing';
  workspaceSchema.parse({ ...emptyState(), ...data.document });
  const modified = structuredClone(data.document);
  modified.students[0].guardian = 'Test family';
  modified.students[0].name = 'Corrected pupil';
  modified.settings.publicSite.brandName = 'New brand';
  const delta = workspaceRecordDelta(data.document, modified);
  await rpc('commit_workspace_delta', {
    actor: uid,
    delta,
    expected_revision: data.revision,
    event: 'School test',
    operation_id: crypto.randomUUID(),
  });
  step = 'linked criteria, missing work and corrections';
  const saveColumn = async (score, feedbackType = 'none') => {
    const before = await snap(),
      changed = structuredClone(before.document);
    changed.assignments = [
      {
        id: 'exam1',
        classId: 'JHS 1',
        title: 'Fractions test',
        subject: 'Mathematics',
        category: 'Class test',
        points: 5,
        due: '2026-01-10',
        description: 'One criterion',
        slots: [{ slotKey: 'Q4', title: 'Fractions', maxPoints: 5 }],
        skillLinks: { Q4: { subject: 'Mathematics', skillId: 'b7-math-fractions' } },
        slotScores: { [pupil]: { Q4: { score, maxPoints: 5, feedbackType } } },
      },
    ];
    await rpc('commit_workspace_delta', {
      actor: uid,
      delta: workspaceRecordDelta(before.document, changed),
      expected_revision: before.revision,
      event: 'Mark Q4',
      operation_id: crypto.randomUUID(),
    });
    return (
      await query({
        op: 'select',
        table_name: 'learning_support_plans',
        filters: [{ key: 'student_id', val: pupil }],
      })
    ).filter((p) => p.document.result?.mapping?.assignmentId === 'exam1');
  };
  assert.equal((await saveColumn(null, 'absent')).length, 0);
  const [zero] = await saveColumn(0);
  assert.equal(zero?.document.result.correct, 0);
  const linked = await saveColumn(4);
  assert.equal(linked.length, 1);
  assert.equal(linked[0].id, zero.id);
  assert.equal(linked[0].document.result.correct, 4);
  assert.equal(linked[0].corrections[0].before.correct, 0);
  const criterion = linked[0].document.result;
  await rpc('save_recovery_evidence', {
    actor: uid,
    operation: crypto.randomUUID(),
    reason: null,
    entry: {
      id: crypto.randomUUID(),
      studentId: pupil,
      classId: 'JHS 1',
      subject: 'Mathematics',
      document: {
        kind: 'support',
        skillId: 'b7-math-fractions',
        ownerId: uid,
        reviewedBy: admin.full_name,
        lesson: 'Paper folding',
        reviewedOn: criterion.date,
        reassessOn: '2027-01-25',
        retainOn: '2027-02-15',
        baseline: {
          ...criterion,
          skillId: 'b7-math-fractions',
          source: criterion.mapping.activity,
          studentId: pupil,
        },
      },
    },
  });
  assert.equal((await saveColumn(null, 'not_submitted')).length, 0);
  const quick = await open();
  assert.equal(quick.records.pupils[0].name, 'Corrected pupil');
  assert.equal(
    (await sql('select public.campus_site($1) as site', [campus])).site.brandName,
    'New brand',
  );
  assert.equal(
    (await sql('select public.campus_site($1) as site', [other])).site.brandName,
    'Other',
  );
  await call('save', { campus, revision: quick.revision, records: rec });
  data = await snap();
  assert.equal(data.document.students[0].guardian, 'Test family');
  step = 'patch and replay';
  const patch = async (cmd) =>
    (await sql('select public.patch_campus_register($1,$2) r', [owner, cmd])).r;
  const day = pupil + '|1|2026-01-05';
  const message = {
    campus,
    term: 1,
    year: setup.year,
    room: 'JHS 1',
    operation: crypto.randomUUID(),
    edits: [{ section: 'register', key: day, before: 'Present', after: 'Late' }],
  };
  const first = await patch(message);
  assert.deepEqual(first.conflicts, []);
  assert.deepEqual(await patch(message), first);
  await assert.rejects(patch({ ...message, room: 'Other' }), { code: 'PT409' });
  const collision = await patch({
    ...message,
    operation: crypto.randomUUID(),
    edits: [
      { ...message.edits[0], after: 'Absent' },
      { section: 'marks', key: pupil + '|1|Science', before: 80, after: 0 },
      { section: 'register', key: pupil + '|1|2026-01-06', before: null, after: 'Present' },
    ],
  });
  assert.deepEqual(collision.conflicts, ['register:' + day]);
  assert.equal((await open()).records.marks[pupil + '|1|Science'], 0);
  data = await snap();
  assert.equal(data.document.attendance['2026-01-05|1|' + pupil], 'Late');
  assert.equal(data.document.attendance['2026-01-06|1|' + pupil], 'Present');
  assert.equal(data.document.students[0].guardian, 'Test family');
  console.log('Patch, conflict, replay and unrelated changes passed');
  step = 'LMS resources, academic history and filters';
  const insert = await query({
    table_name: 'learning_hub_lessons',
    op: 'insert',
    values: { document: { title: 'Algebra' }, created_by: uid },
  });
  assert.equal(insert[0].document.title, 'Algebra');
  const rows = await query({
    table_name: 'workspace_entries',
    op: 'select',
    filters: [
      { key: 'section', val: 'students' },
      { key: 'value->>id', val: pupil },
    ],
  });
  assert.equal(rows.length, 1);
  await rpc('hub_activity_summary', { pupil_ids: [pupil], lesson_ids: [], assignment_ids: [] });
  await rpc('learner_grade_sources', { actor: uid, pupil });
  await assert.rejects(rpc('reserve_api_request', { actor: owner, endpoint: 'workspace' }), {
    code: '42501',
  });
  step = 'close';
  await rpc('close_academic_year', {
    actor: uid,
    current_year_label: setup.year,
    next_year_label: '2027/2028',
    expected_revision: data.revision,
    vacation_date: '2027-07-10',
    reopening_date: '2027-09-10',
  });
  assert.equal((await open()).setup.year, '2027/2028');
  assert.equal((await open()).records.pupils[0].admission, 'X001');
  assert.deepEqual((await open()).records.marks, {});
  assert.equal((await snap()).document.students.length, 1);
  console.log('Two-way register and annual archive passed');
  assert.equal(
    (await query({ op: 'select', table_name: 'academic_year_archives' }))[0].document.students[0]
      .id,
    pupil,
  );
  await call('toggle', { campus, active: false, revision: (await open()).revision });
  await assert.rejects(snap(), { code: '42501' });
  assert.equal((await sql('select public.campus_site($1) as site', [campus])).site, null);
  console.log('Scoped LMS edits, hub, site, archive, pause and isolation passed');
  step = 'Backup scheduler';
  await db.exec('reset role; select private.backup_tick();');
  assert.equal(
    (
      await sql(
        "select count(*)::int n from private.recovery_points where verified is not null and reason='Daily'",
      )
    ).n,
    1,
  );
  await db.exec('set role service_role');
  assert.equal(
    (await sql('select public.school_backup_health($1) as health', [campus])).health.version,
    2,
  );
  await assert.rejects(sql("select private.take_school_backup($1,'operator')", [campus]), {
    code: '42501',
  });
  step = 'Restore rehearsal';
  await db.exec('reset role');
  const point = (
    await sql(
      "select id from private.recovery_points where school=$1 and reason='Before rollover'",
      [campus],
    )
  ).id;
  const sibling = await sql('select revision,records from public.aos_campuses where id=$1', [
    other,
  ]);
  await assert.rejects(sql('select private.stage_school_backup($1,$2)', [other, point]));
  await sql('select private.stage_school_backup($1,$2)', [campus, point]);
  const paused = (await sql('select revision from public.aos_campuses where id=$1', [campus]))
    .revision;
  await sql('select private.restore_school($1,$2,$3)', [campus, point, paused]);
  assert.deepEqual(
    await sql('select revision,records from public.aos_campuses where id=$1', [other]),
    sibling,
  );
  const restored = await sql('select document from ' + ns + '.school_workspace');
  assert.equal(restored.document.settings.year, setup.year);
  assert.equal(restored.document.attendance['2026-01-05|1|' + pupil], 'Late');
  assert.equal((await sql('select count(*)::int n from ' + ns + '.learning_hub_lessons')).n, 1);
  console.log('Restored school, access checks and sibling isolation passed');
  step = 'incremental enrolment';
  await db.exec('set role service_role');
  await call('toggle', { campus, active: true, revision: Number(paused) + 1 });
  const entrant = {
    id: crypto.randomUUID(),
    room: 'JHS 1',
    name: 'Another pupil',
    admission: 'X002',
  };
  const add = { section: 'pupils', key: entrant.id, before: null, after: entrant };
  const enrol = await patch({
    ...message,
    operation: crypto.randomUUID(),
    edits: [
      add,
      { section: 'register', key: entrant.id + '|1|2026-01-05', before: null, after: 'Present' },
    ],
  });
  assert.deepEqual(enrol.conflicts, []);
  assert.equal((await snap()).document.students[1].id, entrant.id);
  const collisionId = crypto.randomUUID();
  const duplicate = await patch({
    ...message,
    operation: crypto.randomUUID(),
    edits: [{ ...add, key: collisionId, after: { ...entrant, id: collisionId } }],
  });
  assert.deepEqual(duplicate.conflicts, ['pupils:' + collisionId]);
  assert.equal((await snap()).document.students.length, 2);
  console.log('Incremental enrolment and duplicate admission passed');
  step = 'teacher attendance with multiple admissions';
  const teacher = crypto.randomUUID();
  await db.exec('reset role');
  await sql('insert into auth.users(id,raw_app_meta_data) values($1,$2)', [
    teacher,
    { aos_portal: 'school-v1', aos_school: campus },
  ]);
  await db.exec('set role service_role');
  await sql('select public.campus_account($1,$2,$3,$4,false)', [
    campus,
    uid,
    teacher,
    {
      username: 'class.teacher',
      role: 'Teacher',
      full_name: 'Class teacher',
      classes: ['JHS 1'],
      email: 'teacher@example.org',
      active: true,
    },
  ]);
  const before = await open();
  const save = {
    op: 'rpc',
    fn: 'commit_workspace_maps_once',
    args: {
      actor: teacher,
      expected_revision: (await snap()).revision,
      operations: [{ id: crypto.randomUUID(), event: 'Mark attendance' }],
      changes: [
        { collection: 'attendance', id: '2026-01-06|1|' + pupil, after: 'Present' },
        { collection: 'attendance', id: '2026-01-06|1|' + entrant.id, after: 'Absent' },
      ],
    },
  };
  const mark = async (school) =>
    (await sql('select public.campus_query($1,$2,$3) r', [school, teacher, save])).r;
  await assert.rejects(mark(other), { code: '42501' });
  await mark(campus);
  assert.equal((await mark(campus)).alreadyApplied, true);
  const after = await open();
  assert.deepEqual(after.records.pupils, before.records.pupils);
  assert.deepEqual(after.records.marks, before.records.marks);
  assert.deepEqual(after.records.register, {
    ...before.records.register,
    [pupil + '|1|2026-01-06']: 'Present',
    [entrant.id + '|1|2026-01-06']: 'Absent',
  });
  const saved = (await snap()).document;
  assert.equal(saved.attendance['2026-01-06|1|' + entrant.id], 'Absent');
  assert.equal(saved.conduct[entrant.id + '|1'].attendanceTotal, '2');
  assert.equal(saved.conduct[entrant.id + '|1'].attendanceAttended, '1');
  assert.equal(saved.conduct[pupil + '|1'].attendanceAttended, '2');
  console.log('Teacher attendance, totals, replay and school isolation passed');
  step = 'hosted workspace access and class register';
  const attendance = async (cmd, id = campus) =>
    (await sql('select public.campus_attendance($1,$2,$3) r', [id, teacher, cmd])).r;
  const snapshot = async (actor, cmd = {}) =>
    (await sql('select public.campus_snapshot($1,$2,$3) r', [campus, actor, cmd])).r;
  const access = async (id) =>
    (await sql('select public.campus_workspace_access($1,$2) r', [id, teacher])).r;
  assert.equal((await access(campus)).allowed, true);
  await assert.rejects(access(other), { code: '42501' });
  await assert.rejects(snapshot(owner), { code: '42501' });
  const firstRead = await snapshot(uid);
  assert.deepEqual(firstRead.document, saved);
  assert.ok(firstRead.audit.length > 0);
  assert.equal((await snapshot(teacher)).audit, null);
  assert.deepEqual(await snapshot(uid, { known_revision: firstRead.revision }), {
    unchanged: true,
    revision: firstRead.revision,
  });
  const key = '2026-01-06|1|' + entrant.id;
  const correction = {
    action: 'save',
    revision: firstRead.revision,
    changes: [{ collection: 'attendance', id: key, after: 'Late' }],
    operations: [{ id: crypto.randomUUID() }],
  };
  await assert.rejects(attendance(correction, other), { code: '42501' });
  const corrected = await attendance(correction);
  assert.equal(corrected.conduct[entrant.id + '|1'].attendanceAttended, '2');
  assert.equal((await attendance(correction)).alreadyApplied, true);
  await assert.rejects(attendance({ ...correction, operations: [{ id: crypto.randomUUID() }] }), {
    code: 'PT409',
  });
  const context = await attendance({
    action: 'context',
    operations: [correction.operations[0].id],
    keys: [key],
  });
  assert.deepEqual(context.document.attendance, { [key]: 'Late' });
  assert.equal(context.receipts.length, 1);
  assert.equal(context.profiles[0].id, teacher);
  const newDay = {
    ...correction,
    changes: [{ collection: 'attendance', id: '2026-01-07|1|' + pupil, after: 'Present' }],
    operations: [{ id: crypto.randomUUID() }],
    revision: corrected.revision,
  };
  const added = await attendance(newDay);
  assert.equal(added.conduct[entrant.id + '|1'].attendanceTotal, '3');
  assert.equal(added.conduct[entrant.id + '|1'].attendanceRecorded, '2');
  assert.equal(added.conduct[pupil + '|1'].attendanceAttended, '3');
  assert.equal((await open()).records.register[entrant.id + '|1|2026-01-06'], 'Late');
  assert.equal((await open()).records.register[pupil + '|1|2026-01-07'], 'Present');
  assert.deepEqual((await open()).records.pupils, before.records.pupils);
  assert.deepEqual((await open()).records.marks, before.records.marks);
  const pending = {
    ...newDay,
    revision: added.revision,
    operations: [{ id: crypto.randomUUID() }],
  };
  assert.equal(
    await attendance({ ...pending, changes: [{ collection: 'attendance', id: key }] }),
    null,
  );
  await assert.rejects(
    attendance({
      ...pending,
      changes: [{ collection: 'attendance', id: '2026-01-10|1|' + pupil, after: 'Late' }],
    }),
    { code: '23514' },
  );
  assert.equal((await snap()).revision, added.revision);
  assert.equal(
    (await attendance({ action: 'context', operations: [pending.operations[0].id], keys: [key] }))
      .receipts.length,
    0,
  );
  const updated = await snap();
  assert.deepEqual((await snapshot(uid)).document, updated.document);
  const poll = { known_revision: firstRead.revision, registerDelta: true };
  const refresh = await snapshot(uid, poll);
  assert.equal(refresh.baseRevision, firstRead.revision);
  assert.equal(refresh.revision, added.revision);
  assert.deepEqual(
    { ...firstRead.document.attendance, ...refresh.registerDelta.attendance },
    updated.document.attendance,
  );
  assert.deepEqual(
    { ...firstRead.document.conduct, ...refresh.registerDelta.conduct },
    updated.document.conduct,
  );
  assert.ok(refresh.registerDelta.logs.length > 0);
  assert.equal((await snapshot(teacher, poll)).registerDelta, undefined);
  assert.equal(
    (await snapshot(uid, { known_revision: firstRead.revision })).registerDelta,
    undefined,
  );
  const partial = await attendance({
    ...pending,
    changes: [{ collection: 'attendance', id: '2026-01-07|1|' + entrant.id, after: 'Absent' }],
  });
  assert.equal(partial.conduct[entrant.id + '|1'].attendanceTotal, '3');
  assert.equal(partial.conduct[entrant.id + '|1'].attendanceRecorded, '3');
  assert.equal(partial.conduct[entrant.id + '|1'].attendanceAttended, '2');
  assert.equal((await snapshot(uid, poll)).registerDelta, undefined);
  const one = await snapshot(uid, { ...poll, known_revision: added.revision });
  assert.deepEqual(one.registerDelta.attendance, { ['2026-01-07|1|' + entrant.id]: 'Absent' });
  assert.deepEqual(
    await sql('select revision,records from public.aos_campuses where id=$1', [other]),
    sibling,
  );
  console.log('Class register, retry, rollback, snapshot parity and sibling isolation passed');
  step = 'school maintenance';
  const { testMaintenance } = await import('./test-school-maintenance.mjs');
  await testMaintenance({
    db,
    sql,
    campus,
    other,
    ns,
    uid,
    teacher,
    owner,
    setup,
    snap,
    open,
    patch,
    message,
    sibling,
  });
} catch (e) {
  console.error(step, e.message, e.detail, e.where, e.hint, e.internalQuery);
  process.exitCode = 1;
} finally {
  await db.close();
}
