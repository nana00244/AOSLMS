import { test, expect } from '@playwright/test';
import { mockWorkspace } from './helpers/workspace';
import school from '../src/school-site.json' with { type: 'json' };
import type { Overview, NetworkReport } from '../src/exchange/model';

test('School network reviews a read-only key, connects an independent school and excludes paused reports', async ({
  page,
}) => {
  await mockWorkspace(page);
  const info: Overview = {
    project: school.project,
    members: [],
    grants: [],
    reports: [],
    archives: [],
  };
  const token = 'aos1_' + 'a'.repeat(20) + '_' + '1'.repeat(64);
  const shared: NetworkReport = {
    id: crypto.randomUUID(),
    issuedAt: '2026-01-04T00:00:00Z',
    report: {
      version: 1,
      scope: 'network',
      project: 'a'.repeat(20),
      school: 'Kumasi School',
      site: 'https://school.example',
      learners: 120,
      attendance: { attended: 90, recorded: 100 },
      performance: null,
      period: { year: '2025/2026', term: 1, from: '2026-01-01', asOf: '2026-01-03' },
    },
  };
  await page.route('**/functions/v1/school-exchange', async (route) => {
    const b = route.request().postDataJSON();
    if (b.action === 'overview') return route.fulfill({ json: info });
    if (b.action === 'prepare') {
      if (!b.approval)
        return route.fulfill({
          json: {
            report: { ...shared.report, project: school.project, school: 'Local School' },
            digest: 'abc',
          },
        });
      expect(b.approval).toMatchObject({
        digest: 'abc',
        authorised: true,
        recipient: 'Education office',
      });
      info.grants.push({
        id: crypto.randomUUID(),
        issued_at: shared.issuedAt,
        scope: 'network',
        issued_by: 'admin',
        recipient: b.approval.recipient,
        revoked_at: null,
        revoked_by: null,
        read_count: 0,
        last_read: null,
        expires_at: '2099-01-01T00:00:00Z',
      });
      return route.fulfill({ json: { key: token, expires: info.grants[0].expires_at } });
    }
    if (b.action === 'revoke') info.grants[0].revoked_at = new Date().toISOString();
    if (b.action === 'connect') {
      expect(b.key).toBe(token);
      if (!b.approval) return route.fulfill({ json: { report: shared.report, digest: 'digest' } });
      expect(b.approval).toBe('digest');
      info.members.push({
        project: shared.report.project,
        school_name: shared.report.school,
        site: shared.report.site,
        active: true,
      });
      info.reports.push(shared);
      return route.fulfill({ json: { imported: true } });
    }
    if (b.action === 'toggle') info.members[0].active = b.active;
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/#/school-network');
  const ui = page.locator('.sn');
  const click = (name: string) => ui.getByRole('button', { name, exact: true }).click();
  await click('Share a report');
  await click('Preview report');
  await expect(ui.locator('pre').first()).toContainText('Local School');
  await ui.getByLabel('Approved recipient').fill('Education office');
  await click('Approve & create key');
  expect(info.grants).toHaveLength(0);
  await ui.getByRole('checkbox').check();
  await click('Approve & create key');
  await expect(ui.getByLabel('One-time key display')).toHaveValue(token);
  await click('Access history');
  await expect(ui.getByText('Education office', { exact: false })).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await click('Revoke');
  await expect(ui.getByText(/Access revoked/)).toBeVisible();
  await click('School network');
  await click('Connect or update school');
  await ui.getByLabel('Other school’s network key').fill(token);
  await click('Verify school');
  await expect(ui.getByLabel('Report preview')).toContainText('Kumasi School');
  await ui.getByRole('checkbox').check();
  await click('Confirm school & import');
  await expect(ui.getByRole('cell', { name: '120' })).toBeVisible();
  await expect(ui.getByRole('link', { name: 'Open school' })).toHaveAttribute(
    'href',
    shared.report.site,
  );
  await page.setViewportSize({ width: 320, height: 760 });
  expect(
    await page.evaluate(() => document.body.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(1);
  await click('Pause');
  await expect(ui.getByText(/No reports available/)).toBeVisible();
  await click('Resume');
  await expect(ui.getByRole('cell', { name: '120' })).toBeVisible();
  const download = page.waitForEvent('download');
  await click('Export CSV');
  expect((await download).suggestedFilename()).toBe('AOS-network.csv');
});
test('School network refuses a teacher even on a direct link', async ({ page }) => {
  await mockWorkspace(page, undefined, 'Teacher');
  let called = false;
  await page.route('**/functions/v1/school-exchange', async (route) => {
    called = true;
    await route.abort();
  });
  await page.goto('/#/school-network');
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
  await expect(page.locator('.sn')).toHaveCount(0);
  expect(called).toBe(false);
});
