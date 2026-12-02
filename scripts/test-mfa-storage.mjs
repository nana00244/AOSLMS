import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
try {
  await db.exec(
    `create role anon; create role authenticated; create role service_role;
    create schema private; create schema auth;
    create type public.app_role as enum ('Administrator','Teacher','Student','Accountant');
    create table public.profiles(id uuid primary key, role public.app_role, active boolean);
    create table auth.mfa_factors(user_id uuid, status text);
    create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claims')::jsonb->>'sub' $$;
  `.replace(
      "select current_setting('request.jwt.claims')::jsonb->>'sub'",
      "select (current_setting('request.jwt.claims')::jsonb->>'sub')::uuid",
    ),
  );
  await db.exec(`create function auth.jwt() returns jsonb language sql stable as $$ select current_setting('request.jwt.claims')::jsonb $$;
    grant usage on schema private, auth to authenticated;
    insert into public.profiles values ('00000000-0000-4000-8000-000000000001','Administrator',true);
    insert into auth.mfa_factors values ('00000000-0000-4000-8000-000000000001','verified');`);
  await db.exec(
    readFileSync(
      new URL(
        '../supabase/migrations/20261202073806_administrator_mfa_storage.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  async function role(aal) {
    await db.query("select set_config('request.jwt.claims',$1,false)", [
      JSON.stringify({ sub: '00000000-0000-4000-8000-000000000001', aal }),
    ]);
    await db.exec('set role authenticated');
    const result = (await db.query('select private.current_app_role() as role')).rows[0].role;
    await db.exec('reset role');
    return result;
  }
  assert.equal(await role('aal1'), null);
  assert.equal(await role(undefined), null);
  assert.equal(await role('aal2'), 'Administrator');
  await db.exec("update auth.mfa_factors set status='unverified'");
  assert.equal(await role('aal2'), null, 'factor reset must invalidate admin storage access');
  await db.exec("update auth.mfa_factors set status='verified'");
  await db.exec('update public.profiles set active=false');
  assert.equal(await role('aal2'), null);
  await db.exec("update public.profiles set active=true, role='Teacher'");
  assert.equal(await role('aal1'), 'Teacher');
  console.log(
    'MFA storage role checks passed: admin AAL1/missing claim denied; AAL2 allowed; inactive denied; teacher preserved.',
  );
} finally {
  await db.close();
}
