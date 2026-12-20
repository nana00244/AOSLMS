import { test, expect, type Page } from '@playwright/test';
import { seed } from '../src/data';
import { mockWorkspace } from './helpers/workspace';

async function load(page: Page, role: 'Administrator' | 'Teacher' = 'Teacher') {
  const state = seed();
  const teacher = state.users.find((u) => u.role === 'Teacher')!;
  const classId = teacher.classes[0];
  teacher.classAllowedSubjects = { [classId]: ['sub_math'] };
  const pupil = state.students.find((s) => s.classId === classId && s.status === 'Active')!;
  const studentId = pupil.id;
  const skillId = 'b7-math-add-fractions';
  const core = { studentId, classId, subject: 'Mathematics' };
  const plan = {
    ...core,
    id: 'd6363ef1-abb7-4eaa-951a-a3989740b422',
    document: {
      kind: 'support',
      skillId,
      baseline: {
        skillId,
        studentId,
        date: '2026-10-01',
        source: 'Diagnostic',
        recordedAt: '2026-10-01T10:00:00Z',
        correct: 1,
        total: 5,
      },
      lesson: 'Use paper strips to add fractions.',
      reviewedBy: 'Teacher',
      reviewedOn: '2026-10-02',
      deliveredOn: '2026-10-03',
      reassessOn: '2026-10-10',
      retainOn: '2026-10-26',
    },
  };
  const activity = {
    ...core,
    id: 'fa17e33c-79c6-41a3-a01d-bd01424d60db',
    year: state.settings.year,
    skillId,
    planId: plan.id,
    kind: 'Activity',
    channel: 'Paper',
    language: 'Twi',
    message: 'Practise at home with paper strips.',
    date: '2026-10-06',
    due: '2026-10-12',
  };
  const family = [activity];
  const profile = {
    ...core,
    plans: [plan],
    attempts: [],
    asOf: new Date().toISOString(),
    gapStarts: [{ studentId, skillId, since: '2026-10-01' }],
    family,
    years: [],
    bece: [],
  };
  await mockWorkspace(page, state, role);
  let denied = false;
  await page.route('**/functions/v1/learning-hub', async (route) => {
    const body = route.request().postDataJSON();
    const ok = (json: unknown) => route.fulfill({ json });
    switch (body.action) {
      case 'intervention-dashboard':
        return denied
          ? route.fulfill({ status: 403, json: { error: 'Denied' } })
          : ok({ ...profile, pupils: state.students.map(({ id, classId }) => ({ id, classId })) });
      case 'learner-profile':
        return ok(profile);
      case 'family-entry':
        family.unshift(body.entry);
        return ok(body.entry);
      case 'plans':
        return ok([plan]);
      case 'load':
        return ok({ plans: [plan], attempts: [], readings: [], lessons: [], assignments: [] });
      default:
        return ok([]);
    }
  });
  await page.goto('/#/interventions');
  const board = page.locator('.iv-board');
  await expect(board.getByText('1 learner · 2 actions')).toBeVisible({ timeout: 30000 });
  return {
    board,
    family,
    pupil,
    activity,
    teacher,
    resolveGap: () => {
      plan.document.baseline.correct = 5;
      profile.gapStarts = [];
    },
    deny: () => {
      denied = true;
    },
  };
}

