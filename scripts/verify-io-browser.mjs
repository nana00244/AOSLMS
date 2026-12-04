// Real local app, synthetic users and intercepted requests only; no live requests allowed.
import { chromium } from 'playwright';
import { emptyState } from '../src/emptyState.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:5234';
const owner = '00000000-0000-4000-8000-000000000001';
const state = emptyState();
state.settings.name = 'Synthetic load school';
state.classes = Array.from({ length: 40 }, (_, i) => `Class ${i + 1}`);
state.users = [
  {
    id: owner,
    name: 'Synthetic Admin',
    email: 'synthetic@example.test',
    role: 'Administrator',
    active: true,
    classes: [],
  },
];
state.students = Array.from({ length: 1000 }, (_, i) => ({
  id: `S${i + 1}`,
  name: `Synthetic pupil ${i + 1}`,
  classId: `Class ${Math.floor(i / 25) + 1}`,
  gender: '',
  dob: '',
  guardian: '',
  phone: '',
  status: 'Active',
  enrolled: '',
}));
const token = `${Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: owner, aal: 'aal2' })).toString('base64url')}.synthetic-signature`;
const output = new URL('../.temp/disk-io-2026-12-04/', import.meta.url);
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({
  executablePath:
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
});
try {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    recordHar: {
      path: new URL('disk-io-synthetic.har', output).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
      content: 'embed',
      urlFilter: '**/functions/v1/workspace',
    },
  });
  let revision = 1;
  const requests = [];
  const unexpected = [];
  await context.routeWebSocket('**', (socket) => socket.close());
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.pathname === '/functions/v1/workspace') {
      const body = route.request().postDataJSON();
      requests.push(body);
      if (body.action === 'load')
        return route.fulfill({
          json:
            body.knownRevision === revision ? { unchanged: true, revision } : { state, revision },
        });
      if (body.action === 'photo-urls') return route.fulfill({ json: { urls: {} } });
      unexpected.push(body.action);
      return route.fulfill({ status: 403, json: { error: 'Synthetic fixture prohibits writes' } });
    }
    unexpected.push(url.origin + url.pathname);
    return route.abort();
  });
  await context.addInitScript(
    ({ owner, token }) =>
      localStorage.setItem(
        'sb-itqfnzqksuacbeemrqok-auth-token',
        JSON.stringify({
          access_token: token,
          refresh_token: 'synthetic-refresh',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          token_type: 'bearer',
          user: {
            id: owner,
            email: 'synthetic@example.test',
            aud: 'authenticated',
            role: 'authenticated',
          },
        }),
      ),
    { owner, token },
  );
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(origin + '/#/students');
  await page.locator('.app-shell').waitFor();
  await page.waitForTimeout(1000);
  const baseline = requests.length;
  // Three minutes of disconnected fallback time, with no edits or navigation.
  // Let intercepted responses settle between clock steps; jumping directly
  // across the request deadline would manufacture AbortSignal timeouts.
  for (let step = 0; step < 12; step++) {
    await page.clock.runFor(15000);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await page.waitForTimeout(1000);
  const idle = requests.length - baseline;
  await page.evaluate(async (revision) => {
    const { supabase } = await import('/src/supabase.ts');
    const channel = supabase.getChannels().find((c) => c.topic.includes('workspace-revision-'));
    const binding = channel.bindings.postgres_changes.find(
      (b) => b.filter.table === 'workspace_revisions',
    );
    for (let i = 0; i < 25; i++) binding.callback({ new: { id: true, revision } });
  }, revision);
  await page.clock.runFor(1000);
  const duplicate = requests.length - baseline - idle;
  revision = 2;
  await page.evaluate(async (revision) => {
    const { supabase } = await import('/src/supabase.ts');
    const channel = supabase.getChannels().find((c) => c.topic.includes('workspace-revision-'));
    const binding = channel.bindings.postgres_changes.find(
      (b) => b.filter.table === 'workspace_revisions',
    );
    for (let i = 0; i < 25; i++) binding.callback({ new: { id: true, revision } });
  }, revision);
  await page.clock.runFor(2000);
  await page.waitForTimeout(1000);
  const changed = requests.length - baseline - idle - duplicate;
  assert.equal(duplicate, 0, 'current revisions must not reload');
  assert.equal(changed, 1, 'new revision burst must coalesce');
  assert.equal(unexpected.length, 0, 'external requests and writes must remain blocked');
  const rows = await page.locator('tbody tr').count();
  await page.screenshot({
    path: new URL('disk-io-students.png', output).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
    fullPage: false,
  });
  const report = {
    synthetic: true,
    students: 1000,
    initialLoads: baseline,
    idle180SecondsLoads: idle,
    duplicate25RevisionLoads: duplicate,
    new25RevisionLoads: changed,
    renderedTableRows: rows,
    requests,
    unexpected,
    limits:
      'Local dev app, mocked backend, disconnected WebSocket fallback, accelerated browser clock. Does not measure hosted disk IO, server capacity or real concurrent users.',
  };
  writeFileSync(new URL('disk-io-browser.json', output), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  await context.close();
} finally {
  await browser.close();
}
