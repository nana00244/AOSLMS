import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import read from 'read-excel-file/node';
import { seed } from '../src/data';
import { mockWorkspace } from './helpers/workspace';
import { freezeReport } from '../src/educationReporting/snapshot';
import { emptyInputs } from '../src/educationReporting/inputs';
import type { Remote, Snapshot } from '../src/educationReporting/cloud';

function reportingServer() {
  let draft: Remote = { inputs: null, version: 0, changedAt: null };
  const archive = new Map<string, Snapshot>();
  return {
    read: () => draft,
    attach: async (page: Page, state: ReturnType<typeof seed>) => {
      await page.route('**/functions/v1/ghana-reporting', async (route) => {
        const input = route.request().postDataJSON();
        const ok = (json: unknown) => route.fulfill({ json });
        if (input.action === 'draft') {
          if (input.year === '2025/2026')
            return ok({
              version: 3,
              changedAt: new Date().toISOString(),
              inputs: {
                ...emptyInputs(state),
                code: 'OLD',
                assets: [{ item: 'Classrooms', usable: '23', damaged: '0' }],
              },
            });
          return ok(draft);
        }
        if (input.action === 'save') {
          if (JSON.stringify(input.inputs) === JSON.stringify(draft.inputs)) return ok(draft);
          if (input.version !== draft.version)
            return route.fulfill({ status: 409, json: { error: 'Conflict' } });
          draft = {
            version: draft.version + 1,
            inputs: input.inputs,
            changedAt: new Date().toISOString(),
          };
          return ok(draft);
        }
        if (input.action === 'archive') {
          const snapshot = await freezeReport(state, 1, input);
          archive.set(input.fingerprint, snapshot);
          return ok({ id: input.fingerprint });
        }
        if (input.action === 'history')
          return ok(
            [...archive].map(([id, s]) => ({
              id,
              pack: s.pack,
              year: s.context.year,
              term: s.context.term,
              asOf: s.context.asOf,
              createdAt: new Date().toISOString(),
              reviewed: s.context.status.startsWith('Reviewed'),
            })),
          );
        if (input.action === 'open') return ok(archive.get(input.id));
        return route.fulfill({ status: 400 });
      });
    },
  };
}

