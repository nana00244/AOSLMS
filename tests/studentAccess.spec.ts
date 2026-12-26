import { test, expect, type Page } from '@playwright/test';
import { emptyState } from '../src/emptyState';
import { classSubjects, gradeKey } from '../src/data';
import { applyChanges, projectWorkspace } from '../src/backendAccess';
import { workspaceSchema } from '../src/validation';

async function fixture(page: Page, role: 'Administrator' | 'Student' | 'Teacher') {
  let state = emptyState();
  state.classes = ['BS 1'];
  state.students = [
    {
      id: 'S1',
      name: 'Synthetic Pupil',
      classId: 'BS 1',
      gender: '',
      dob: '',
      guardian: '',
      phone: '',
      enrolled: '',
      status: 'Active',
    },
  ];
  const user = {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Test User',
    email: 'test@example.test',
    role,
    active: true,
    classes: role === 'Teacher' ? ['BS 1', 'BS 2'] : [],
    classAllowedSubjects: role === 'Teacher' ? { 'BS 2': ['Mathematics'] } : undefined,
    studentId: 'S1',
  };
  state.users = [user];
  state.grades['S1|1|English Language'] = { sba: 30, exam: 40, remark: 'Draft feedback' };
  state.grades['S1|2|English Language'] = { sba: 35, exam: 45, remark: 'Verified feedback' };
  state.verified = ['S1|2'];
  let revision = 1;
  let saves = 0;
  await page.routeWebSocket('**', (socket) => socket.close());
  await page.addInitScript((user) => {
    localStorage.setItem(
      'sb-itqfnzqksuacbeemrqok-auth-token',
      JSON.stringify({
        access_token: 'test-token',
        refresh_token: 'test-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: 'bearer',
        user: { id: user.id, email: user.email, aud: 'authenticated', role: 'authenticated' },
      }),
    );
  }, user);
  await page.route('https://*.supabase.co/**', async (route) => {
    if (!route.request().url().includes('/functions/v1/workspace'))
      return route.fulfill({ json: {} });
    const body = route.request().postDataJSON();
    if (body.action !== 'load') {
      expect(['save-batch', 'save-pending']).toContain(body.action);
      for (const save of body.saves || [body]) {
        state = workspaceSchema.parse(applyChanges(state, user, save.changes)) as typeof state;
        saves++;
      }
      revision++;
    }
    return route.fulfill({ json: { state: projectWorkspace(state, user), revision } });
  });
  return { state: () => state, saves: () => saves };
}

