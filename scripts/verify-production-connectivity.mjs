// Read-only live smoke check: no credentials, school records, or writes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const project = JSON.parse(readFileSync(new URL('../src/supabase-project.json', import.meta.url)));
const origin = JSON.parse(readFileSync(new URL('../src/school-site.json', import.meta.url))).site;
const endpoints = [
  'workspace',
  'school-exchange',
  'proprietor',
  'ghana-reporting',
  'admin-create-user',
  'generate-report-remark',
  'learning-hub',
  'planner-notifications',
  'school-website',
];

for (const endpoint of endpoints) {
  const url = `${project.url}/functions/v1/${endpoint}`;
  const preflight = await fetch(url, {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization,apikey,content-type,x-client-info',
    },
    signal: AbortSignal.timeout(45000),
  });
  assert.equal(preflight.status, 204, `${endpoint}: AOS preflight rejected`);
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  for (const header of ['authorization', 'apikey', 'content-type', 'x-client-info'])
    assert.ok(preflight.headers.get('access-control-allow-headers')?.includes(header));
  const foreign = await fetch(url, {
    method: 'OPTIONS',
    headers: { Origin: 'https://untrusted.example' },
    signal: AbortSignal.timeout(45000),
  });
  assert.equal(foreign.status, 403, `${endpoint}: foreign origin accepted`);
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
  await foreign.arrayBuffer();
  const anonymous = await fetch(url, {
    method: 'POST',
    headers: { Origin: origin, apikey: project.publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: endpoint === 'school-website' ? 'public-content' : 'load' }),
    signal: AbortSignal.timeout(45000),
  });
  assert.equal(
    anonymous.status,
    endpoint === 'school-website' ? 200 : 401,
    `${endpoint}: unexpected anonymous response`,
  );
  assert.equal(anonymous.headers.get('access-control-allow-origin'), origin);
  await anonymous.arrayBuffer();
  console.log(
    `${endpoint}: AOS preflight OK; foreign origin blocked; anonymous access correctly handled`,
  );
}
