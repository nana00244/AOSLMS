import { test, expect, type Page } from '@playwright/test';
import { emptyState } from '../src/emptyState';
import { applyChanges, projectWorkspace } from '../src/backendAccess';
import { workspaceSchema } from '../src/validation';

async function fixture(page: Page, role: 'Administrator' | 'Student') {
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
    classes: [],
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

test('student views drafts but only verified reports can print or save PDF', async ({ page }) => {
  const backend = await fixture(page, 'Student');
  await page.goto('/#/student/report-cards');
  const print = page.getByRole('button', { name: 'Print / Save PDF', exact: true });
  const report = page.locator('.student-report-view');
  await expect(report).toContainText('Draft feedback');
  await expect(report).toContainText('Unverified · View only');
  await expect(print).toBeDisabled();
  await expect(report.locator('a[download]')).toHaveCount(0);
  await page.emulateMedia({ media: 'print' });
  await expect(report.locator('.print-area')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(report).toBeVisible();
  await page.getByLabel('Report term', { exact: true }).selectOption('2');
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
  // Revoking verification must restore view-only access after the next load.
  backend.state().verified = [];
  backend.state().settings.term = 2;
  await page.reload();
  await expect(report).toContainText('Verified feedback');
  await expect(print).toBeDisabled();
  await page.emulateMedia({ media: 'print' });
  await expect(report.locator('.print-area')).toBeHidden();
});