test('admin saves a name correction with blank dates and can clear all previously required edit fields', async ({
  page,
}) => {
  const backend = await fixture(page, 'Administrator');
  await page.goto('/#/students');
  await page.getByRole('button', { name: 'Edit Synthetic Pupil', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('[required]')).toHaveCount(0);
  await dialog.getByLabel('Full name', { exact: true }).fill('Corrected Pupil');
  await dialog.getByRole('button', { name: 'Save student', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => backend.saves()).toBe(1);
  expect(backend.state().students[0]).toMatchObject({
    name: 'Corrected Pupil',
    dob: '',
    enrolled: '',
  });
  await page.reload();
  await page.getByRole('button', { name: 'Edit Corrected Pupil', exact: true }).click();
  await expect(dialog.getByLabel('Full name', { exact: true })).toHaveValue('Corrected Pupil');
  await dialog.getByLabel('Full name', { exact: true }).fill('');
  await dialog.getByRole('button', { name: 'Save student', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => backend.saves()).toBe(2);
  expect(backend.state().students[0]).toMatchObject({ name: '', dob: '', enrolled: '' });
});

test('a class teacher can sign a class once, print every pupil and remove the signature', async ({
  page,
}, testInfo) => {
  const backend = await fixture(page, 'Teacher');
  const state = backend.state();
  state.classes.push('BS 2');
  state.students.push(
    { ...state.students[0], id: 'S2', name: 'Second pupil' },
    { ...state.students[0], id: 'S3', name: 'Another class', classId: 'BS 2' },
  );
  state.settings.term = 2;
  await page.goto('/#/reports?student=S1');
  const edit = page.getByRole('button', { name: 'Edit report card', exact: true });
  await edit.click();
  const dialog = page.getByRole('dialog');
  const upload = dialog.getByLabel('Upload signature');
  await upload.setInputFiles({
    name: 'invalid.png',
    mimeType: 'image/png',
    buffer: Buffer.from('invalid'),
  });
  await expect(dialog.getByRole('alert')).toContainText('could not be read');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 320;
    const ctx = canvas.getContext('2d')!;
    ctx.font = 'italic 48px serif';
    ctx.fillText('Sample', 200, 180);
    return canvas.toDataURL().split(',')[1];
  });
  await upload.setInputFiles({
    name: 'sample.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  await expect(dialog.getByAltText('Class teacher’s signature')).toBeVisible();
  await expect.poll(() => backend.saves()).toBe(1);
  await page.setViewportSize({ width: 390, height: 844 });
  const editor = dialog.locator('.report-signature-editor');
  await expect(editor).toBeVisible();
  expect(await editor.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await editor.screenshot({ path: testInfo.outputPath('signature-editor.png') });
  await page.setViewportSize({ width: 1280, height: 900 });
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);
  expect(backend.state().verified).toContain('S1|2');
  await page.reload();
  const images = page.locator('.assessment-signature-line img');
  await expect(images).toHaveCount(1);
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.getByRole('button', { name: /Print selected class/ }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(images).toHaveCount(2);
  for (const img of await images.all()) {
    expect(
      await img.evaluate((el) => {
        const image = el as HTMLImageElement;
        const line = el.parentElement!;
        return (
          image.naturalWidth > 0 &&
          getComputedStyle(line).borderBottomStyle === 'dotted' &&
          Math.abs(line.getBoundingClientRect().bottom - image.getBoundingClientRect().bottom) <= 2
        );
      }),
    ).toBe(true);
  }
  await page
    .locator('.assessment-remarks-container')
    .first()
    .screenshot({ path: testInfo.outputPath('signature-print.png') });
  const pdf = await page.pdf({ preferCSSPageSize: true });
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
  await page.emulateMedia({ media: 'screen' });
  await page.getByLabel('Report class').selectOption('BS 2');
  await expect(images).toHaveCount(0);
  await edit.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.report-signature-editor')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByLabel('Report class').selectOption('BS 1');
  await edit.click();
  page.once('dialog', (d) => d.accept());
  await dialog.getByRole('button', { name: 'Remove signature' }).click();
  await expect.poll(() => backend.saves()).toBe(2);
  await page.reload();
  await expect(page.locator('.assessment-signature-line')).toBeVisible();
  await expect(images).toHaveCount(0);
});

test('student views drafts but only verified reports can print or save PDF', async ({ page }) => {
  const backend = await fixture(page, 'Student');
  const state = backend.state();
  state.settings.year = '2026/2027';
  state.settings.reportStamps = { '2026/2027|2': './crest.svg' };
  state.classSignatures = { 'BS 1': './crest.svg' };
  state.students.push({ ...state.students[0], id: 'S2', name: 'Private Classmate' });
  for (const subject of classSubjects('BS 1')) {
    state.grades[gradeKey('S1', 2, subject)] ??= { sba: 25, exam: 35, remark: '' };
    state.grades[gradeKey('S2', 2, subject)] = { sba: 50, exam: 50, remark: '' };
  }
  state.remarks['S1|2'] = 'Great progress this term.';
  state.conduct['S1|2'] = { attitudes: { conduct: 'EXEMPLARY' }, promotedTo: 'BS 2' };
  state.attendance['2026-10-19|2|S1'] = 'Present';
  await page.goto('/#/student/report-cards');
  const print = page.getByRole('button', { name: 'Print / Save PDF', exact: true });
  const report = page.locator('.student-report-view');
  const sheet = report.locator('.assessment-card-sheet');
  await expect(report.locator('.student-report-heading')).toContainText('Unverified');
  await expect(sheet).toHaveCount(0);
  await expect(report).toContainText('Draft feedback');
  await expect(report).toContainText('Unverified · View only');
  await expect(print).toBeDisabled();
  await expect(report.locator('a[download]')).toHaveCount(0);
  await page.emulateMedia({ media: 'print' });
  await expect(report.locator('.print-area')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(report).toBeVisible();
  await page.getByLabel('Report term', { exact: true }).selectOption('2');
  await expect(sheet).toContainText('BASIC SCHOOL ASSESSMENT CARD');
  await expect(report.locator('.student-report-heading')).toHaveCount(0);
  await expect(sheet).toContainText('Term 2 (2026/2027)');
  await expect(sheet).toContainText('2nd of 2');
  await expect(
    sheet.locator('tr').filter({ hasText: 'English Language' }).locator('td'),
  ).toHaveText(['English Language', '35', '45', '80', '2nd', 'Verified feedback']);
  await expect(sheet).toContainText('TOTAL / AGGREGATE');
  await expect(sheet).toContainText('EXEMPLARY');
  await expect(sheet).toContainText('ATTENDANCE: 1 OUT OF 1 SESSIONS');
  await expect(sheet).toContainText('PROMOTED TO: BS 2');
  await expect(sheet).toContainText('Great progress this term.');
  await expect(sheet.getByAltText('Official school stamp for 2026/2027, term 2')).toBeVisible();
  await expect(sheet.getByAltText('Class teacher’s signature')).toBeVisible();
  await expect(report).not.toContainText('Private Classmate');
  await expect(report).toContainText('Verified feedback');
  await expect(report).toContainText('Verified by the school');
  await expect(print).toBeEnabled();
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = 'true';
    };
  });
  await print.click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'true');
  await page.emulateMedia({ media: 'print' });
  await expect(report.locator('.print-area')).toBeVisible();
  await expect(report.getByText('Verified feedback')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width: 390, height: 844 });
  const preview = report.locator('.report-print-stack');
  const overflow = () => preview.evaluate((el) => el.scrollWidth - el.clientWidth);
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  await report.getByRole('button', { name: 'Enlarge' }).click();
  await expect.poll(overflow).toBeGreaterThan(0);
  await report.getByRole('button', { name: 'Fit to screen' }).click();
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  // Revoking verification must restore view-only access after the next load.
  backend.state().verified = [];
  backend.state().settings.term = 2;
  await page.reload();
  await expect(report).toContainText('Verified feedback');
  await expect(sheet).toHaveCount(0);
  await expect(report.locator('.student-report-heading')).toContainText('Unverified');
  await expect(print).toBeDisabled();
  await page.emulateMedia({ media: 'print' });
  await expect(report.locator('.print-area')).toBeHidden();
});
