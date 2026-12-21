import { test, expect, type Page } from '@playwright/test';
import { seed } from '../src/data';
import { version } from '../src/bece/bank';
import { mockWorkspace } from './helpers/workspace';
import type { FamilyEntry } from '../src/learnerProfile/familyModel';

async function school(page: Page, role: 'Administrator' | 'Teacher' = 'Administrator') {
  const state = seed();
  const teacher = state.users.find((u) => u.role === 'Teacher')!;
  const room = teacher.classes[0];
  teacher.classAllowedSubjects = { [room]: ['sub_math'] };
  const pupil = state.students.find((s) => s.classId === room)!;
  const studentId = pupil.id;
  const when = '2026-10-01T10:00:00Z';
  const skillId = 'b7-math-add-fractions';
  const base = { studentId, classId: room, subject: 'Mathematics' };
  const plan = {
    ...base,
    id: 'd6363ef1-abb7-4eaa-951a-a3989740b422',
    document: {
      kind: 'support',
      skillId,
      baseline: {
        skillId,
        studentId,
        date: '2026-10-01',
        source: 'Diagnostic',
        recordedAt: when,
        correct: 1,
        total: 5,
      },
      lesson: 'Use folded paper to practise fractions.',
      reviewedBy: 'Class teacher',
      reviewedOn: '2026-10-02',
      deliveredOn: '2026-10-03',
      reassessOn: '2026-10-10',
      retainOn: '2026-10-26',
      reassessment: {
        date: '2026-10-10',
        recordedAt: '2026-10-10T09:10:00Z',
        correct: 3,
        total: 5,
      },
    },
  };
  const bece = [
    {
      ...base,
      id: 'test-mock',
      questions: [0, 1],
      answers: [0, 1],
      version,
      submittedAt: when,
      mode: 'drill',
      correct: 1,
      written: [],
    },
  ];
  const family: FamilyEntry[] = [];
  const attempts = [
    {
      id: 'a',
      studentId,
      lessonId: skillId,
      createdAt: '2026-09-27T09:10:00Z',
      score: 20,
      correct: 1,
      total: 5,
      assignmentId: null,
    },
  ];
  const plans = [plan];
  const profile = {
    studentId,
    classId: room,
    plans,
    bece,
    attempts,
    family,
    years: [
      {
        studentId,
        year: '2025/2026',
        term: 3,
        classId: room,
        subject: 'Mathematics',
        sba: 33,
        exam: 47,
      },
    ],
    asOf: when,
  };
  await mockWorkspace(page, state, role);
  await page.route('**/functions/v1/learning-hub', async (route) => {
    const body = route.request().postDataJSON();
    const ok = (json: unknown) => route.fulfill({ json });
    switch (body.action) {
      case 'learner-profile':
        return ok(profile);
      case 'family-entry': {
        const item = body.entry;
        if (!family.some((e) => e.id === item.id)) family.unshift(item);
        return ok(item);
      }
      case 'load':
        return ok({ plans, attempts, readings: [], lessons: [], assignments: [] });
      case 'plans':
        return ok(plans);
      case 'bece-history':
        return ok(bece);
      default:
        return ok([]);
    }
  });
  const url = '/#/learner-profile?student=' + encodeURIComponent(studentId);
  await page.goto(url);
  const root = page.locator('.lp-page');
  await expect(root.getByText('Skills and interventions')).toBeVisible({ timeout: 30000 });
  const click = (name: RegExp) => root.getByRole('button', { name }).first().click();
  return { root, click, family, studentId, room, url, plan };
}
test('Learner profile joins skill progress, assessments, historical marks and BECE review', async ({
  page,
}) => {
  const { root, click, studentId } = await school(page);
  await expect(root.getByText(/3\/5 · 60%/).first()).toBeVisible();
  await expect(root.getByText(/40 percentage points/)).toBeVisible();
  await root.getByText('Approved lesson').click();
  await expect(root.locator('.uls-plan').getByText(/Use folded paper/)).toBeVisible();
  await click(/Assessments/);
  await root.getByLabel('Reporting period').selectOption('2025/2026 · Term 3');
  await expect(root.getByRole('cell', { name: '80', exact: true })).toBeVisible();
  await click(/BECE/);
  await expect(root.getByText(/1 \/ 2 · 50%/).first()).toBeVisible();
  await root.getByRole('link', { name: 'Review attempt' }).click();
  await expect(page.getByRole('button', { name: 'Back to results' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to results' }).click();
  await expect(page.getByRole('combobox', { name: 'Learner', exact: true })).toHaveValue(studentId);
});
test('Learner profile opens selected recovery skill and limits teacher grade periods', async ({
  page,
}) => {
  const { root, click, studentId, room } = await school(page, 'Teacher');
  await click(/Assessments/);
  await expect(root.getByLabel('Reporting period').locator('option')).toHaveCount(1);
  await expect(root.getByRole('button', { name: 'English Language' })).toHaveCount(0);
  await click(/Skills & support/);
  await root.getByRole('link', { name: 'Check this skill' }).click();
  await expect(page.getByLabel('Class', { exact: true })).toHaveValue(room);
  await expect(page.getByLabel('Learner', { exact: true })).toHaveValue(studentId);
  await expect(page.getByLabel('Subject', { exact: true })).toHaveValue('Mathematics');
  await expect(
    page.locator('select').filter({ has: page.locator('option[value="b7-math-add-fractions"]') }),
  ).toHaveValue('b7-math-add-fractions');
});
test('Learner profile retains paper outreach and replies through offline navigation and syncs once', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { root, click, family, plan, url } = await school(page);
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
  await fits();
  await click(/Assessments/);
  await fits();
  await click(/BECE/);
  await fits();
  await click(/Family/);
  await fits();
  await page.context().setOffline(true);
  await root.getByLabel('Related intervention').selectOption(plan.id);
  await click(/Suggest activity/);
  await click(/Save activity/);
  await expect(root.getByText(/Pending sync/).last()).toBeVisible();
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.slip = document.querySelector('.lp-home-slip')?.textContent ?? '';
    };
  });
  await click(/Print activity/);
  const slip = await page.locator('body').getAttribute('data-slip');
  expect(slip).toContain('Return slip');
  expect(slip).not.toContain('Class teacher');
  await click(/Record response/);
  await root.locator('textarea').fill('We tried the example using paper.');
  await click(/Save response/);
  await expect(root.getByText('We tried the example using paper.')).toBeVisible();
  expect(family).toHaveLength(0);
  await page.goto('/#/attendance');
  await expect(root).toHaveCount(0);
  await page.goto(url);
  await click(/Family/);
  await expect(root.getByText('We tried the example using paper.')).toBeVisible();
  await page.context().setOffline(false);
  await expect.poll(() => family.length, { timeout: 15000 }).toBe(2);
  expect(family[0].replyTo).toBe(family[1].id);
  expect(family[0].planId).toBe(plan.id);
  await expect(root.getByText(/Pending sync/)).toHaveCount(0);
  await click(/Refresh profile/);
  await expect(root.getByText('We tried the example using paper.')).toBeVisible();
  await fits();
  expect(family).toHaveLength(2);
});
test('Learner profile excludes student accounts even on direct navigation', async ({ page }) => {
  await mockWorkspace(page, seed(), 'Student');
  await page.goto('/#/learner-profile');
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
  await expect(page.locator('.lp-page')).toHaveCount(0);
});

