// Disposable in-memory PostgreSQL only. Never connects to Supabase or reads credentials.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

const students = 1000;
const teachers = 40;
const db = new PGlite();
const sql = (name) =>
  readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');
const timings = {};
const measure = async (name, work, count = 1) => {
  const samples = [];
  for (let i = 0; i < count; i++) {
    const start = performance.now();
    await work(i);
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  timings[name] = {
    operations: count,
    totalMs: Math.round(samples.reduce((a, b) => a + b, 0)),
    medianMs: Math.round(samples[Math.floor(samples.length / 2)]),
    p95Ms: Math.round(samples[Math.ceil(samples.length * 0.95) - 1]),
  };
  console.log(name, timings[name]);
};
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema private;
    create table public.profiles(id uuid primary key, role text, active boolean, full_name text,
      classes jsonb default '[]', class_allowed_subjects jsonb default '{}');
    create table public.workspace_head(id boolean primary key default true check(id),
      revision bigint not null default 0, document jsonb not null, updated_at timestamptz default now());
    create table public.workspace_entries(section text, entry_key text, ordinal bigint, value jsonb,
      primary key(section,entry_key));
    create table public.workspace_save_receipts(actor uuid, operation_id uuid, revision bigint,
      created_at timestamptz default now(), primary key(actor,operation_id));
    create table public.audit_log(id bigserial primary key, actor_id uuid, action text, entity text);
    insert into public.profiles(id, role,active,full_name)
      select ('00000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid, 'Teacher',true,'Synthetic teacher '||n
      from generate_series(1,${teachers}) n;
    insert into public.workspace_head(document) values('{"students":[],"grades":{},"attendance":{},"conduct":{},"settings":{},"classes":[]}');
    insert into public.workspace_entries select 'students','i:S'||n||':1',n,
      jsonb_build_object('id','S'||n,'name','Synthetic pupil '||n,'classId','Class '||((n-1)/25+1),'status','Active')
      from generate_series(1,${students}) n;
    insert into public.workspace_entries values('settings','o:term',0,'1');
    insert into public.workspace_entries select 'classes','p:'||n,n,to_jsonb('Class '||n) from generate_series(1,40) n;
    insert into public.workspace_entries select 'grades','o:S'||n||'|Mathematics|1|'||a,0,
      jsonb_build_object('score',n%90,'max',100) from generate_series(1,${students}) n cross join generate_series(1,9) a;
    insert into public.workspace_entries select 'attendance','o:'||day::date||'|1|S'||n,0,'"Present"'
      from generate_series(1,${students}) n cross join
      (select day from generate_series('2026-09-01'::timestamp,'2026-11-23',interval '1 day') day
       where extract(isodow from day) between 1 and 5 limit 60) days;
  `);
  await db.exec(sql('20261015084704_targeted_workspace_saves.sql'));
  await db.exec(sql('20261016081241_workspace_json_snapshot.sql'));
  await db.exec(sql('20261016213625_scoped_workspace_save_context.sql'));
  const weekdays = sql('20261017144856_weekday_attendance.sql');
  await db.exec(
    weekdays.slice(weekdays.indexOf('create function'), weekdays.indexOf('-- Restricted rollback')),
  );
  const reports = sql('20261203222626_register_report_attendance_totals.sql');
  await db.exec(
    reports.slice(
      reports.indexOf('create function private.refresh_report_attendance'),
      reports.indexOf('-- Correct every existing report'),
    ),
  );
  await db.exec('analyze');
  const dataset = (
    await db.query(
      'select section,count(*)::int records from workspace_entries group by section order by section',
    )
  ).rows;
  await measure(
    'fullSnapshot',
    async () => {
      const result = (
        await db.query('select public.read_workspace_snapshot_json(null) as snapshot')
      ).rows[0].snapshot;
      assert.equal(result.document.students.length, students);
    },
    5,
  );
  await measure(
    'unchangedSnapshot',
    async () => {
      const result = (await db.query('select public.read_workspace_snapshot_json(0) as snapshot'))
        .rows[0].snapshot;
      assert.equal(result.unchanged, true);
    },
    teachers,
  );
  const changesFor = (teacher) =>
    Array.from({ length: 25 }, (_, i) => ({
      collection: 'grades',
      id: `S${teacher * 25 + i + 1}|Mathematics|1|1`,
      after: { score: 77, max: 100 },
    }));
  await measure(
    'targetedSaveContext',
    async (i) => {
      const context = (
        await db.query('select public.read_workspace_save_context($1) as context', [changesFor(i)])
      ).rows[0].context;
      assert.equal(Object.keys(context.document.grades).length, 25);
    },
    teachers,
  );
  let revision = 0;
  const saveMarks = async (i) => {
    const actor = `00000000-0000-4000-8000-${String((i % teachers) + 1).padStart(12, '0')}`;
    const changes = changesFor(i % teachers).map((change) => ({
      ...change,
      after: { score: revision % 100, max: 100 },
    }));
    const result = (
      await db.query('select public.commit_workspace_maps_once($1,$2,$3,$4) as saved', [
        revision,
        changes,
        actor,
        [{ id: randomUUID(), event: 'Synthetic benchmark' }],
      ])
    ).rows[0].saved;
    revision = Number(result.revision);
  };
  await measure(
    'grouped25MarksWithReportTrigger',
    async (i) => {
      await saveMarks(i);
    },
    5,
  );
  // This fixture exercises the map writer; the full database regression checks
  // all three real writer functions and exact row/ACL preservation on install.
  await db.exec(
    sql('20261204143128_stop_workspace_conflict_retry_storm.sql')
      .replace("    'public.commit_workspace(bigint,jsonb,uuid,text)',", '')
      .replace("    'public.commit_workspace_delta(bigint,jsonb,uuid,text,uuid)',", ''),
  );
  await db.exec(sql('20261204143133_skip_unrelated_report_attendance_recalculation.sql'));
  await measure('grouped25MarksAfterOptimization', saveMarks, teachers);
  // Concurrent callers are queued by PGlite: this verifies stale-revision handling,
  // not hosted parallel throughput. Never run this workload against production.
  const stale = await Promise.allSettled(
    Array.from({ length: teachers }, (_, i) =>
      db.query('select public.commit_workspace_maps_once($1,$2,$3,$4) as saved', [
        revision,
        changesFor(i),
        `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
        [{ id: randomUUID(), event: 'Synthetic contention' }],
      ]),
    ),
  );
  assert.equal(stale.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(stale.filter((result) => result.status === 'rejected').length, teachers - 1);
  const errors = [
    ...new Set(
      stale.filter((result) => result.status === 'rejected').map((result) => result.reason.code),
    ),
  ];
  assert.deepEqual(errors, ['PT409']);
  const report = {
    synthetic: true,
    database: 'in-memory PGlite',
    students,
    teachers,
    dataset,
    timings,
    simultaneousStaleWriters: {
      attempts: teachers,
      accepted: 1,
      rejected: teachers - 1,
      codes: errors,
    },
    limits:
      'No network, Supabase Auth, Edge runtime, physical disk IO, CPU contention, or hosted burst-budget measurement. PGlite serializes SQL. These timings are local regression evidence, not a production capacity forecast.',
  };
  mkdirSync(new URL('../.temp/disk-io-2026-12-04/', import.meta.url), { recursive: true });
  writeFileSync(
    new URL('../.temp/disk-io-2026-12-04/school-load.json', import.meta.url),
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await db.close();
}
