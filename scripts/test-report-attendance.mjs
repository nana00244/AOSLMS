import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { schoolDaysInMonth } from '../src/schoolDays.ts';

const db = new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema private; grant usage on schema private to service_role;
    create table public.workspace_head(id boolean primary key,revision bigint,document jsonb,updated_at timestamptz);
    create table public.workspace_entries(section text,entry_key text,ordinal bigint,value jsonb,primary key(section,entry_key));
    create table public.audit_log(actor_id uuid,action text,entity text);
    create table public.workspace_revisions(id boolean primary key,revision bigint);
    grant all on public.workspace_head,public.workspace_entries,public.workspace_revisions,public.audit_log to service_role;
    create function private.publish_revision() returns trigger language plpgsql as $$ begin
      update public.workspace_revisions set revision=new.revision where id; return new; end; $$;
    create trigger publish after update of revision on public.workspace_head for each row execute function private.publish_revision();
    create function private.is_weekday_attendance_key(k text) returns boolean language sql as $$
      select extract(isodow from substr(k,3,10)::date) between 1 and 5 $$;
    insert into public.workspace_head values(true,1,'{"students":[],"attendance":{},"conduct":{}}',now());
    insert into public.workspace_revisions values(true,1);`);
  const put = async (section, key, value) =>
    db.query(
      `insert into public.workspace_entries values($1,$2,0,$3)
    on conflict(section,entry_key) do update set value=excluded.value`,
      [section, key, JSON.stringify(value)],
    );
  await put('students', 'i:a:1', { id: 'a', classId: 'BS 1' });
  await put('students', 'i:b:1', { id: 'b', classId: 'BS 2' });
  await put('students', 'i:c:1', { id: 'c', classId: 'BS 1' });
  await put('settings', 'o:term', 1);
  await put('settings', 'o:year', '2026/2027');
  await put('conduct', 'o:a|1', {
    attendanceAttended: '21',
    attendanceTotal: '23',
    promotedTo: 'BS 2',
    attitudes: { conduct: 'EXEMPLARY' },
  });
  const limits = [14, 16, 14, 3];
  for (const [i, month] of ['2026-09', '2026-10', '2026-11', '2026-12'].entries()) {
    const days = schoolDaysInMonth(month).filter((d) => d >= '2026-09-08' && d <= '2026-12-03');
    for (const [n, day] of days.entries()) {
      await put('attendance', `o:${day}|1|b`, 'Present');
      if (n < limits[i]) await put('attendance', `o:${day}|1|a`, 'Present');
      else if (i === 0 && n < limits[i] + 2) await put('attendance', `o:${day}|1|a`, 'Absent');
    }
  }
  const checksum = async () =>
    (
      await db.query(
        "select md5(string_agg(entry_key||value::text,',' order by entry_key)) hash from public.workspace_entries where section='attendance'",
      )
    ).rows[0].hash;
  const originalHash = await checksum();
  await db.exec(
    readFileSync(
      new URL(
        '../supabase/migrations/20261203222626_register_report_attendance_totals.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  await db.exec(
    readFileSync(
      new URL('../supabase/migrations/20261219215053_class_register_sessions.sql', import.meta.url),
      'utf8',
    ),
  );
  const report = async (id = 'a') =>
    (
      await db.query(
        "select value from public.workspace_entries where section='conduct' and entry_key=$1",
        [`o:${id}|1`],
      )
    ).rows[0].value;
  assert.deepEqual(await report(), {
    attendanceAttended: '47',
    attendanceTotal: '49',
    attendanceRecorded: '49',
    attendanceSource: 'class-register',
    promotedTo: 'BS 2',
    attitudes: { conduct: 'EXEMPLARY' },
  });
  assert.equal(await checksum(), originalHash, 'backfill preserves all register marks');
  assert.equal((await report('b')).attendanceTotal, '63');
  assert.equal(
    (await db.query('select revision from public.workspace_revisions')).rows[0].revision,
    3,
  );
  const commit = async () =>
    db.exec('update public.workspace_head set revision=revision+1 where id');
  await db.exec('set role service_role');
  await put('attendance', 'o:2026-12-04|1|a', 'Present');
  await commit();
  assert.equal((await report()).attendanceAttended, '48');
  assert.equal((await report()).attendanceTotal, '50');
  assert.equal((await report('b')).attendanceTotal, '63', 'another class is unaffected');
  assert.equal(
    (await report('c')).attendanceTotal,
    '50',
    'classmate without marks has same sessions',
  );
  await put('attendance', 'o:2026-12-04|1|a', 'Absent');
  await commit();
  assert.equal((await report()).attendanceAttended, '47');
  await db.exec(
    "delete from public.workspace_entries where section='attendance' and entry_key='o:2026-12-04|1|a'",
  );
  await commit();
  assert.equal((await report()).attendanceTotal, '49', 'deleting last mark removes school day');
  await put('conduct', 'o:a|1', {
    attendanceAttended: '21',
    attendanceTotal: '23',
    promotedTo: 'BS 3',
  });
  await commit();
  assert.equal((await report()).attendanceAttended, '47', 'old clients cannot freeze totals');
  assert.equal((await report()).promotedTo, 'BS 3');
  await put('attendance', 'o:2027-01-05|2|a', 'Late');
  await commit();
  assert.equal((await report()).attendanceTotal, '49', 'term 2 never changes term 1');
  assert.equal(
    (
      await db.query(
        "select value->>'attendanceTotal' n from public.workspace_entries where section='conduct' and entry_key='o:a|2'",
      )
    ).rows[0].n,
    '1',
  );
  await db.exec('reset role');
  await db.exec(
    readFileSync(
      new URL(
        '../supabase/migrations/20261219221053_attendance_transfer_history.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  // This primary-school fixture has no hosted schools to upgrade.
  await db.exec(`create table public.aos_campuses(id uuid,kind text);
    create function private.campus_schema(uuid) returns text language sql as $$
      select 'school_' || replace($1::text,'-','') $$;`);
  await db.exec(
    readFileSync(
      new URL(
        '../supabase/migrations/20261228050100_hosted_attendance_capacity.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  await db.exec('set role service_role');
  await put('students', 'i:a:1', {
    id: 'a',
    classId: 'BS 2',
    classHistory: [{ from: 'BS 1', date: '2026-12-01', year: '2026/2027', term: 1 }],
  });
  await commit();
  assert.equal((await report('c')).attendanceTotal, '46', 'former class keeps earlier sessions');
  assert.equal((await report('a')).attendanceTotal, '3', 'new class starts on transfer day');
  assert.equal((await report('a')).attendanceAttended, '3');
  assert.equal((await report('b')).attendanceTotal, '63');
  await db.exec(
    "delete from public.workspace_entries where section='attendance' and entry_key='o:2026-09-08|1|a'",
  );
  await commit();
  assert.equal(
    (await report('c')).attendanceTotal,
    '45',
    'undo in former class removes only that day',
  );
  assert.equal((await report('a')).attendanceTotal, '3');
  assert.equal((await report('b')).attendanceTotal, '63');
  await db.exec('reset role');
  assert.equal(
    (
      await db.query(
        "select has_table_privilege('authenticated','private.report_attendance_recovery','select') allowed",
      )
    ).rows[0].allowed,
    false,
  );
  console.log(
    'PASS: 47/49 backfill, unchanged marks, realtime revision, insert/correction/delete, class totals, transfer dates, former-class undo, old-client override repair, term isolation and restricted backup.',
  );
} finally {
  await db.close();
}
