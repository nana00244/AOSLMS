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
 create table public.workspace_head(id boolean primary key,revision bigint);
 insert into public.workspace_head values(true,13);
 create table public.workspace_entries(section text,entry_key text,value jsonb);
 insert into public.workspace_entries values('settings','o:year','"2026/2027"');
 grant select on public.profiles,public.workspace_entries to service_role;
 grant select,update on public.workspace_head to service_role;`);
  await db.exec(readFileSync('supabase/migrations/20261213221449_ghana_reporting.sql', 'utf8'));
  const payload = { assets: [{ item: 'Classrooms', usable: '4' }] };
  const write = async (version, body = payload, actor = admin, hash = null) =>
    (
      await db.query("select public.save_ghana_report($1,'2026/2027',$2,$3,$4,false) result", [
        actor,
        JSON.stringify(body),
        version,
        hash,
      ])
    ).rows[0].result;
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    await assert.rejects(write(0), /permission denied/);
    for (const table of ['drafts', 'history'])
      await assert.rejects(
        db.query('select * from public.ghana_reporting_' + table),
        /permission denied/,
      );
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  await assert.rejects(write(0, payload, teacher), /Administrator required/);
  assert.equal((await write(0)).version, 1);
  assert.equal((await write(0)).version, 1);
  await assert.rejects(write(0, { assets: [] }), /Another device/);
  assert.equal((await write(1, { assets: [] })).version, 2);
  const report = {
    context: { year: '2026/2027', term: 1, asOf: '2026-12-12' },
    pack: 'Inventories',
    sheets: [{ rows: [[4]] }],
  };
  const save = (revision) => write(revision, report, admin, 'a'.repeat(64));
  await assert.rejects(save(12), /Workspace changed/);
  const { id } = await save(13);
  assert.ok(id);
  assert.equal((await save(13)).id, id);
  await assert.rejects(db.exec('delete from public.ghana_reporting_history'), /permission denied/);
  await assert.rejects(
    db.exec('update public.ghana_reporting_history set reviewed=true'),
    /permission denied/,
  );
  await db.exec(
    `reset role; update public.workspace_entries set value='"2027/2028"'; set role service_role;`,
  );
  await assert.rejects(write(2), /Year changed/);
  assert.deepEqual((await db.query('select snapshot from public.ghana_reporting_history')).rows, [
    { snapshot: report },
  ]);
  console.log(
    'PASS: role isolation, optimistic locking, replay, immutable history and year rollover',
  );
} finally {
  await db.close();
}
