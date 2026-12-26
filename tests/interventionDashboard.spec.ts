import { test, expect, type Page } from '@playwright/test';
import { seed } from '../src/data';
import { mockWorkspace } from './helpers/workspace';

import type { ReviewState } from '../src/interventions/reviewSync';
function reviewCloud() {
  return { records: new Map<string, ReviewState[]>(), fail: false };
}
async function load(
  page: Page,
  role: 'Administrator' | 'Teacher' = 'Teacher',
  cloud = reviewCloud(),
) {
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
      case 'intervention-reviews': {
        if (cloud.fail) return route.fulfill({ status: 503, json: { error: 'Unavailable' } });
        expect(body.role).toBe(role);
        const key = role + body.day;
        const current = new Map((cloud.records.get(key) ?? []).map((row) => [row.key, row]));
        for (const change of body.changes) {
          const old = current.get(change.key);
          if (!old || change.at > old.at || (change.at === old.at && !change.reviewed))
            current.set(change.key, change);
        }
        const states = Array.from(current.values());
        cloud.records.set(key, states);
        return ok({ day: body.day, states });
      }
      case 'save-impact':
        return ok([
          {
            school: 'school',
            year: body.year,
            term: body.term,
            metrics: body.expected,
            shared: body.shared,
            published_at: profile.asOf,
          },
        ]);
      case 'intervention-dashboard':
        return denied
          ? route.fulfill({ status: 403, json: { error: 'Denied' } })
          : ok({ ...profile, pupils: state.students.map(({ id, classId }) => ({ id, classId })) });
      case 'learner-profile':
        return ok(profile);
      case 'family-entry':
        family.unshift(body.entry);
        return ok(body.entry);
      case 'save-plan': {
        const saved = { ...body.plan, updatedAt: new Date().toISOString() };
        profile.plans.unshift(saved);
        return ok(saved);
      }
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
test('Intervention dashboard syncs marks and undo across two independent devices and retains offline changes after a failed save', async ({
  page,
  browser,
  baseURL,
}) => {
  const second = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  try {
    const phone = await second.newPage();
    const cloud = reviewCloud();
    const { board, pupil } = await load(page, 'Teacher', cloud);
    const laptop = board;
    await laptop.getByRole('button', { name: /Daily action list/ }).click();
    await laptop.getByRole('button', { name: 'Mark reviewed' }).first().click();
    const stored = () => Array.from(cloud.records.values()).flat();
    await expect.poll(() => stored().length).toBe(1);
    expect(JSON.stringify(stored())).not.toContain(pupil.id);
    expect(stored()[0].key).toMatch(/^[a-f0-9]{64}$/);
    const { board: mobile } = await load(phone, 'Teacher', cloud);
    await mobile.getByRole('button', { name: /Daily action list/ }).click();
    await expect(mobile.getByRole('button', { name: 'Undo review' })).toHaveCount(1);
    await mobile.getByRole('button', { name: 'Undo review' }).click();
    await expect.poll(() => stored()[0].reviewed).toBe(false);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(laptop.getByRole('button', { name: 'Mark reviewed' })).toHaveCount(2);
    await second.setOffline(true);
    await mobile.getByRole('button', { name: 'Mark reviewed' }).first().click();
    await expect(mobile.getByText(/review change saved on this device/)).toBeVisible();
    await laptop.getByRole('button', { name: 'Mark reviewed' }).last().click();
    await expect.poll(() => stored().length).toBe(2);
    cloud.fail = true;
    await second.setOffline(false);
    await expect(mobile.getByText(/review change saved on this device/)).toBeVisible();
    await phone.goto('/#/');
    await expect(phone.locator('.ir-panel').getByText(/waiting to sync/)).toBeVisible();
    cloud.fail = false;
    await phone.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => stored().filter((c) => c.reviewed).length, { timeout: 12000 }).toBe(2);
    await expect(
      phone.locator('.ir-panel').getByText(/All current reminders reviewed/),
    ).toBeVisible();
    await laptop.getByRole('button', { name: 'Refresh' }).click();
    await expect(laptop.getByRole('button', { name: 'Undo review' })).toHaveCount(2);
  } finally {
    await second.close();
  }
});
test('Intervention dashboard migrates a same-day device review without overriding a newer cloud undo', async ({
  page,
}) => {
  const cloud = reviewCloud();
  const { board, pupil } = await load(page, 'Teacher', cloud);
  const seedLegacy = async () =>
    page.evaluate(
      async (student) => {
        const token = JSON.stringify([
          'today',
          student.classId,
          JSON.stringify([
            student.id,
            'b7-math-add-fractions',
            'd6363ef1-abb7-4eaa-951a-a3989740b422',
          ]),
          'Reassessment',
          '2026-10-10',
          '2026-10-01T10:00:00Z',
          '2026-10-01',
          ['all', 'gap', 'immediate', 'overdue'],
        ]);
        return new Promise<boolean>((resolve, reject) => {
          const open = indexedDB.open('aos-offline-learning', 1);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('entries', 'readwrite');
            const entries = tx.objectStore('entries');
            const read = entries.getAllKeys();
            let found = false;
            read.onsuccess = () => {
              const key = read.result.find(
                (k) => String(k).includes('interventions-v1') && !String(k).endsWith(':reviewed'),
              );
              if (!key) return;
              found = true;
              entries.put(
                { day: new Date().toISOString().slice(0, 10), tokens: [token] },
                key + ':reviewed',
              );
            };
            tx.oncomplete = () => {
              db.close();
              resolve(found);
            };
            tx.onabort = () => reject(tx.error);
          };
        });
      },
      { id: pupil.id, classId: pupil.classId },
    );
  await expect.poll(seedLegacy).toBe(true);
  await page.reload();
  await board.getByRole('button', { name: /Daily action list/ }).click();
  await expect(board.getByRole('button', { name: 'Undo review' })).toHaveCount(1);
  await expect.poll(() => [...cloud.records.values()].flat().length).toBe(1);
  await board.getByRole('button', { name: 'Undo review' }).click();
  await expect.poll(() => [...cloud.records.values()].flat()[0].reviewed).toBe(false);
  await seedLegacy();
  await page.reload();
  await expect(board.getByText(/2 actions · 2 to review/)).toBeVisible();
  await expect(board.getByText(/waiting to sync/)).toHaveCount(0);
  await expect(board.getByRole('button', { name: 'Mark reviewed' })).toHaveCount(2);
});

