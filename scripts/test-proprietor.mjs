import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
const [owner, second, proprietor, lead, student, independent, campus, other] = Array.from(
  { length: 8 },
  () => crypto.randomUUID(),
);
const call = async (actor, action, fields = {}) =>
  (
    await db.query('select public.manage_aos_group($1,$2) as result', [
      actor,
      JSON.stringify({ action, ...fields }),
    ])
  ).rows[0].result;
const deny = (promise) => assert.rejects(promise, { code: '42501' });
const setup = { name: 'Tema' };
try {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key,raw_app_meta_data jsonb);
 create table public.profiles(id uuid primary key,role text,active boolean);
 grant select on public.profiles to service_role;
 create function public.handle_new_user() returns trigger language plpgsql as $$begin insert into public.profiles values(new.id,'Student',false);return new;end$$;
 create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();`);
  await db.exec(
    readFileSync('supabase/migrations/20261220121818_proprietor_workspaces.sql', 'utf8'),
  );
  for (const id of [owner, second, student, proprietor, lead, independent])
    await db.query('insert into auth.users values ($1,$2)', [
      id,
      [owner, second, student].includes(id) ? null : '{"aos_portal":"groups-v1"}',
    ]);
  assert.equal((await db.query('select * from public.profiles')).rows.length, 3);
  await db.query("update public.profiles set role='Administrator',active=true where id<>$1", [
    student,
  ]);
  await db.exec('set role authenticated');
  await deny(call(owner, 'home'));
  await deny(db.query('select * from public.aos_campuses'));
  await db.exec('reset role;set role service_role');
  await deny(call(student, 'create', { name: 'Bad' }));
  assert.equal((await call(owner, 'home')).setup, true);
  for (const actor of [owner, second]) await call(actor, 'create', { name: 'Private' });
  await call(owner, 'register', { campus, setup, project: 'a' });
  await db.exec('reset role; create schema private;');
  const migration = readdirSync('supabase/migrations').find((f) =>
    f.endsWith('_short_school_addresses.sql'),
  );
  await db.exec(readFileSync('supabase/migrations/' + migration, 'utf8'));
  const resolve = async (slug, id = null) =>
    (await db.query('select public.school_address($1,$2) addr', [slug, id])).rows[0].addr;
  await db.exec('set role anon');
  assert.deepEqual(await resolve('tema'), { id: campus, slug: 'tema' });
  assert.equal(await resolve(null), null);
  assert.equal(await resolve('tema', campus), null);
  await deny(db.query('select * from public.aos_campuses'));
  await db.exec('reset role;set role service_role');
  const duplicate = crypto.randomUUID();
  await call(second, 'register', { campus: duplicate, setup, project: 'd' });
  assert.deepEqual(await resolve('tema-2'), { id: duplicate, slug: 'tema-2' });
  await call(second, 'edit', { campus: duplicate, setup: { name: 'Renamed' }, revision: 1 });
  assert.equal((await call(second, 'open', { campus: duplicate })).slug, 'tema-2');
  assert.equal((await resolve(null, duplicate)).slug, 'tema-2');
  for (const [name, slug] of [
    ['Élan & Co.', 'elan-co'],
    ['Ayisatu Owen', 'ayisatu-owen-2'],
    ['漢字', 'school'],
  ]) {
    const id = crypto.randomUUID();
    await call(second, 'register', { campus: id, setup: { name }, project: id });
    assert.deepEqual(await resolve(slug), { id, slug });
  }
  await assert.rejects(call(owner, 'register', { campus: other, setup, project: 'b' }), {
    code: '23505',
  });
  await deny(call(second, 'open', { campus }));
  for (const [actor, fields] of [
    [proprietor, {}],
    [lead, { campus }],
    [independent, { independent: true }],
  ]) {
    await call(owner, 'invite', { hash: actor, label: 'Test', ...fields });
    await call(actor, 'claim', { hash: actor });
    await deny(call(student, 'claim', { hash: actor }));
  }
  await call(proprietor, 'register', { campus: other, setup: { name: 'Kumasi' }, project: 'b' });
  assert.equal((await call(proprietor, 'home')).campuses.length, 2);
  await deny(call(proprietor, 'invite', { label: 'Unauthorized' }));
  const separate = await call(independent, 'home');
  assert.equal(separate.role, 'Owner');
  assert.equal(separate.canSponsor, false);
  assert.equal(separate.campuses.length, 0);
  await deny(call(independent, 'open', { campus }));
  await deny(call(independent, 'invite', { label: 'Unapproved', independent: true }));
  const limited = await call(lead, 'home');
  assert.equal(limited.campuses.length, 1);
  assert.deepEqual(limited.access, []);
  assert.deepEqual(limited.events, []);
  await deny(call(lead, 'open', { campus: other }));
  await deny(call(lead, 'toggle', { campus, revision: 1, active: false }));
  const records = { pupils: [{ name: 'Sample learner' }], register: {}, marks: {} };
  await call(lead, 'save', { campus, revision: 1, records });
  await assert.rejects(call(owner, 'save', { campus, revision: 1, records: {} }), {
    code: 'PT409',
  });
  assert.deepEqual((await call(proprietor, 'open', { campus })).records, records);
  const entry = {
    id: crypto.randomUUID(),
    issuedAt: new Date().toISOString(),
    report: { scope: 'network', project: 'a' },
  };
  await call(lead, 'publish', { campus, revision: 2, entry });
  assert.equal((await call(owner, 'home')).reports.length, 1);
  await call(owner, 'toggle', { campus, revision: 2, active: false });
  assert.equal(await resolve('tema'), null);
  assert.equal(await resolve(null, campus), null);
  await deny(call(lead, 'open', { campus }));
  assert.equal((await call(lead, 'home')).campuses.length, 0);
  assert.equal((await call(owner, 'home')).reports.length, 0);
  await call(owner, 'toggle', { campus, revision: 3, active: true });
  assert.equal((await resolve('tema')).id, campus);
  const access = (await call(owner, 'home')).access.find((a) => a.account_id === lead);
  assert.ok(!('secret_hash' in access));
  await call(owner, 'revoke', { id: access.id });
  await deny(call(lead, 'home'));
  const report = {
    ...entry,
    report: { scope: 'network', site: 'https://example.com', school: 'East', project: 'c' },
  };
  await call(owner, 'link', { entry: report });
  assert.equal(await resolve('east'), null);
  assert.equal((await call(owner, 'link', { entry: report })).duplicate, true);
  await call(owner, 'invite', { hash: 'expired', label: 'Expired' });
  await db.exec(
    "update public.aos_group_access set expires_at=now()-interval '1 day' where secret_hash='expired'",
  );
  await deny(call(student, 'claim', { hash: 'expired' }));
  await db.exec('reset role;update public.profiles set active=false;set role service_role');
  await deny(call(owner, 'home'));
  await deny(call(proprietor, 'home'));
  assert.equal((await call(independent, 'home')).role, 'Owner');
  console.log(
    'PASS: trigger, RLS, isolation, independent ownership, roles, claim, pause, conflict, reports, expiry and revocation',
  );
} finally {
  await db.close();
}
