// Temporary synthetic accounts only; never print tokens, passwords or school records.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { totp } from './totp.mjs';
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
const sessions = [];
const ownedFiles = [];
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
  sessions.push(signed.data.session.access_token);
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
  for (const endpoint of [
    'workspace',
    'admin-create-user',
    'learning-hub',
    'generate-report-remark',
  ]) {
    const denied = await call(endpoint, { action: 'load' }, admin.token);
    assert.equal(denied.status, 403, `password-only admin denied ${endpoint}`);
    assert.equal((await denied.json()).code, 'MFA_REQUIRED');
  }
  const filePath = `${admin.id}/mfa-${randomUUID()}.txt`;
  const deniedUpload = await admin.client.storage
    .from('learning-files')
    .upload(filePath, 'synthetic test', { contentType: 'text/plain' });
  assert.ok(deniedUpload.error, 'password-only admin storage upload denied');
  const enrollment = await admin.client.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: 'Temporary verification device',
  });
  if (enrollment.error) throw enrollment.error;
  const verified = await admin.client.auth.mfa.challengeAndVerify({
    factorId: enrollment.data.id,
    code: totp(enrollment.data.totp.secret),
  });
  if (verified.error) throw verified.error;
  admin.token = verified.data.access_token;
  sessions.push(admin.token);
  ownedFiles.push(filePath);
  const upload = await admin.client.storage
    .from('learning-files')
    .upload(filePath, 'synthetic test', { contentType: 'text/plain' });
  if (upload.error) throw upload.error;
  results.push(
    'Password-only administrators denied all four private APIs and storage; TOTP enrollment and verification enable AAL2 storage access',
  );
  const load = await call('workspace', { action: 'load' }, admin.token);
  assert.equal(load.status, 200, 'authenticated administrator workspace load');
  await load.arrayBuffer();
  // Anchor to the start of a minute so the 30-request check cannot cross the quota window.
  const remaining = 60000 - (Date.now() % 60000);
  await new Promise((resolve) => setTimeout(resolve, Math.min(remaining + 100, 60000)));
  for (let i = 0; i < 30; i++)
    assert.equal((await call('admin-create-user', {}, admin.token)).status, 400);
  const limited = await call('admin-create-user', {}, admin.token);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
  results.push(
    'Administrator can load workspace; account API returns 429 after 30 requests with Retry-After',
  );
  const reset = await service.auth.admin.mfa.deleteFactor({
    userId: admin.id,
    id: enrollment.data.id,
  });
  if (reset.error) throw reset.error;
  const afterReset = await call('workspace', { action: 'load' }, admin.token);
  assert.equal(afterReset.status, 403, 'owner MFA reset does not leave an admin unlocked');
  assert.equal((await afterReset.json()).code, 'MFA_REQUIRED');
  results.push('Owner-controlled factor reset requires enrollment again before admin API access');
  writeFileSync('.temp/security-live-api-results.json', JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results));
} finally {
  const cleanupErrors = [];
  if (ownedFiles.length) {
    const removed = await service.storage.from('learning-files').remove(ownedFiles);
    if (removed.error) cleanupErrors.push(removed.error);
  }
  for (const token of sessions) await service.auth.admin.signOut(token, 'global');
  for (const id of owned) {
    const result = await service.auth.admin.deleteUser(id);
    if (result.error) cleanupErrors.push(result.error);
  }
  if (cleanupErrors.length)
    throw new AggregateError(cleanupErrors, 'Temporary account cleanup failed');
  console.log('Temporary verification accounts removed');
}
