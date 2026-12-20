import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
const actor = crypto.randomUUID(),
  teacher = crypto.randomUUID();
const project = 'a'.repeat(20);
const report = {
  scope: 'network',
  project,
  site: 'https://school.example',
  school: 'Test school',
  version: 1,
};
const payload = { id: crypto.randomUUID(), issuedAt: new Date().toISOString(), report };
const hash = 'c'.repeat(64);
const read = async (scope = 'network', key = hash) =>
  (await db.query('select public.read_school_exchange($1,$2) as result', [key, scope])).rows[0]
    .result;
const accept = async (r = payload, user = actor) =>
  (await db.query('select public.import_school_report($1,$2) as result', [user, JSON.stringify(r)]))
    .rows[0].result;
const deny = (fn) => assert.rejects(fn, (e) => e.code === '42501');
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create table public.profiles(id uuid primary key,active boolean,role text);
 insert into public.profiles values ('${actor}',true,'Administrator'),('${teacher}',true,'Teacher');
 grant select on public.profiles to service_role;`);
  await db.exec(readFileSync('supabase/migrations/20261220043356_school_exchange.sql', 'utf8'));
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    await deny(() => read());
    await deny(() => accept());
    for (const t of ['school_links', 'school_exchange_grants', 'school_network_reports'])
      await deny(() => db.query('select * from public.' + t));
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  await deny(() => accept(payload, teacher));
  assert.equal(await accept(), true);
  assert.equal(await accept(), false);
  await assert.rejects(
    () => accept({ ...payload, report: { ...report, site: 'https://other.example' } }),
    (e) => e.code === 'PT409',
  );
  await db.exec('update public.school_links set active=false');
  await assert.rejects(
    () => accept(),
    (e) => e.code === 'PT409',
  );
  await db.query(
    "insert into public.school_exchange_grants(scope,recipient,snapshot,secret_hash,issued_by,expires_at) values ('network','Partner',$1,$2,$3,now()+interval '1 day')",
    [JSON.stringify(report), hash, actor],
  );
  assert.equal(await read('accounting'), null);
  assert.equal(await read('network', 'b'.repeat(64)), null);
  assert.deepEqual((await read()).report, report);
  await deny(() => db.exec("update public.school_exchange_grants set snapshot='{}'"));
  await db.exec('reset role;update public.profiles set active=false;set role service_role');
  assert.equal(await read(), null);
  await db.exec('reset role;update public.profiles set active=true;set role service_role');
  assert.equal(
    (await db.query('select read_count from public.school_exchange_grants')).rows[0].read_count,
    1,
  );
  await db.exec('update public.school_exchange_grants set revoked_at=now()');
  assert.equal(await read(), null);
  await db.query(
    "insert into public.school_exchange_grants(scope,recipient,snapshot,secret_hash,issued_by,issued_at,expires_at) values ('network','Partner',$1,$2,$3,now()-interval '2 days',now()-interval '1 day')",
    [JSON.stringify(report), 'b'.repeat(64), actor],
  );
  assert.equal(await read('network', 'b'.repeat(64)), null);
  console.log(
    'School exchange database passed: isolation, duplicate imports, disabled schools, immutable scopes, expired and revoked keys.',
  );
} finally {
  await db.close();
}
