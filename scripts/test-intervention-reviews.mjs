import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const teacher = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const inactive = '00000000-0000-4000-8000-000000000003';
const head = '00000000-0000-4000-8000-000000000004';
const day = '2026-10-01';
const a = { key: 'a'.repeat(64), reviewed: true, at: Date.parse(day) + 1000 };
const b = { ...a, key: 'b'.repeat(64) };
const undo = { ...a, reviewed: false, at: a.at + 1 };
async function call(changes = [], owner = teacher, date = day, role = 'Teacher') {
  return (
    await db.query('select public.sync_intervention_reviews($1,$2,$3,$4) as result', [
      owner,
      role,
      date,
      JSON.stringify(changes),
    ])
  ).rows[0].result;
}
try {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table public.profiles (id uuid primary key,role text,active boolean);
 grant select on public.profiles to service_role;
 insert into public.profiles values ('${teacher}','Teacher',true),('${other}','Teacher',true),
 ('${inactive}','Teacher',false),('${head}','Administrator',true);`);
  await db.exec(
    readFileSync('supabase/migrations/20261220033000_intervention_reviews.sql', 'utf8'),
  );
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    await assert.rejects(() => call([a]), /permission denied/);
    await assert.rejects(
      () => db.query('select * from public.intervention_reviews'),
      /permission denied/,
    );
    await db.exec('reset role');
  }
  await db.exec("set role service_role;set timezone='Pacific/Auckland'");
  assert.deepEqual(await call([a]), [a]);
  assert.deepEqual(await call([b]), [a, b]);
  assert.deepEqual(await call([undo]), [undo, b]);
  assert.deepEqual(await call([a]), [undo, b]);
  assert.deepEqual(await call([{ ...a, at: undo.at }]), [undo, b]);
  assert.deepEqual(await call(), [undo, b]);
  assert.deepEqual(await call([], other), []);
  assert.deepEqual(await call([], teacher, '2026-10-02'), []);
  assert.deepEqual(await call([a], head, day, 'Administrator'), [a]);
  await assert.rejects(() => call([], inactive));
  await assert.rejects(() => call([], teacher, day, 'Administrator'));
  await assert.rejects(() => call([a], teacher, '2026-10-02'));
  await assert.rejects(() => call([{ ...a, key: 'learner name' }]));
  await assert.rejects(() => call([], teacher, '2999-01-01'));
  console.log(
    'Review database tests passed: grants, active role, actor/day isolation, retry, undo, time zone and row constraints.',
  );
} finally {
  await db.close();
}