test('Intervention dashboard filters, prints the selected work and opens the matching plan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { board, pupil } = await load(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await board.getByRole('searchbox').fill('absent-record');
  await expect(board.getByText(/No actions match/)).toBeVisible();
  await board.getByRole('searchbox').fill(pupil.name);
  await board.getByRole('button', { name: /Overdue checks/ }).click();
  await expect(board.locator('article')).toHaveCount(1);
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.sheet = document.querySelector('.iv-print')?.textContent ?? '';
    };
  });
  await board.getByRole('button', { name: 'Print checklist' }).click();
  const sheet = await page.locator('body').getAttribute('data-sheet');
  expect(sheet).toContain(pupil.name);
  expect(sheet).not.toContain('Family reply');
  await board.getByRole('link', { name: 'Reassess' }).click();
  await expect(page.getByText('Use paper strips to add fractions.')).toBeVisible();
  await page.goBack();
  await expect(board.getByRole('button', { name: /Overdue checks/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
test('Intervention dashboard opens the exact family activity and respects a queued offline reply', async ({
  page,
}) => {
  const { board, family, activity } = await load(page);
  await board.getByRole('link', { name: 'Record reply' }).click();
  const record = page.locator('.lp-home');
  await expect(record.getByLabel('Original activity')).toHaveValue(activity.id);
  await expect(record.getByLabel('Entry type')).toHaveValue('Response');
  await page.context().setOffline(true);
  await record.locator('textarea').fill('Family practised together.');
  await record.getByRole('button', { name: /Save response/ }).click();
  await expect(record.getByText(/Pending sync/).last()).toBeVisible();
  await page.goto('/#/interventions');
  await expect(board.getByText(/Offline\./)).toBeVisible();
  await expect(board.getByRole('link', { name: 'Record reply' })).toHaveCount(0);
  await expect(board.getByRole('link', { name: 'Reassess' })).toBeVisible();
  await page.context().setOffline(false);
  await expect.poll(() => family.length, { timeout: 15000 }).toBe(2);
  await expect(board.getByText(/waiting to sync/)).toHaveCount(0);
  await expect(board.getByRole('link', { name: 'Record reply' })).toHaveCount(0);
});
test('Intervention dashboard removes cached actions when access changes', async ({ page }) => {
  const { board, deny } = await load(page);
  deny();
  await board.getByRole('button', { name: 'Refresh' }).click();
  await expect(board.getByText(/Access changed/)).toBeVisible();
  await expect(board.locator('article')).toHaveCount(0);
});
test('Intervention dashboard gives teachers a printable daily list, remembers reviews offline and resets at Ghana midnight', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-11-01T23:58:00Z') });
  await page.setViewportSize({ width: 390, height: 840 });
  const { board, pupil } = await load(page);
  await page.goto('/#/');
  const panel = page.locator('.ir-panel');
  await expect(panel.getByText('2 actions to review')).toBeVisible();
  await expect(panel.getByText(/Headteacher alerts/)).toHaveCount(0);
  await expect(panel.locator('.ir-preview').first()).toContainText(pupil.name);
  await panel.getByRole('link', { name: 'Open daily list' }).click();
  await expect(board.getByRole('heading', { name: 'Daily action list' })).toBeVisible();
  await expect(board.getByRole('button', { name: /Headteacher alerts/ })).toHaveCount(0);
  await expect(board.locator('article').first()).toContainText('Overdue check');
  await board.getByRole('button', { name: 'Mark reviewed' }).first().click();
  await expect(board.locator('article').last()).toContainText('Reviewed today');
  await page.context().setOffline(true);
  await page.goto('/#/');
  await expect(panel.getByText('1 action to review')).toBeVisible();
  await panel.getByRole('link', { name: 'Open daily list' }).click();
  await expect(board.getByRole('button', { name: 'Undo review' })).toBeVisible();
  await page.clock.fastForward(130000);
  await expect(board.locator('.ir-guide')).toContainText('2026-11-02');
  await expect(board.getByRole('button', { name: 'Mark reviewed' })).toHaveCount(2);
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.list = document.querySelector('.iv-print')?.textContent ?? '';
    };
  });
  await board.getByRole('button', { name: 'Print checklist' }).click();
  expect(await page.locator('body').getAttribute('data-list')).toContain(
    'Daily action list · 2026-11-02',
  );
  await page.goto('/#/interventions?list=alerts');
  await expect(board.getByRole('heading', { name: 'All actions' })).toBeVisible();
});
test('Intervention dashboard alerts headteachers, identifies the assigned teacher and clears a recovered skill', async ({
  page,
}) => {
  const { board, teacher, resolveGap } = await load(page, 'Administrator');
  await page.goto('/#/');
  const panel = page.locator('.ir-panel');
  await expect(panel.getByText('1 persistent gap to review')).toBeVisible();
  await panel.getByRole('link', { name: 'Review alerts' }).click();
  await expect(board.locator('article')).toHaveCount(1);
  await expect(board.locator('article')).toContainText('Since 2026-10-01 · 7-day alert');
  await expect(board.locator('article')).toContainText('Follow up with ' + teacher.name);
  await board.getByRole('button', { name: 'Mark reviewed' }).click();
  await board.getByRole('button', { name: 'Undo review' }).click();
  await expect(board.getByRole('button', { name: 'Mark reviewed' })).toBeVisible();
  resolveGap();
  await board.getByRole('button', { name: 'Refresh' }).click();
  await expect(board.getByText(/No persistent gaps/)).toBeVisible();
  await board.getByRole('button', { name: /Daily action list/ }).click();
  await expect(board.locator('article')).toHaveCount(2);
});