async function open(page: Page, server = reportingServer()) {
  await page.clock.setFixedTime(new Date('2026-12-13T12:00:00Z'));
  const state = seed();
  state.attendance = { ['2026-12-10|2|' + state.students[0].id]: 'Present' };
  const backend = await mockWorkspace(page, state);
  await server.attach(page, backend.state());
  await page.goto('/#/ghana-reporting');
  const root = page.locator('.gh');
  await expect(root).toBeVisible({ timeout: 20000 });
  await expect(root.getByRole('button', { name: 'Refresh inputs' })).toBeEnabled();
  const click = (name: string) => root.getByRole('button', { name, exact: true }).click();
  const download = async (name: string) => {
    const [file] = await Promise.all([page.waitForEvent('download'), click(name)]);
    return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
  };
  return { state, root, click, download, approve: root.getByLabel(/I checked the figures/) };
}
test('Ghana reporting blocks incomplete census and exports reviewed roster without personal details', async ({
  page,
}) => {
  const { root, state, click, download, approve } = await open(page);
  await click('Preview census workbook');
  await expect(approve).toBeDisabled();
  const draft = await download('Download draft workbook');
  expect(draft.name).toMatch(/draft\.xlsx$/);
  const book = await read(draft.bytes);
  expect(book.map((s) => s.sheet)).toEqual(
    expect.arrayContaining([
      'Census summary',
      'Review checks',
      'Staff register',
      'Textbooks',
      'Infrastructure',
    ]),
  );
  for (const sheet of book) expect(sheet.data[2].join(' ')).toContain('DRAFT');
  expect(JSON.stringify(book)).not.toContain(state.students[0].name);
  await root.getByLabel('Report package').selectOption('Enrolment');
  await approve.check();
  const csv = await download('Download sheet CSV');
  expect(csv.name).toMatch(/reviewed\.csv$/);
  expect(csv.bytes.toString()).toContain('School total');
  expect(csv.bytes.toString()).toContain('Reviewed by school');
  expect(csv.bytes.toString()).not.toContain(state.students[0].phone);
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = document.querySelector('.gh-print')?.textContent ?? '';
    };
  });
  await click('Print package');
  await expect(page.locator('body')).toHaveAttribute(
    'data-printed',
    /Reviewed by school.*Roster reconciliation.*Review checks/,
  );
  await root.getByLabel('Report package').selectOption('Teacher statistics');
  await expect(approve).not.toBeChecked();
  await expect(approve).toBeDisabled();
});
test('Ghana reporting saves manual counts on mobile, restores a school file and requires fresh review after edits', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { state, root, click, download, approve } = await open(page);
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
  await fits();
  await root.getByLabel('EMIS school code').fill('00042');
  await root.getByLabel('Region').selectOption('Ashanti');
  await root.getByLabel('District').fill('Kumasi');
  await root.getByLabel('School level or type').fill('Basic');
  await root.getByLabel('Ownership').selectOption('Private');
  await click('Staff');
  for (const label of [
    'Trained women',
    'Trained men',
    'Other female teachers',
    'Other male teachers',
    'Female non-teaching staff',
    'Male non-teaching staff',
  ])
    await root.getByLabel(label, { exact: true }).fill('1');
  await click('Inventory');
  await root.getByLabel(/there are no textbooks/).check();
  await root.getByLabel('Functional units').fill('10');
  await root.getByLabel('Out of service').fill('0');
  await fits();
  await click('Improvement');
  await click('Add action');
  await root.getByLabel('Indicator').selectOption('Usable classrooms (rooms)');
  await root.getByLabel('Target').fill('12');
  await root.getByLabel('Planned action').fill('Repair rooms');
  await root.getByLabel('Responsible role').fill('Headteacher');
  await root.getByLabel('Due date').fill('2027-02-03');
  await root.getByLabel('Budget (GHS)').fill('5000');
  await click('Review this export');
  await approve.check();
  const file = await download('Save inputs');
  expect(file.bytes.toString()).not.toContain(state.students[0].name);
  page.on('dialog', (d) => d.accept());
  await click('Reset inputs');
  await expect(root.getByLabel('EMIS school code')).toHaveValue('');
  await root
    .getByLabel('Open reporting file')
    .setInputFiles({ name: file.name, mimeType: 'application/json', buffer: file.bytes });
  await expect(root.getByLabel('EMIS school code')).toHaveValue('00042');
  await click('Preview census workbook');
  await expect(approve).not.toBeChecked();
  await approve.check();
  await fits();
  const complete = await download('Download reviewed workbook');
  const book = await read(complete.bytes);
  expect(book.find((s) => s.sheet === 'School profile')?.data[5][1]).toBe('00042');
  expect(book.find((s) => s.sheet === 'Census summary')?.data).toContainEqual([
    'Teachers',
    4,
    'Staff register',
  ]);
  await click('Staff');
  await root.getByLabel('Trained women').fill('3');
  await click('Review & export');
  await expect(approve).not.toBeChecked();
});
test('Ghana reporting rechecks attendance when the reporting period changes', async ({ page }) => {
  const { root, click, approve, download } = await open(page);
  await click('Review & export');
  await root.getByLabel('Report package').selectOption('Attendance');
  await approve.check();
  await root.getByLabel('Preview worksheet').selectOption('Register coverage');
  const file = await download('Download sheet CSV');
  expect(file.bytes.toString()).toContain('Attendance from 2026-12-10');
  await click('Change period');
  await root.getByLabel('Attendance from').fill('2026-12-11');
  await click('Review & export');
  await expect(approve).toBeDisabled();
  await expect(root.getByText(/Select a term and period with recorded attendance/)).toBeVisible();
});
test('Ghana reporting carries inventory forward without overwriting current details', async ({
  page,
}) => {
  const server = reportingServer();
  const { root, click } = await open(page, server);
  await root.getByLabel('EMIS school code').fill('NEW');
  await click('History');
  await root.getByText('Previous years’ inputs and inventory').click();
  await click('Find inputs');
  page.once('dialog', (d) => d.accept());
  await click('Carry inventory forward');
  await expect(root.getByLabel('Functional units')).toHaveValue('23');
  await expect.poll(() => server.read().inputs?.assets[0].usable).toBe('23');
  expect(server.read().inputs?.code).toBe('NEW');
});
test('Ghana reporting denies teacher deep links', async ({ page }) => {
  await mockWorkspace(page, seed(), 'Teacher');
  await page.goto('/#/ghana-reporting');
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible({
    timeout: 20000,
  });
  await expect(page.locator('.gh')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ghana reporting' })).toHaveCount(0);
});
test('Ghana reporting shares inventory across devices, archives exact figures and protects offline edits', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const server = reportingServer();
  const a = await open(page, server);
  await a.root.getByLabel('EMIS school code').fill('00432');
  await a.click('Inventory');
  await a.root.getByLabel(/there are no textbooks/).check();
  await a.root.getByLabel('Functional units').fill('8');
  await a.root.getByLabel('Out of service').fill('2');
  await expect.poll(() => server.read().inputs?.assets[0].damaged).toBe('2');
  await a.click('Review this export');
  await a.approve.check();
  await a.click('Save to history');
  await expect(page.getByText('Report saved in History.')).toBeVisible();
  const other = await browser.newPage({ baseURL: new URL(page.url()).origin });
  try {
    const b = await open(other, server);
    await expect(b.root.getByLabel('EMIS school code')).toHaveValue('00432');
    await b.click('Inventory');
    await expect(b.root.getByLabel('Functional units')).toHaveValue('8');
    await page.context().setOffline(true);
    await a.click('Inventory');
    await a.root.getByLabel('Functional units').fill('13');
    await expect(a.root.getByText(/Offline · Sync/)).toBeVisible();
    await b.root.getByLabel('Functional units').fill('12');
    await expect.poll(() => server.read().inputs?.assets[0].usable).toBe('12');
    await page.context().setOffline(false);
    await expect(a.root.getByText('Another device saved different inputs')).toBeVisible();
    await expect(a.root.getByLabel('Functional units')).toHaveValue('13');
    page.once('dialog', (d) => d.accept());
    await a.click('Use shared version');
    await expect(a.root.getByLabel('Functional units')).toHaveValue('12');
    await b.click('History');
    await b.click('Open report');
    await expect(b.root.getByText('Reviewed by school · For preparation only')).toBeVisible();
    const file = await b.download('Download saved workbook');
    const book = await read(file.bytes);
    expect(book.find((s) => s.sheet === 'Infrastructure')?.data[5]).toEqual([
      'Classrooms',
      8,
      2,
      10,
    ]);
    await page.context().setOffline(true);
    await a.root.getByLabel('Out of service').fill('5');
    await page.context().setOffline(false);
    await expect.poll(() => server.read().inputs?.assets[0].damaged).toBe('5');
    await b.click('Inventory');
    await b.click('Refresh inputs');
    await expect(b.root.getByLabel('Out of service')).toHaveValue('5');
  } finally {
    await other.close();
  }
});
