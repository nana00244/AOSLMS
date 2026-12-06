import { test, expect, type Page } from '@playwright/test';
import { mockWorkspace } from './helpers/workspace';
import { seed } from '../src/data';
import { writeFile } from 'node:fs/promises';

async function openStudio(page: Page) {
  await page.goto('/#/certificates');
  await expect(page.getByRole('heading', { name: 'Certificates & honours' })).toBeVisible();
}

test('administrator awards and edits a student certificate that appears in the student portal', async ({
  page,
}, testInfo) => {
  const backend = await mockWorkspace(page);
  await backend.login();
  await openStudio(page);
  await expect(page.locator('.certificate-template-card')).toHaveCount(12);
  await page.getByRole('button', { name: 'Use The Scholar template', exact: true }).click();
  const student = backend.state().students[0];
  await page.getByLabel('Student', { exact: true }).selectOption(student.id);
  await page.getByLabel('Achievement', { exact: true }).fill('Excellent mathematical reasoning');
  await page
    .getByLabel('Citation', { exact: true })
    .fill('For explaining ideas clearly and helping classmates learn.');
  await page.getByLabel('Colour palette').selectOption('teal');
  await page.getByRole('button', { name: 'Award certificate', exact: true }).click();
  await expect(page.locator('.certificate-print')).toContainText(student.name);
  await expect
    .poll(() =>
      backend
        .state()
        .certificates.some(
          (c) => c.type === 'Excellent mathematical reasoning' && c.design?.palette === 'teal',
        ),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page
    .locator('.certificate-template-card')
    .filter({ hasText: 'Excellent mathematical reasoning' })
    .getByRole('button', { name: 'Edit', exact: true })
    .click();
  await page.getByLabel('Certificate title').fill('Certificate of Distinction');
  await page.getByRole('button', { name: 'Save certificate changes' }).click();
  await expect
    .poll(() =>
      backend.state().certificates.some((c) => c.design?.title === 'Certificate of Distinction'),
    )
    .toBe(true);
  await backend.login('Student');
  await page.goto('/#/student/certificates');
  await page
    .locator('.certificate-template-card')
    .filter({ hasText: 'Excellent mathematical reasoning' })
    .getByRole('button', { name: 'View certificate' })
    .click();
  await expect(page.locator('.certificate-print')).toContainText('Certificate of Distinction');
  await expect(page.locator('.certificate-print')).toContainText('For explaining ideas clearly');
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.certificate-print')).toBeVisible();
  await expect(page.locator('.certificate-print .certificate-art')).toHaveCSS(
    'print-color-adjust',
    'exact',
  );
  const pdf = await page.pdf({
    path: testInfo.outputPath('certificate.pdf'),
    preferCSSPageSize: true,
    printBackground: true,
  });
  expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  const mediaBox = pdf.toString('latin1').match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/);
  expect(mediaBox).not.toBeNull();
  expect(Number(mediaBox![1])).toBeGreaterThan(Number(mediaBox![2]));
});

test('administrator teacher award appears as a read-only award in the teacher portal', async ({
  page,
}) => {
  const backend = await mockWorkspace(page);
  await backend.login();
  await openStudio(page);
  await page.getByRole('button', { name: 'Use Inspired Teaching template' }).click();
  await page.getByLabel('Recipient type').selectOption('teacher');
  const teacher = backend.state().users.find((u) => u.role === 'Teacher')!;
  await page.getByLabel('Teacher', { exact: true }).selectOption(teacher.id);
  await page.getByRole('button', { name: 'Award certificate', exact: true }).click();
  await expect
    .poll(() => backend.state().certificates.some((c) => c.recipientUserId === teacher.id))
    .toBe(true);
  await backend.login('Teacher');
  await openStudio(page);
  await page.getByRole('button', { name: 'My awards (1)' }).click();
  await page.getByRole('button', { name: 'View certificate' }).click();
  await expect(page.locator('.certificate-print')).toContainText(teacher.name);
  await expect(page.locator('.certificate-print')).toContainText('Excellence in Teaching');
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
});

test('teacher issues only to assigned students and keeps wording when changing templates', async ({
  page,
}) => {
  const backend = await mockWorkspace(page, seed(), 'Teacher');
  await backend.login('Teacher');
  await openStudio(page);
  await page.getByRole('button', { name: 'Use Team Spirit template' }).click();
  await expect(page.getByLabel('Recipient type')).toHaveCount(0);
  const teacher = backend.state().users.find((u) => u.role === 'Teacher')!;
  const allowed = backend.state().students.filter((s) => teacher.classes.includes(s.classId));
  await expect(page.getByLabel('Student', { exact: true }).locator('option')).toHaveCount(
    allowed.length + 1,
  );
  await page.getByLabel('Student', { exact: true }).selectOption(allowed[0].id);
  await page.getByLabel('Citation', { exact: true }).fill('Our class celebrates your teamwork.');
  await page.getByRole('button', { name: 'Change template' }).click();
  await page.getByRole('button', { name: 'Use Creative Voice template' }).click();
  await expect(page.getByLabel('Citation', { exact: true })).toHaveValue(
    'Our class celebrates your teamwork.',
  );
  await page.getByRole('button', { name: 'Award certificate', exact: true }).click();
  await expect
    .poll(() =>
      backend
        .state()
        .certificates.some(
          (c) => c.issuedByUserId === teacher.id && c.templateId === 'creative-voice',
        ),
    )
    .toBe(true);
});