test('no-phone preferences and receipt survive offline sync without recording a response', async ({
  page,
}) => {
  const { root, click, family } = await school(page);
  await click(/Family/);
  await page.context().setOffline(true);
  await root.getByText(/Family contact preferences/).click();
  await root.getByLabel('Preferred home language').fill('Ewe');
  await click(/Save preferences/);
  await expect(root.getByLabel('Language', { exact: true })).toHaveValue('Ewe');
  await expect(root.getByLabel('Channel', { exact: true }).locator('option')).toHaveCount(2);
  await click(/Suggest activity/);
  await click(/Save activity/);
  await root.getByText(/Contact log/).click();
  await root.getByLabel('Delivery status').selectOption('Receipt confirmed');
  await click(/Log contact/);
  await expect(root.getByText(/Contact log · Receipt confirmed/)).toBeVisible();
  await expect(root.getByText(/1 awaiting response/)).toBeVisible();
  await page.context().setOffline(false);
  await expect.poll(() => family.length, { timeout: 15000 }).toBe(3);
  expect(family.find((e) => e.delivery)?.delivery?.activity).toBe(
    family.find((e) => e.kind === 'Activity')?.id,
  );
  expect(family.some((e) => e.kind === 'Response')).toBe(false);
});

test('Learner profile handover and reviewed local pack work offline and sync without private notes on paper', async ({
  page,
}) => {
  const { root, click, family } = await school(page);
  await root.getByText(/Start-of-year handover/).click();
  await expect(root.locator('.lp-handover')).toContainText('Retention by 2026-10-26');
  await click(/Assign new teacher/);
  await expect(root.getByLabel('Responsible staff')).toBeVisible();
  await click(/Family/);
  await page.context().setOffline(true);
  await root.getByLabel('Language', { exact: true }).fill('Twi');
  await root.getByLabel('Picture and oral home pack').selectOption('share');
  await click(/Load Twi draft/);
  await expect(root.locator('.lp-home textarea').last()).toHaveValue(/krataa/);
  await root
    .getByLabel('Home activity', { exact: false })
    .last()
    .fill('Local wording supplied by school');
  await root.getByLabel('Local language reviewer').fill('School reviewer');
  await click(/Save activity/);
  expect(family).toHaveLength(0);
  await root.getByLabel(/I confirm that the named/).check();
  await click(/Save activity/);
  await expect(root.getByText(/Pending sync/).last()).toBeVisible();
  await page.evaluate(() => {
    window.print = () => {
      const slip = document.querySelector('.lp-home-slip')!;
      document.body.dataset.slip = slip.textContent ?? '';
      document.body.dataset.pictures = String(slip.querySelectorAll('svg').length);
    };
  });
  await click(/Print activity/);
  const slip = await page.locator('body').getAttribute('data-slip');
  expect(slip).toContain('Fold one piece');
  expect(slip).toContain('Local wording');
  expect(slip).not.toContain('School reviewer');
  expect(await page.locator('body').getAttribute('data-pictures')).toBe('3');
  await page.context().setOffline(false);
  await click(/Refresh profile/);
  await expect.poll(() => family.length).toBe(1);
  expect(family[0].pack?.reviewer).toBe('School reviewer');
});

test('private-phone reminder and scheduled call use a consented family activity', async ({
  page,
}) => {
  const { root, click, family } = await school(page);
  await click(/Family/);
  await root.getByText(/Family contact preferences/).click();
  await root.getByLabel('Preferred home language').fill('English');
  await root.getByLabel('Phone access').selectOption('Basic phone');
  await root.getByLabel('Family permits calls or SMS').check();
  await root.getByLabel('Safe contact method').selectOption('SMS');
  await click(/Save preferences/);
  const date = await root.getByLabel('Date', { exact: true }).inputValue();
  expect(date).toMatch(/^20/);
  await root.getByLabel(/Telephone follow-up/).fill(date);
  await expect(root.getByLabel(/Telephone follow-up/)).toHaveValue(date);
  await click(/Suggest activity/);
  await click(/Save activity/);
  await expect.poll(() => family.some((e) => e.callOn === date)).toBe(true);
  await root.getByText('Optional SMS reminder').click();
  await root.getByLabel(/checked the family/).check();
  const link = root.getByRole('link', { name: 'Open SMS draft' });
  await expect(link).toHaveAttribute('href', /^sms:\?body=/);
  expect(await link.getAttribute('href')).not.toContain('Mathematics');
});
