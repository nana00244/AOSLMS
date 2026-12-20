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
  // campus test
} catch (e) {
  console.error(step, e.message, e.detail, e.where, e.hint, e.internalQuery);
  process.exitCode = 1;
} finally {
  await db.close();
}