for (const width of [320, 390, 768, 1280, 1920]) {
  test(`certificate gallery and editor fit ${width}px including long text`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const backend = await mockWorkspace(page);
    await backend.login();
    await openStudio(page);
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    expect(await overflow()).toBe(false);
    if (width === 1280) {
      await page.screenshot({ path: testInfo.outputPath('gallery.png'), fullPage: true });
      const snapshot = await page.evaluate(() => {
        const root = document.documentElement.cloneNode(true) as HTMLElement;
        root.querySelectorAll('script').forEach((script) => script.remove());
        return '<!doctype html>' + root.outerHTML;
      });
      await writeFile(testInfo.outputPath('gallery.html'), snapshot);
    }
    await page.getByRole('button', { name: 'Use The Scholar template', exact: true }).click();
    await page.getByLabel('Student', { exact: true }).selectOption(backend.state().students[0].id);
    await page
      .getByLabel('Certificate title')
      .fill(
        'An outstanding achievement celebrating exceptional dedication and commitment to our school community',
      );
    await page
      .getByLabel('Citation', { exact: true })
      .fill(
        'For dedication, thoughtful leadership and inspiring achievements in our school. '.repeat(
          7,
        ),
      );
    expect(await overflow()).toBe(false);
    const outside = await page
      .locator('.certificate-preview-panel .certificate-art')
      .evaluate((art) => {
        const bounds = art.getBoundingClientRect();
        return [...art.querySelectorAll('*')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.right > bounds.right + 1 || r.bottom > bounds.bottom + 1;
          })
          .map((el) => el.className);
      });
    expect(outside).toEqual([]);
    if (width === 390 || width === 1280) {
      await page.evaluate(() => {
        (document.activeElement as HTMLElement)?.blur();
        window.scrollTo(0, 0);
      });
      await page.screenshot({ path: testInfo.outputPath('editor.png'), fullPage: true });
    }
    await page.getByRole('button', { name: 'Zoom preview' }).click();
    expect(await overflow()).toBe(false);
    const scroll = page.locator('.certificate-view-scroll');
    expect(await scroll.evaluate((el) => el.scrollWidth >= el.clientWidth)).toBe(true);
  });
}

test('maximum certificate text stays inside the paper in dark mode', async ({ page }, testInfo) => {
  const initial = seed();
  initial.students[0].name = 'A long recipient name '.repeat(10).slice(0, 200);
  const backend = await mockWorkspace(page, initial);
  await backend.login();
  await openStudio(page);
  await page.getByRole('button', { name: 'Use The Scholar template', exact: true }).click();
  await page.getByLabel('Student', { exact: true }).selectOption(initial.students[0].id);
  await page.getByLabel('Certificate title').fill('Certificate title '.repeat(6).slice(0, 100));
  await page.getByLabel('Presentation line').fill('Presentation line '.repeat(10).slice(0, 160));
  await page
    .getByLabel('Achievement', { exact: true })
    .fill('Outstanding achievement '.repeat(8).slice(0, 160));
  await page
    .getByLabel('Citation', { exact: true })
    .fill('Dedication and service to the school community. '.repeat(14).slice(0, 600));
  await page.getByText('Signatures & school name', { exact: true }).click();
  await page
    .getByLabel('School name', { exact: true })
    .fill('School name '.repeat(15).slice(0, 160));
  for (const label of [
    'Signatory name',
    'Signatory title',
    'Second signatory name (optional)',
    'Second signatory title',
  ]) {
    await page
      .getByLabel(label, { exact: true })
      .fill('School representative '.repeat(5).slice(0, 100));
  }
  await page.evaluate(() =>
    document.querySelector('.app-shell')?.setAttribute('data-theme', 'dark'),
  );
  const paper = page.locator('.certificate-preview-panel .certificate-art');
  const overflow = await paper.evaluate((art) => {
    const r = art.getBoundingClientRect();
    return [...art.querySelectorAll('*')]
      .filter((el) => {
        const c = el.getBoundingClientRect();
        return c.bottom > r.bottom + 1 || c.right > r.right + 1;
      })
      .map((el) => el.className);
  });
  expect(overflow).toEqual([]);
  const citation = await paper.locator('.certificate-citation').boundingBox();
  const signatures = await paper.locator('.certificate-signing').boundingBox();
  expect(citation!.y + citation!.height).toBeLessThanOrEqual(signatures!.y + 1);
  await expect(paper).toHaveCSS('background-color', 'rgb(255, 253, 247)');
  await paper.screenshot({ path: testInfo.outputPath('maximum-text.png') });
});
