// Temporary synthetic accounts only; never print tokens, passwords or school records.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const project = JSON.parse(readFileSync('src/supabase-project.json', 'utf8'));
const args = [
  '--yes',
  'supabase@2.120.0',
  'projects',
  'api-keys',
  '--project-ref',
  'itqfnzqksuacbeemrqok',
  '--output',
  'json',
  '--agent',
  'no',
];
const raw =
  process.platform === 'win32'
    ? execFileSync('cmd.exe', ['/d', '/s', '/c', 'npx ' + args.join(' ')], { encoding: 'utf8' })
    : execFileSync('npx', args, { encoding: 'utf8' });
const keys = JSON.parse(raw);
const key = (Array.isArray(keys) ? keys : keys.api_keys).find(
  (k) => k.name === 'service_role',
).api_key;
const service = createClient(project.url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const owned = [];
const results = [];
const origin = 'https://aoslms-liard.vercel.app';
async function call(endpoint, body, token, requestOrigin = origin) {
  return fetch(project.url + '/functions/v1/' + endpoint, {
    method: 'POST',
    headers: {
      apikey: project.publishableKey,
      'Content-Type': 'application/json',
      Origin: requestOrigin,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  });
}
async function account(role) {
  const credentials = {
    email: `security-${randomUUID()}@example.com`,
    password: randomBytes(24).toString('base64url') + '!Aa7',
  };
  const created = await service.auth.admin.createUser({ ...credentials, email_confirm: true });
  if (created.error) throw created.error;
  const id = created.data.user.id;
  owned.push(id);
  const updated = await service
    .from('profiles')
    .update({ role, active: true, full_name: 'Temporary security verification' })
    .eq('id', id);
  if (updated.error) throw updated.error;
  const client = createClient(project.url, project.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await client.auth.signInWithPassword(credentials);
  if (signed.error) throw signed.error;
  return { id, client, token: signed.data.session.access_token };
}
try {
  for (const endpoint of [
    'workspace',
    'admin-create-user',
    'generate-report-remark',
    'learning-hub',
  ]) {
    const response = await call(endpoint, { action: 'load' });
    assert.equal(response.status, 401, endpoint + ' must reject anonymous callers');
  }
  results.push('All four private API endpoints reject anonymous callers');
  assert.equal(
    (await call('school-website', { action: 'public-content' }, null, 'https://evil.example'))
      .status,
    403,
  );
  const publicResponse = await call('school-website', { action: 'public-content' });
  assert.equal(publicResponse.status, 200);
  assert.equal(publicResponse.headers.get('access-control-allow-origin'), origin);
  assert.equal(
    (await call('school-website', { action: 'public-content', extra: 'x'.repeat(1200) })).status,
    413,
  );
  results.push('Public website available; foreign origins and oversized bodies rejected');
  const student = await account('Student');
  assert.equal((await call('admin-create-user', {}, student.token)).status, 403);
  const records = await student.client.from('workspace_entries').select('entry_key').limit(1);
  assert.ok(records.error || records.data.length === 0, 'private records must not be readable');
  const forbiddenRpc = await student.client.rpc('reserve_api_request', {
    actor: student.id,
    endpoint: 'workspace',
  });
  assert.ok(forbiddenRpc.error, 'browser must not reserve privileged API counters');
  const inactive = await service.from('profiles').update({ active: false }).eq('id', student.id);
  if (inactive.error) throw inactive.error;
  assert.equal((await call('workspace', { action: 'load' }, student.token)).status, 403);
  results.push(
    'Student denied account administration and direct database/RPC access; deactivation blocks existing token',
  );
  const admin = await account('Administrator');
  const load = await call('workspace', { action: 'load' }, admin.token);
  assert.equal(load.status, 200, 'authenticated administrator workspace load');
  await load.arrayBuffer();
  // Anchor to the start of a minute so the 30-request check cannot cross the quota window.
  const remaining = 60000 - (Date.now() % 60000);
  if (remaining < 45000) await new Promise((resolve) => setTimeout(resolve, remaining + 100));
  for (let i = 0; i < 30; i++)
    assert.equal((await call('admin-create-user', {}, admin.token)).status, 400);
  const limited = await call('admin-create-user', {}, admin.token);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
  results.push(
    'Administrator can load workspace; account API returns 429 after 30 requests with Retry-After',
  );
  writeFileSync('.temp/security-live-api-results.json', JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results));
} finally {
  for (const id of owned) {
    const result = await service.auth.admin.deleteUser(id);
    if (result.error) throw result.error;
  }
  console.log('Temporary verification accounts removed');
}