test('teacher schedules a baseline and records a gap decision without closing the gap', async ({
  page,
}) => {
  const { board } = await load(page);
  await board.getByRole('button', { name: 'Record decision' }).click();
  await board.getByLabel('Support route').selectOption('Refer to headteacher');
  await board.getByLabel('Reason and next step').fill('Review fraction strips together.');
  await board.getByRole('button', { name: 'Approve decision' }).click();
  await expect(board.getByText(/Owner · You/)).toBeVisible();
  await expect(board.getByText(/Review fraction strips together/).first()).toBeVisible();
  await board.getByText(/Assessment coverage ·/).click();
  const item = board.locator('.coord-item').first();
  await expect(item.getByRole('link', { name: 'Open diagnostic' })).toHaveAttribute(
    'href',
    /student=.*skill=/,
  );
  await item.getByRole('button', { name: 'Schedule baseline' }).click();
  await item.getByRole('button', { name: 'Approve decision' }).click();
  await expect(board.locator('.coord-item').first()).toContainText('Baseline check · Start');
  await expect(board.getByText('Decision history · 1')).toBeVisible();
});

test('Headteachers review follow-up coverage and approve a school snapshot', async ({ page }) => {
  const { board } = await load(page, 'Administrator');
  const centre = board.locator('.impact');
  await centre.locator('summary').click();
  await expect(centre.getByText('Improved / reassessed')).toBeVisible();
  await centre.getByLabel('Class scope').selectOption({ index: 1 });
  await expect(centre.getByText('Clear both filters', { exact: false })).toBeVisible();
  await centre.getByLabel('Class scope').selectOption({ index: 0 });
  page.once('dialog', (d) => d.accept());
  await centre.getByRole('button', { name: 'Approve school snapshot' }).click();
  await expect(centre.getByText('Snapshot approved.')).toBeVisible();
  await expect(centre.getByText(/Approved school snapshots/)).toBeVisible();
});
