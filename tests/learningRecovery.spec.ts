import { expect, test } from '@playwright/test';
import { mockWorkspace } from './helpers/workspace';
import type { PlanRecord } from '../src/studyApi';
import type { HubSnapshot } from '../src/learningHub/types';

test('recovery links a paper result to individual teaching, practice and paired checks', async ({
  page,
}) => {
  test.setTimeout(90000);
  // Monday approval and follow-ups outside vacation, independent of the CI weekday.
  const day = (daysAgo: number) =>
    new Date(Date.parse('2026-11-16T10:00:00Z') - daysAgo * 86400000);
  await page.clock.setFixedTime(day(35));
  const workspace = await mockWorkspace(page);
  const records = new Map<string, PlanRecord>();
  const hub: HubSnapshot = { lessons: [], assignments: [], attempts: [], readings: [] };
  await page.route('**/functions/v1/learning-hub', async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === 'plans') return route.fulfill({ json: [...records.values()] });
    if (body.action === 'save-plan') {
      const plan: PlanRecord = body.plan;
      expect(plan.updatedAt).toBe(records.get(plan.id)?.updatedAt);
      const saved = { ...plan, updatedAt: new Date().toISOString() };
      records.set(plan.id, saved);
      return route.fulfill({ json: saved });
    }
    if (body.action === 'assign') {
      const assignment = {
        ...body,
        id: body.operationId,
        createdBy: workspace.state().users.find((u) => u.role === 'Administrator')!.id,
        createdAt: new Date().toISOString(),
      };
      hub.assignments.push(assignment);
      return route.fulfill({ json: assignment });
    }
    return route.fulfill({ json: hub });
  });
  await page.goto('/#/learning-recovery');
  const recovery = page.locator('.lr');
  const button = (name: RegExp) => recovery.getByRole('button', { name });
  await expect(button(/^Save diagnostic/)).toBeVisible({ timeout: 30000 });
  await recovery.getByLabel('Level', { exact: true }).selectOption('B7');
  await recovery.getByLabel(/Indicator ·/).selectOption('b7-math-add-fractions');
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.paper = document.querySelector('.lr-sheet')?.textContent ?? '';
    };
  });
  await recovery.getByText('Preview questions and teacher key').click();
  await button(/Print worksheet/).click();
  const paper = await page.locator('body').getAttribute('data-paper');
  expect(paper).toContain('B7.1.3.2');
  expect(paper).not.toContain('teacher key');
  await recovery.getByLabel(/Correct out of/).fill('1');
  await button(/^Save diagnostic/).click();
  await expect(button(/^Groups/)).toContainText('1');
  await button(/Learner profiles/).click();
  await expect(recovery.getByText(/Suggested prerequisite/)).toBeVisible();
  await button(/^Groups/).click();
  await page.context().setOffline(true);
  await recovery.locator('summary').filter({ hasText: 'Reteach' }).click();
  await recovery.getByText('Prerequisite checks and practical activities').click();
  await recovery.getByLabel('Quick prerequisite check').selectOption('2');
  await recovery.getByLabel('Teacher finding').selectOption('Needs practice');
  await recovery.getByLabel('What did learners show?').fill('Halves and sixths need matching.');
  await recovery.getByLabel('Available materials').selectOption('Paper');
  await button(/Use draw and show/).click();
  await expect(recovery.getByLabel('Selected demonstration')).toHaveValue(/identical strips/);
  await recovery.getByLabel(/I have reviewed/).check();
  await button(/Approve and schedule/).click();
  await expect(recovery.getByText('Intervention effectiveness')).toBeVisible();
  const plan = recovery.locator('summary').filter({ hasText: 'B7.1.3.2' });
  await plan.click();
  await button(/Assign practice/).click();
  await expect(recovery.getByText(/Practice waiting to sync for/)).toBeVisible();
  expect(hub.assignments).toHaveLength(0);
  await button(/Confirm lesson taught/).click();
  await expect(recovery.getByText(/Record an independent check from/)).toBeVisible();
  await expect(recovery.locator('.lr-sync')).toContainText('3 waiting to sync');
  await page.context().setOffline(false);
  await expect(recovery.locator('.lr-sync')).toContainText('All local changes synced');
  await expect(recovery.getByText(/Practice already assigned/)).toBeVisible();
  expect(hub.assignments[0]).toMatchObject({
    lessonId: 'b7-math-add-fractions',
    studentIds: [[...records.values()][0].studentId],
  });
  await page.clock.setFixedTime(day(27));
  await page.reload();
  await button(/^Follow-up/).click({ timeout: 30000 });
  await plan.click();
  await recovery.getByText('Reschedule reassessment', { exact: true }).click();
  await recovery.getByLabel('Reason for change').selectOption('Learner absent');
  await recovery.getByLabel('New school date').fill('2026-10-21');
  await button(/Save new date/).click();
  await expect(plan).toContainText('2026-10-21');
  await expect(recovery.locator('.lr-sync')).toContainText('All local changes synced');
  const shifted = [...records.values()].find((p) => p.document.kind === 'support')!;
  expect(shifted.document.reassessment).toBeUndefined();
  await page.clock.setFixedTime(day(25));
  await page.reload();
  await button(/^Follow-up/).click();
  await plan.click();
  await recovery.getByLabel(/Correct out of/).fill('3');
  await recovery.getByLabel(/How well did/).selectOption('Helpful');
  await button(/Save reassessment/).click();
  await expect(recovery.getByText('Reassessment feedback · Helpful')).toBeVisible();
  await expect(plan).toContainText('Retention');
  await expect(recovery.locator('.lr-sync')).toContainText('All local changes synced');
  await page.clock.setFixedTime(day(1));
  await page.reload();
  await button(/^Follow-up/).click({ timeout: 30000 });
  await plan.click();
  await recovery.getByLabel(/Correct out of/).fill('2');
  await button(/Save retention/).click();
  await expect(plan).toContainText('Complete');
  await expect(recovery.getByText(/All local changes synced/)).toBeVisible();
  await expect(recovery.locator('.lr-impact').first()).toContainText('+67 pp');
  expect(records.size).toBe(2);
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await recovery.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test('JHS mapped marks and alternative worksheets follow the selected pupil and skill', async ({
  page,
}) => {
  const workspace = await mockWorkspace(page);
  const pupil = workspace.state().students.find((s) => s.status === 'Active')!;
  const records = new Map<string, PlanRecord>();
  const skill = 'nacca-english language-b7-3-1-6-1';
  await page.route('**/functions/v1/learning-hub', async (route) => {
    const body = route.request().postDataJSON();
    const ok = (json: unknown) => route.fulfill({ json });
    if (body.action === 'plans') return ok([...records.values()]);
    if (body.action === 'save-plan') {
      const saved = { ...body.plan, updatedAt: new Date().toISOString() };
      records.set(saved.id, saved);
      return ok(saved);
    }
    if (body.action === 'learner-profile')
      return ok({
        studentId: pupil.id,
        classId: pupil.classId,
        plans: [...records.values()],
        attempts: [],
        family: [],
        years: [],
        bece: [],
        asOf: new Date().toISOString(),
      });
    return ok({ lessons: [], assignments: [], attempts: [], readings: [] });
  });
  const params = new URLSearchParams({ student: pupil.id, subject: 'English Language', skill });
  await page.goto('/#/learning-recovery?' + params);
  const root = page.locator('.lr');
  await expect(root.getByText(/NaCCA curriculum · PDF page 55/)).toBeVisible({ timeout: 30000 });
  await root.getByText('Preview questions and teacher key').click();
  await expect(root.getByText(/Ama swept the room/).first()).toBeVisible();
  await root.getByRole('button', { name: 'Use alternative form' }).click();
  await expect(root.getByText(/The cooks served lunch/).first()).toBeVisible();
  await root.getByLabel(/Correct out of/).fill('1');
  await root.getByRole('button', { name: 'Save diagnostic' }).click();
  await expect.poll(() => records.size).toBe(1);
  expect(([...records.values()][0].document.result as { itemIds: string[] }).itemIds[0]).toMatch(
    /-3-0$/,
  );
  await root.getByText('Link a question or marking criterion').click();
  await root.getByLabel('Evidence source').selectOption('Teacher observation');
  await root.getByLabel('Task title').fill('Oral presentation');
  await root.getByLabel('Question or criterion').fill('Use passive voice');
  await root.getByLabel('Marks earned').fill('4');
  await root.getByLabel('Marks available').fill('5');
  await root.getByLabel(/I checked that/).check();
  await root.getByRole('button', { name: 'Approve skill evidence' }).click();
  await expect.poll(() => records.size).toBe(2);
  await page.goto('/#/learner-profile?' + params);
  const profile = page.locator('.lp-page');
  await expect(
    profile
      .getByRole('listitem')
      .filter({ hasText: 'Oral presentation' })
      .getByText(/Use passive voice/),
  ).toBeVisible({ timeout: 20000 });
  await profile.getByText('Review mastery', { exact: true }).click();
  await profile.getByLabel('Teacher judgement').selectOption('yes');
  await profile
    .getByLabel('Evidence for your judgement')
    .fill('Explained the change of voice independently');
  await profile.getByRole('button', { name: 'Save mastery review' }).click();
  await expect.poll(() => records.size).toBe(3);
  expect([...records.values()][2].document).toMatchObject({
    purpose: 'Mastery',
    route: 'Mastery confirmed',
    skillId: skill,
  });
});
