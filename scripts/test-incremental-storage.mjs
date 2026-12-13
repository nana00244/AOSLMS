import { workspaceRecordDelta } from '../src/workspaceDelta.ts';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// Real PostgreSQL semantics with synthetic records only; no cloud credentials.
const db = new PGlite();
const actor = '00000000-0000-4000-8000-000000000001';
const operation = '00000000-0000-4000-8000-000000000002';
const original = {
  version: 1,
  students: [
    { id: 'a', photo: 'photo'.repeat(20000) },
    { id: 'b', photo: 'other'.repeat(20000) },
  ],
  settings: { name: 'School', crest: 'crest'.repeat(10000) },
  grades: { a: 8 },
  verified: ['one', 'one'],
  emptyArray: [],
  emptyObject: {},
  nil: null,
  scalar: 'value',
  duplicateIds: [{ id: 'same', value: 1 }, { id: 'same', value: 2 }, { noId: true }],
};
const sql = (name) =>
  readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema private; create schema auth;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create type public.app_role as enum ('Administrator','Student');
    create table public.profiles(id uuid primary key, role public.app_role,active boolean,
      classes jsonb default '[]',class_allowed_subjects jsonb default '{}',student_id text,updated_at timestamptz);
    create table public.audit_log(id bigserial primary key,actor_id uuid,action text,entity text);
    create table public.school_workspace(id boolean primary key default true check(id),revision bigint default 0,
      document jsonb not null,updated_at timestamptz default now());
    alter table public.school_workspace enable row level security;
    revoke all on public.school_workspace from public,anon,authenticated;
    grant all on public.school_workspace to service_role;
    insert into public.profiles(id,role,active) values('${actor}','Administrator',true);
  `);
  await db.query('insert into public.school_workspace(document) values($1)', [original]);
  await db.exec(sql('20261012090325_durable_workspace_saves.sql'));
  // Preserve and exercise the actual realtime publication trigger, without a replication server.
  await db.exec(
    sql('20261012081234_assessment_upload_realtime.sql').replace(
      'alter publication supabase_realtime add table public.workspace_revisions;',
      '',
    ),
  );
  await db.exec(`create function private.profile_changed() returns trigger language plpgsql as $$
    begin update public.school_workspace set revision=revision+1 where id; return new; end; $$;
    create trigger profile_revision before insert or update on public.profiles
    for each row execute function private.profile_changed();`);
  await db.exec('begin');
  await db.exec(sql('20261013173811_incremental_workspace_storage.sql'));
  await db.exec(sql('20261013222536_bounded_workspace_query_memory.sql'));
  await db.exec(sql('20261015084704_targeted_workspace_saves.sql'));
  await db.exec(sql('20261016080249_workspace_record_deltas.sql'));
  await db.exec(sql('20261016081241_workspace_json_snapshot.sql'));
  await db.exec(`create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text);
    grant usage on schema storage to service_role;
    grant select on storage.objects to service_role;`);
  await db.exec(sql('20261016213411_private_student_photos.sql'));
  await db.exec(sql('20261016213625_scoped_workspace_save_context.sql'));
  await db.exec(sql('20261017054715_report_card_attitudes.sql'));
  await db.exec('commit');
  const snapshot = async () => (await db.query('select * from public.school_workspace')).rows[0];
  assert.deepEqual((await snapshot()).document, original, 'migration must be lossless');
  const tuples = async () =>
    (
      await db.query(
        'select section,entry_key,ctid::text tuple from public.workspace_entries order by 1,2',
      )
    ).rows;
  const before = await tuples();
  const replacement = structuredClone(original);
  replacement.grades.a = 9;
  const commit = async (state, revision, op = null) => {
    const delta = workspaceRecordDelta((await snapshot()).document, state);
    return (
      await db.query('select public.commit_workspace_delta($1,$2,$3,$4,$5) result', [
        revision,
        JSON.stringify(delta),
        actor,
        'Synthetic regression',
        op,
      ])
    ).rows[0].result.revision;
  };
  const revision = await commit(replacement, 0, operation);
  const after = await tuples();
  const changed = after.filter(
    (row) =>
      before.find((b) => b.section === row.section && b.entry_key === row.entry_key)?.tuple !==
      row.tuple,
  );
  assert.deepEqual(
    changed.map((r) => r.section),
    ['grades'],
    'one grade must not rewrite pictures',
  );
  assert.equal(await commit(replacement, 0, operation), revision, 'retry is idempotent');
  assert.equal((await db.query('select count(*)::int n from public.audit_log')).rows[0].n, 1);
  await assert.rejects(commit(original, 0), /Conflict/);
  assert.deepEqual(
    (await snapshot()).document,
    replacement,
    'stale save must leave records unchanged',
  );
  const unchanged = (
    await db.query('select public.read_workspace_snapshot_json($1) result', [revision])
  ).rows[0].result;
  assert.deepEqual(unchanged, { unchanged: true, revision });
  // Targeted commits retain per-operation receipts and never touch photograph tuples.
  const mapOperation = '00000000-0000-4000-8000-000000000003';
  const mapOperation2 = '00000000-0000-4000-8000-000000000004';
  const mapCommit = (rev, changes, operations) =>
    db
      .query('select public.commit_workspace_maps_once($1,$2,$3,$4) result', [
        rev,
        JSON.stringify(changes),
        actor,
        JSON.stringify(operations),
      ])
      .then((r) => r.rows[0].result);
  const mapBefore = await tuples();
  const ops = [
    { id: mapOperation, event: 'First' },
    { id: mapOperation2, event: 'Second' },
  ];
  const mapped = await mapCommit(revision, [{ collection: 'grades', id: 'a', after: 10 }], ops);
  assert.equal(mapped.alreadyApplied, false);
  assert.equal(
    (await mapCommit(revision, [], ops)).alreadyApplied,
    true,
    'lost-response retry is idempotent',
  );
  assert.equal(
    (await db.query('select count(*)::int n from public.audit_log')).rows[0].n,
    3,
    'one audit per original save, no duplicates',
  );
  const mapAfter = await tuples();
  assert.deepEqual(
    mapAfter
      .filter(
        (r) =>
          mapBefore.find((b) => b.section === r.section && b.entry_key === r.entry_key)?.tuple !==
          r.tuple,
      )
      .map((r) => r.section),
    ['grades'],
  );
  await assert.rejects(
    mapCommit(mapped.revision, [], [ops[0], { id: '00000000-0000-4000-8000-000000000005' }]),
    /Conflict/,
  );
  await assert.rejects(
    mapCommit(revision, [], [{ id: '00000000-0000-4000-8000-000000000005' }]),
    /Conflict/,
  );
  await assert.rejects(
    mapCommit(
      mapped.revision,
      [{ collection: 'students', id: 'a', after: {} }],
      [{ id: '00000000-0000-4000-8000-000000000005' }],
    ),
    /Invalid targeted/,
  );
  assert.equal((await snapshot()).document.grades.a, 10);
  replacement.grades.a = 10;
  replacement.students.reverse();
  replacement.students.unshift({ id: 'c', photo: 'new' });
  delete replacement.grades.a;
  delete replacement.duplicateIds;
  replacement.nil = { key: null };
  await commit(replacement, mapped.revision);
  assert.deepEqual(
    (await snapshot()).document,
    replacement,
    'reorder, insert, delete and type changes preserve JSON',
  );
  const current = await snapshot();
  await db.query(
    `insert into public.profiles(id,role,active,student_id) values($1,'Student',true,'c')`,
    [operation],
  );
  assert.equal(
    Number((await snapshot()).revision),
    Number(current.revision) + 1,
    'profile change invalidates snapshots',
  );
  replacement.students = replacement.students.filter((s) => s.id !== 'c');
  await commit(replacement, (await snapshot()).revision);
  const student = (
    await db.query('select active,student_id from public.profiles where id=$1', [operation])
  ).rows[0];
  assert.deepEqual(student, { active: false, student_id: null });
  assert.equal(
    (await db.query('select revision from public.workspace_revisions')).rows[0].revision,
    (await snapshot()).revision,
  );
  for (const role of ['anon', 'authenticated']) {
    for (const table of ['workspace_head', 'workspace_entries', 'school_workspace']) {
      assert.equal(
        (
          await db.query('select has_table_privilege($1,$2,$3) allowed', [
            role,
            'public.' + table,
            'SELECT',
          ])
        ).rows[0].allowed,
        false,
      );
    }
    for (const fn of [
      'split_workspace(jsonb)',
      'workspace_structure(jsonb)',
      'assemble_workspace(jsonb)',
      'read_workspace_snapshot(bigint)',
      'read_workspace_snapshot_json(bigint)',
      'read_workspace_save_context(jsonb)',
      'read_student_photo_context(jsonb)',
      'migrate_student_photo(text,text,text)',
      'commit_workspace(bigint,jsonb,uuid,text)',
      'commit_workspace_once(bigint,jsonb,uuid,text,uuid)',
      'commit_workspace_maps_once(bigint,jsonb,uuid,jsonb)',
      'commit_workspace_delta(bigint,jsonb,uuid,text,uuid)',
    ]) {
      assert.equal(
        (
          await db.query('select has_function_privilege($1,$2,$3) allowed', [
            role,
            'public.' + fn,
            'EXECUTE',
          ])
        ).rows[0].allowed,
        false,
      );
    }
  }
  await db.exec(`grant select,update on public.profiles to service_role;
    grant insert on public.audit_log to service_role;
    grant usage on sequence public.audit_log_id_seq to service_role;
    set role service_role;`);
  const liveShape = (await db.query('select public.read_workspace_snapshot_json(null) result'))
    .rows[0].result;
  assert.deepEqual(liveShape.document, replacement, 'service role reconstructs all records');
  replacement.settings.name = 'Updated school';
  await commit(replacement, liveShape.revision);
  assert.deepEqual(
    (await snapshot()).document,
    replacement,
    'service role can commit without extra privileges',
  );
  await db.exec('reset role');
  await db.exec(
    "insert into public.workspace_entries(section,entry_key,ordinal,value) values('grades','o:context-test',0,'10'),('grades','o:unrequested-test',0,'20')",
  );
  const context = (
    await db.query('select public.read_workspace_save_context($1) result', [
      JSON.stringify([{ collection: 'grades', id: 'context-test' }]),
    ])
  ).rows[0].result;
  assert.equal(
    context.document.students.some((s) => s.photo),
    false,
    'scoped reads omit photo payloads',
  );
  assert.deepEqual(
    Object.keys(context.document.grades),
    ['context-test'],
    'only requested map keys returned',
  );
  assert.equal(Object.hasOwn(context.document, 'assignments'), false);
  const photoRow = (
    await db.query(
      "select entry_key,value from public.workspace_entries where section='students' limit 1",
    )
  ).rows[0];
  const ref = 'photo:' + 'a'.repeat(64) + '.png';
  await assert.rejects(
    db.query('select public.migrate_student_photo($1,$2,$3)', [
      photoRow.entry_key,
      photoRow.value.photo,
      ref,
    ]),
    /Verified storage/,
  );
  await db.query('insert into storage.objects values($1,$2)', ['student-photos', ref.slice(6)]);
  assert.equal(
    (
      await db.query('select public.migrate_student_photo($1,$2,$3) ok', [
        photoRow.entry_key,
        'wrong before photo',
        ref,
      ])
    ).rows[0].ok,
    false,
  );
  assert.equal(
    (
      await db.query('select public.migrate_student_photo($1,$2,$3) ok', [
        photoRow.entry_key,
        photoRow.value.photo,
        ref,
      ])
    ).rows[0].ok,
    true,
  );
  const changedPhoto = (
    await db.query(
      "select value from public.workspace_entries where section='students' and entry_key=$1",
      [photoRow.entry_key],
    )
  ).rows[0].value;
  assert.deepEqual(
    changedPhoto,
    { ...photoRow.value, photo: ref },
    'photo migration preserves all student fields',
  );
  // Exercise the new JSON member using real PostgreSQL, without any live records.
  await db.query(
    "insert into public.workspace_entries(section,entry_key,ordinal,value) values('conduct','test|1',0,$1)",
    [{ attendanceTotal: '60' }],
  );
  await db.query(
    "update public.workspace_entries set value=$1 where section='conduct' and entry_key='test|1'",
    [{ attitudes: null, attendanceTotal: '60' }],
  );
  const { attitudeItems } = await import('../src/reportAttitudes.ts');
  const attitudes = Object.fromEntries(attitudeItems.map(({ key, options }) => [key, options[0]]));
  await db.query(
    "update public.workspace_entries set value=$1 where section='conduct' and entry_key='test|1'",
    [{ attitudes, attendanceTotal: '60' }],
  );
  assert.deepEqual(
    (
      await db.query(
        "select value->'attitudes' attitudes from public.workspace_entries where section='conduct' and entry_key='test|1'",
      )
    ).rows[0].attitudes,
    attitudes,
  );
  await db.exec('begin');
  await db.exec(
    "update public.workspace_entries set value='\"transaction sentinel\"' where section='grades'",
  );
  await assert.rejects(
    db.query(
      "update public.workspace_entries set value=$1 where section='conduct' and entry_key='test|1'",
      [{ attitudes: [] }],
    ),
    /report_attitudes_object/,
  );
  await db.exec('rollback');
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.workspace_entries where section='grades' and value='\"transaction sentinel\"'",
      )
    ).rows[0].n,
    0,
  );
  await db.exec('alter table public.workspace_entries drop constraint report_attitudes_object');
  assert.deepEqual(
    (
      await db.query(
        "select value->'attitudes' attitudes from public.workspace_entries where section='conduct' and entry_key='test|1'",
      )
    ).rows[0].attitudes,
    attitudes,
    'undo keeps saved data',
  );
  await db.query(
    "insert into public.workspace_entries(section,entry_key,ordinal,value) values('attendance','o:2026-10-16|1|weekday-test',0,$1),('attendance','o:2026-10-17|1|weekday-test',0,$1),('conduct','o:weekday-test|1',0,$2)",
    [
      JSON.stringify('Present'),
      {
        attendanceTotal: '2',
        attendanceAttended: '2',
        attitudes: { conduct: 'EXEMPLARY' },
        promotedTo: 'BS 2',
      },
    ],
  );
  await db.exec(sql('20261017144856_weekday_attendance.sql'));
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.workspace_entries where section='attendance' and entry_key='o:2026-10-17|1|weekday-test'",
      )
    ).rows[0].n,
    0,
  );
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from public.workspace_entries where section='attendance' and entry_key='o:2026-10-16|1|weekday-test'",
      )
    ).rows[0].n,
    1,
  );
  assert.deepEqual(
    (
      await db.query(
        "select value from public.workspace_entries where section='conduct' and entry_key='o:weekday-test|1'",
      )
    ).rows[0].value,
    { attitudes: { conduct: 'EXEMPLARY' }, promotedTo: 'BS 2' },
  );
  assert.equal(
    (await db.query('select count(*)::int n from private.weekend_attendance_recovery')).rows[0].n,
    2,
  );
  await assert.rejects(
    db.query(
      "insert into public.workspace_entries(section,entry_key,ordinal,value) values('attendance','o:2026-10-18|1|weekday-test',0,$1)",
      [JSON.stringify('Present')],
    ),
    /attendance_weekdays_only/,
  );
  await assert.rejects(
    db.query(
      "insert into public.workspace_entries(section,entry_key,ordinal,value) values('attendance','o:2026-02-30|1|weekday-test',0,$1)",
      [JSON.stringify('Present')],
    ),
    /attendance_weekdays_only/,
  );
  await db.exec('set role service_role');
  await db.query(
    "insert into public.workspace_entries(section,entry_key,ordinal,value) values('attendance','o:2026-10-19|1|weekday-test',0,$1)",
    [JSON.stringify('Present')],
  );
  await db.exec('reset role');
  // The performance migrations are DDL-only: even tuple identities, receipts,
  // report values and revision notifications must remain unchanged on install.
  await db.exec(sql('20261203222626_register_report_attendance_totals.sql'));
  const preservedRows = async () =>
    (
      await db.query(`select jsonb_build_object(
    'entries',(select jsonb_agg(to_jsonb(e) || jsonb_build_object('ctid',ctid::text) order by section,entry_key) from public.workspace_entries e),
    'head',(select jsonb_agg(to_jsonb(h)) from public.workspace_head h),
    'profiles',(select jsonb_agg(to_jsonb(p) order by id) from public.profiles p),
    'receipts',(select jsonb_agg(to_jsonb(r) order by actor,operation_id) from public.workspace_save_receipts r),
    'audit',(select jsonb_agg(to_jsonb(a) order by id) from public.audit_log a),
    'revisions',(select jsonb_agg(to_jsonb(r)) from public.workspace_revisions r)) as saved`)
    ).rows[0].saved;
  const permissions = async () =>
    (
      await db.query(`select oid::regprocedure::text signature,proacl::text,prosecdef,proconfig
    from pg_proc where oid in ('public.commit_workspace(bigint,jsonb,uuid,text)'::regprocedure,
    'public.commit_workspace_delta(bigint,jsonb,uuid,text,uuid)'::regprocedure,
    'public.commit_workspace_maps_once(bigint,jsonb,uuid,jsonb)'::regprocedure,
    'private.refresh_report_attendance()'::regprocedure) order by 1`)
    ).rows;
  const safeRows = await preservedRows();
  const safePermissions = await permissions();
  await db.exec(sql('20261204143128_stop_workspace_conflict_retry_storm.sql'));
  await db.exec(sql('20261204143133_skip_unrelated_report_attendance_recalculation.sql'));
  assert.deepEqual(await preservedRows(), safeRows, 'performance migration must not touch records');
  assert.deepEqual(await permissions(), safePermissions, 'ACLs, invoker and limits preserved');
  const conflict = (error) => error.code === 'PT409' && /Conflict/.test(error.message);
  await assert.rejects(
    db.query('select public.commit_workspace($1,$2,$3,$4)', [-1, {}, actor, 'Synthetic conflict']),
    conflict,
  );
  await assert.rejects(
    db.query('select public.commit_workspace_delta($1,$2,$3,$4,$5)', [
      -1,
      { upserts: [], removals: [], structure: {} },
      actor,
      'Synthetic conflict',
      null,
    ]),
    conflict,
  );
  await assert.rejects(
    db.query('select public.commit_workspace_maps_once($1,$2,$3,$4)', [
      -1,
      [],
      actor,
      [{ id: '00000000-0000-4000-8000-000000009991' }],
    ]),
    conflict,
  );
  assert.deepEqual(await preservedRows(), safeRows, 'rejected stale saves retain all records');
  const mapSave = async (changes, id) =>
    db.query('select public.commit_workspace_maps_once($1,$2,$3,$4)', [
      (await snapshot()).revision,
      changes,
      actor,
      [{ id, event: 'Synthetic regression' }],
    ]);
  const conductTuples = async () =>
    (
      await db.query(
        "select entry_key,ctid::text,value from public.workspace_entries where section='conduct' order by entry_key",
      )
    ).rows;
  const beforeGrade = await conductTuples();
  await mapSave(
    [{ collection: 'grades', id: 'a', after: 42 }],
    '00000000-0000-4000-8000-000000009992',
  );
  assert.deepEqual(await conductTuples(), beforeGrade, 'grade save must not rewrite report totals');
  assert.equal(
    (await db.query("select current_setting('aos.skip_report_attendance',true) flag")).rows[0]
      .flag || '',
    '',
    'flag is transaction-local',
  );
  await mapSave(
    [{ collection: 'attendance', id: '2026-10-20|1|a', after: 'Present' }],
    '00000000-0000-4000-8000-000000009993',
  );
  assert.equal((await snapshot()).document.conduct['a|1'].attendanceAttended, '1');
  await mapSave(
    [{ collection: 'attendance', id: '2026-10-20|1|a', after: 'Absent' }],
    '00000000-0000-4000-8000-000000009994',
  );
  assert.equal((await snapshot()).document.conduct['a|1'].attendanceAttended, '0');
  await mapSave(
    [{ collection: 'conduct', id: 'a|1', after: { attendanceAttended: '999' } }],
    '00000000-0000-4000-8000-000000009995',
  );
  assert.equal(
    (await snapshot()).document.conduct['a|1'].attendanceAttended,
    '0',
    'conduct edits still repair register totals',
  );
  console.log(
    'PASS: DDL preserves every row and ACL; PT409 on all stale saves; grade-only skip; attendance/conduct recalculation.',
  );
  console.log(
    'PASS: lossless migration; one-record writes; CAS; idempotency; array and map edits; profile revocation; realtime; private ACLs.',
  );
  {
    await db.exec(sql('20261213090000_academic_year_archives.sql'));
    const initial = await snapshot();
    const current = {
      ...initial.document,
      settings: { ...initial.document.settings, year: '2026/2027', term: 3 },
      payments: [
        { id: 'old', amount: 15 },
        { id: 'past', year: '2025/2026', amount: 3 },
      ],
      grades: { 'a|1|Mathematics': { sba: 0, exam: null, remark: 'review' } },
      remarks: { 'a|1': 'Good' },
      assignments: [{ id: 'a1', title: 'Test' }],
      submissions: [{ id: 'sub', assignmentId: 'a1' }],
    };
    await commit(current, initial.revision);
    const previous = await snapshot();
    const close = (rev, who, year) =>
      db.query(
        "select public.close_academic_year($1,$2,'2026/2027',$3,'2027-12-17','2028-01-10')",
        [rev, who, year],
      );
    await assert.rejects(close(previous.revision, operation, '2027/2028'), /active administrator/);
    await assert.rejects(close(previous.revision, actor, '2026/2027'), /next academic year/);
    await assert.rejects(close(-1, actor, '2027/2028'), conflict);
    assert.deepEqual(await snapshot(), previous);
    await db.exec('set role service_role');
    await close(previous.revision, actor, '2027/2028');
    await db.exec('reset role');
    const rolled = await snapshot();
    assert.equal(rolled.document.settings.year, '2027/2028');
    assert.equal(rolled.document.settings.term, 1);
    assert.ok(rolled.document.settings.academicCycleId);
    assert.deepEqual(rolled.document.grades, {});
    assert.deepEqual(rolled.document.attendance, {});
    assert.deepEqual(rolled.document.submissions, []);
    assert.deepEqual(rolled.document.assignments, []);
    assert.deepEqual(rolled.document.students, previous.document.students);
    assert.deepEqual(
      rolled.document.payments.map((p) => p.year),
      ['2026/2027', '2025/2026'],
    );
    await assert.rejects(close(previous.revision, actor, '2027/2028'), conflict);
    await commit(
      { ...rolled.document, grades: { 'a|1|Mathematics': { sba: 20, exam: 15, remark: '' } } },
      rolled.revision,
    );
    const archives = (await db.query('select document from public.academic_year_archives')).rows;
    assert.equal(archives.length, 1);
    const archivePhotos = async (id) =>
      (
        await db.query('select public.archived_student_photos($1,$2) refs', [
          id,
          JSON.stringify([previous.document.students[0].photo, 'not_a_photo']),
        ])
      ).rows[0].refs;
    assert.deepEqual(await archivePhotos(actor), [previous.document.students[0].photo]);
    assert.deepEqual(await archivePhotos(operation), []);
    for (const key of [
      'students',
      'settings',
      'assignments',
      'submissions',
      'grades',
      'remarks',
      'attendance',
      'verified',
      'conduct',
    ])
      assert.deepEqual(archives[0].document[key], previous.document[key]);
    await db.exec('set role authenticated');
    await assert.rejects(
      db.query('select * from public.academic_year_archives'),
      /permission denied/,
    );
    await db.exec('reset role');
    console.log(
      'PASS: administrator-only atomic year close, protected historical records and safe Term 1 key reuse.',
    );
  }
} catch (error) {
  console.error(error.message, error.where || '', error.detail || '');
  process.exitCode = 1;
} finally {
  await db.close();
}
