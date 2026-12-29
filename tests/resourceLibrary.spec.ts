import { test, expect } from '@playwright/test';
import { mockWorkspace } from './helpers/workspace';
import { seed } from '../src/data';

test.setTimeout(75000);

test('library staff create a category and view a video alongside a readable handout', async ({
  page,
}) => {
  const workspace = await mockWorkspace(page);
  await page.route('https://www.youtube-nocookie.com/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: 'Test player' }),
  );
  await page.goto('/#/resources');
  await page.getByText('Add resource', { exact: true }).click();
  await page.getByLabel('Resource title').fill('Angles');
  await page.getByLabel('Category', { exact: true }).selectOption('');
  await page.getByLabel('New category').fill('  Revision  guides ');
  await page.getByLabel('Text handout').fill('First line\n\nSecond line');
  await page.getByLabel('Resource or video link').fill('https://youtu.be/abc123XYZ_0?t=60');
  await page.getByRole('button', { name: 'Share resource' }).click();
  await page.getByLabel('View Angles').click();
  await expect(page.locator('iframe')).toHaveAttribute(
    'src',
    'https://www.youtube-nocookie.com/embed/abc123XYZ_0?start=60',
  );
  const article = page.locator('.handout article');
  await expect(article).toContainText('Second line');
  await page.getByLabel('Increase text size').click();
  await expect(article).toHaveCSS('font-size', '20px');
  await page.keyboard.press('Escape');
  await expect
    .poll(() => workspace.state().resources.find((r) => r.title === 'Angles')?.category)
    .toBe('Revision guides');
  await page.getByText('Add resource', { exact: true }).click();
  await page.getByLabel('Category', { exact: true }).selectOption('Revision guides');
});
test('library teacher edits and deletes another uploader’s handout on a phone', async ({
  page,
}) => {
  const state = seed();
  const original = state.resources[0];
  original.uploadedBy = state.users.find((u) => u.role === 'Administrator')!.id;
  original.targetClassIds = ['all'];
  original.term = 3;
  const backend = await mockWorkspace(page, state, 'Teacher');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#/resources');
  await page.getByLabel('Edit ' + original.title).click();
  await page.getByLabel('Resource title').fill('Revised handout');
  await page.getByRole('button', { name: 'Save resource' }).click();
  await expect
    .poll(() => backend.state().resources.find((r) => r.id === original.id)?.title)
    .toBe('Revised handout');
  await page.getByLabel('View Revised handout').click();
  await expect(page.locator('.handout article')).toBeVisible();
  expect(await page.locator('.modal').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.keyboard.press('Escape');
  page.once('dialog', (d) => d.accept());
  await page.getByLabel('Delete Revised handout').click();
  await expect.poll(() => backend.state().resources.some((r) => r.id === original.id)).toBe(false);
});
test('library student opens a private PDF in the stream without a download', async ({ page }) => {
  const pdf = await page.pdf();
  const state = seed();
  state.resources = [
    {
      ...state.resources[0],
      content: '',
      targetClassIds: ['all'],
      storagePath: 'owner/file.pdf',
      filename: 'file.pdf',
      type: 'PDF',
    },
  ];
  await mockWorkspace(page, state, 'Student');
  const url = 'https://itqfnzqksuacbeemrqok.supabase.co/storage/v1/object/sign/test.pdf';
  await page.route('**/functions/v1/workspace*', (r) =>
    r.request().postDataJSON()?.action === 'file-url' ? r.fulfill({ json: { url } }) : r.fallback(),
  );
  await page.route(url, (r) =>
    r.fulfill({
      headers: { 'Content-Disposition': 'attachment' },
      contentType: 'application/pdf',
      body: pdf,
    }),
  );
  let downloaded = false;
  page.on('download', () => {
    downloaded = true;
  });
  await page.goto('/#/student/stream');
  await page.getByRole('button', { name: 'View resource' }).click();
  await expect(page.getByLabel('PDF page 1')).toBeVisible({ timeout: 15000 });
  expect(downloaded).toBe(false);
});

test('library keeps an uploaded attachment on edit and removes it on request', async ({ page }) => {
  const backend = await mockWorkspace(page);
  await page.goto('/#/resources');
  await page.getByText('Add resource', { exact: true }).click();
  await page.getByLabel('Resource title').fill('Teaching guide');
  await page.getByLabel('Text handout').fill('Read the attached guide.');
  await page.getByLabel('Upload a resource file').setInputFiles({
    name: 'guide.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.alloc(6 * 1024 * 1024),
  });
  await page.getByRole('button', { name: 'Share resource' }).click();
  const current = () => backend.state().resources.find((r) => r.title === 'Teaching guide');
  await expect.poll(() => current()?.storagePath).toMatch(/guide.pdf$/);
  const path = current()?.storagePath;
  await page.getByLabel('Edit Teaching guide').click();
  await page.getByLabel('Description').fill('Updated notes');
  await page.getByText('Save resource', { exact: true }).click();
  await expect.poll(() => current()?.description).toBe('Updated notes');
  expect(current()?.storagePath).toBe(path);
  await page.getByLabel('Edit Teaching guide').click();
  await page.getByText('Remove file', { exact: true }).click();
  await page.getByText('Save resource', { exact: true }).click();
  await expect.poll(() => current()?.storagePath).toBeUndefined();
  expect(current()?.filename).toBeUndefined();
  expect(current()?.type).toBe('TXT');
});
