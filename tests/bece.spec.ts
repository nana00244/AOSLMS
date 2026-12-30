import { test, expect } from '@playwright/test';
import { mockWorkspace } from './helpers/workspace';
import { seed } from '../src/data';
import type { Attempt } from '../src/bece/types';

test('learner resumes a timed mock, submits at deadline, reviews and receives a teacher mark', async ({
  page,
}) => {
  test.setTimeout(100000);
  const state = seed();
  const backend = await mockWorkspace(page, state, 'Student');
  const studentId = state.users.find((u) => u.role === 'Student')!.studentId;
  const history: Attempt[] = [];
  let firstSubmission: string | undefined;
  let releaseHistory!: () => void;
  const delayed = new Promise<void>((resolve) => (releaseHistory = resolve));
  let hold = false;
  await page.route('**/functions/v1/learning-hub', async (route) => {
    const data = route.request().postDataJSON();
    if (data.action === 'exam-forms')
      return route.fulfill({
        json: Array.from({ length: 5 }, () => ({ approvals: 0, flagged: false })),
      });
    if (hold && data.action === 'bece-history') {
      await delayed;
      return route.fulfill({ json: [] });
    }
    if (data.action === 'bece-history') return route.fulfill({ json: history });
    if (data.action === 'bece-submit') {
      const a = data.attempt;
      if (!firstSubmission) {
        firstSubmission = a.id;
        return route.fulfill({ status: 503, json: { error: 'Temporarily offline' } });
      }
      const row = {
        ...a,
        correct: a.answers.filter((v: number | null) => v === 0).length,
        studentId,
        submittedAt: new Date().toISOString(),
      };
      history.push(row);
      return route.fulfill({ json: row });
    }
    // Switching accounts may start dashboard requests on the same endpoint.
    if (data.action !== 'bece-mark') return route.fallback();
    const row = history.find((a) => a.id === data.id);
    if (!row) throw Error('No submitted BECE attempt for mark ' + data.id);
    Object.assign(row, {
      marks: data.marks,
      feedback: data.feedback,
      markedAt: new Date().toISOString(),
    });
    return route.fulfill({ json: row });
  });
  await page.goto('/#/bece-preparation');
  const root = page.locator('.bc');
  const click = (name: string) => root.getByRole('button', { name, exact: true }).click();
  await click('Start timed mock');
  await root.locator('.bc-options button').first().click();
  await click('Flag for review');
  await click('Next');
  await page.reload();
  await expect(root.getByText('39 unanswered')).toBeVisible();
  await expect(root.getByRole('button', { name: 'Question 1 flagged answered' })).toBeVisible();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('aos.bece.v1.'))!;
    const draft = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...draft, deadline: Date.now() - 100 }));
  });
  hold = true;
  await page.reload();
  await expect(root.getByText(/Your submission is locked/)).toBeVisible();
  await expect(root.locator('.bc-options button').first()).toBeDisabled();
  await click('Retry submission');
  await expect(root.getByText('Answer review')).toBeVisible();
  expect(history[0].id).toBe(firstSubmission);
  hold = false;
  releaseHistory();
  expect(history.length).toBe(1);
  await click('Readiness');
  await expect(root.getByText('Seven-day revision timetable')).toBeVisible();
  await expect(root.getByRole('button', { name: 'Practise', exact: true })).toHaveCount(7);
  await click('School choices');
  await root.getByLabel('School and code').fill('Example school');
  await root.getByLabel('Programme', { exact: true }).fill('Science');
  await root.getByLabel(/Day or boarding/).fill('Day');
  await click('Add to shortlist');
  await expect(root.getByText(/1. Example school/)).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await root.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await click('Practice');
  await click('Open written task');
  await root.getByLabel('Written response').fill('My working');
  await click('Submit written response');
  await expect(root.getByText('Awaiting marking')).toBeVisible();
  await backend.login('Administrator');
  await page.goto('/#/bece-preparation');
  await click('Results & marking');
  await click('Mark response');
  await root.getByLabel(/Marks out of/).fill('1');
  await root.getByLabel('Feedback').fill('Show each step.');
  await click('Save mark');
  await expect(root.getByText(/Teacher feedback/)).toBeVisible();
  await backend.login('Student');
  await page.goto('/#/bece-preparation');
  await click('Results');
  await root
    .locator('.bc-line')
    .filter({ hasText: 'written' })
    .getByRole('button', { name: 'Review' })
    .click();
  await expect(root.getByText(/Show each step/)).toBeVisible();
});

test('Form E stays locked offline and uploads on reconnection', async ({ page, context }) => {
  const state = seed();
  await mockWorkspace(page, state, 'Student');
  const studentId = state.users.find((u) => u.role === 'Student')!.studentId;
  const rows: Attempt[] = [];
  await page.route('**/functions/v1/learning-hub', async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === 'bece-submit') {
      const row = { ...body.attempt, correct: 0, submittedAt: new Date().toISOString(), studentId };
      rows.push(row);
      return route.fulfill({ json: row });
    }
    return route.fulfill({ json: body.action === 'bece-history' ? rows : [] });
  });
  await page.goto('/#/bece-preparation');
  const root = page.locator('.bc');
  await root.getByLabel('Practice form').selectOption('4');
  await root.getByRole('button', { name: 'Start timed mock' }).click();
  await root.locator('.bc-options button').first().click();
  await context.setOffline(true);
  page.once('dialog', (d) => d.accept());
  await root.getByRole('button', { name: 'Submit answers' }).click();
  await expect(root.getByText(/Your submission is locked/)).toBeVisible();
  await root.getByRole('button', { name: 'Keep on device and close' }).click();
  await expect(root.getByText(/awaiting confirmation/)).toBeVisible();
  await context.setOffline(false);
  await expect.poll(() => rows.length, { timeout: 40000 }).toBe(1);
  expect(rows[0].questions[0]).toBe(160);
  expect(rows[0].conditions?.offline).toBe(true);
  await expect(root.getByText(/awaiting confirmation/)).toHaveCount(0);
});
