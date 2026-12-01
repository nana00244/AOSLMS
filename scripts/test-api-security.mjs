import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const actor = '00000000-0000-4000-8000-000000000001';
const inactive = '00000000-0000-4000-8000-000000000002';
try {
  await db.exec(`create schema private; create role anon; create role authenticated; create role service_role bypassrls;
    create table public.profiles(id uuid primary key, active boolean);
    grant select on public.profiles to service_role;
    insert into public.profiles values('${actor}',true),('${inactive}',false);`);
  await db.exec(
    readFileSync(
      new URL(
        '../supabase/migrations/20261201154848_api_security_rate_limits.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  await db.exec('set role service_role');
  const reserve = async (endpoint, who = actor) =>
    (await db.query('select public.reserve_api_request($1,$2) as allowed', [who, endpoint])).rows[0]
      .allowed;
  assert.equal(await reserve('not-an-endpoint'), false);
  assert.equal(await reserve('workspace', inactive), false);
  for (let i = 0; i < 30; i++) assert.equal(await reserve('admin-create-user'), true);
  for (let i = 0; i < 3; i++) assert.equal(await reserve('admin-create-user'), false);
  assert.equal(await reserve('workspace'), true, 'endpoint counters must be independent');
  await db.exec('reset role');
  const count = await db.query(
    'select requests from private.api_request_limits where actor=$1 and endpoint=$2',
    [actor, 'admin-create-user'],
  );
  assert.equal(count.rows[0].requests, 30, 'denied requests must not grow counters');
  await db.query(
    "update private.api_request_limits set window_start=now()-interval '2 minutes' where actor=$1",
    [actor],
  );
  await db.exec('set role service_role');
  assert.equal(await reserve('admin-create-user'), true, 'a new window must recover');
  await db.exec('reset role');
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    await assert.rejects(() => reserve('workspace'), /permission denied/);
    await assert.rejects(
      () => db.query('select * from private.api_request_limits'),
      /permission denied/,
    );
    await db.exec('reset role');
  }
  console.log(
    'API limits passed: quota, rollover, inactive users, independent buckets and service-only permissions.',
  );
} finally {
  await db.close();
}
