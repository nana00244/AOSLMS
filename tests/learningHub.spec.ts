import { test, expect, type Page } from '@playwright/test';
import { seed, type Role } from '../src/data';
import { practiceHistoryKey } from '../src/nacca/practiceHistory';
import type { HubSnapshot, LearningLesson } from '../src/learningHub/types';

// The full curriculum is a large lazy module; allow its initial load separately
// from the shorter assertions that verify individual interactions.
test.setTimeout(60000);

const lesson: LearningLesson = {
  id: 'hub-test-lesson',
  title: 'Understanding equivalent fractions',
  subject: 'Mathematics',
  level: 'B7',
  strand: 'Number',
  standard: 'B7 Number: fractions',
  description: 'Compare equal parts of a whole.',
  body: [
    'One half and two quarters represent the same part of a whole.',
    'Multiply the numerator and denominator by the same non-zero number to make an equivalent fraction.',
  ],
  sourceUrl: 'https://nacca.gov.gh/',
  sourceTitle: 'NaCCA curriculum',
  questions: [
    {
      id: 'q1',
      prompt: 'Which fraction is equivalent to one half?',
      options: ['2/4', '1/4', '3/4'],
    },
    {
      id: 'q2',
      prompt: 'Which fraction is equivalent to two thirds?',
      options: ['2/6', '4/6', '3/4'],
    },
  ],
};
async function setup(page: Page, role: Role) {
  const state = seed();
  state.students = state.students.slice(0, 2).map((s, i) => ({
    ...s,
    id: `hub-student-${i}`,
    name: `Hub learner ${i + 1}`,
    classId: 'JHS 1',
  }));
  state.classes = ['JHS 1'];
  const owner = {
    ...state.users.find((u) => u.role === role)!,
    classes: role === 'Teacher' ? ['JHS 1'] : [],
    studentId: role === 'Student' ? state.students[0].id : undefined,
  };
  state.users = [owner];
  const hub: HubSnapshot = { lessons: [lesson], assignments: [], attempts: [], readings: [] };
  const requests: Record<string, any>[] = [];
  if (role === 'Student')
    hub.assignments.push({
      id: 'hub-assignment',
      lessonId: lesson.id,
      classId: 'JHS 1',
      studentIds: [state.students[0].id],
      dueDate: '2026-12-20',
      createdBy: 'teacher',
      createdAt: '2026-10-28T10:00:00Z',
    });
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
  }, owner);
  await page.route('https://*.supabase.co/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/functions/v1/workspace'))
      return route.fulfill({ json: { state, revision: 1 } });
    if (!url.includes('/functions/v1/learning-hub')) return route.fulfill({ json: {} });
    const body = route.request().postDataJSON();
    requests.push(body);
    if (body.action === 'load') return route.fulfill({ json: hub });
    if (body.action === 'assign') {
      const assignment = {
        id: `assignment-${hub.assignments.length}`,
        ...body,
        studentIds: body.studentIds || state.students.map((s) => s.id),
        createdBy: owner.id,
        createdAt: new Date().toISOString(),
      };
      hub.assignments.push(assignment);
      return route.fulfill({ json: assignment });
    }
    if (body.action === 'complete-reading') {
      const reading = {
        id: 'reading-1',
        lessonId: body.lessonId,
        assignmentId: body.assignmentId || null,
        studentId: owner.studentId!,
        createdAt: new Date().toISOString(),
      };
      hub.readings.push(reading);
      return route.fulfill({ json: reading });
    }
    if (body.action === 'submit-adaptive') {
      const attempt = {
        id: body.attemptId,
        studentId: owner.studentId!,
        lessonId: body.lessonId,
        assignmentId: null,
        createdAt: body.completedAt,
        correct: 0,
        total: body.responses.length,
        score: 0,
      };
      if (!hub.attempts.some((a) => a.id === attempt.id)) hub.attempts.push(attempt);
      return route.fulfill({ json: attempt });
    }
    if (body.action === 'submit-practice') {
      const correct = body.answers.filter(
        (answer: number, i: number) => answer === [0, 1][i],
      ).length;
      const attempt = {
        id: `attempt-${hub.attempts.length}`,
        lessonId: body.lessonId,
        assignmentId: body.assignmentId || null,
        studentId: owner.studentId!,
        score: correct * 50,
        correct,
        total: 2,
        createdAt: new Date().toISOString(),
      };
      hub.attempts.push(attempt);
      return route.fulfill({
        json: {
          attempt,
          feedback: lesson.questions.map((q, i) => ({
            questionId: q.id,
            correct: body.answers[i] === [0, 1][i],
            answer: [0, 1][i],
            explanation: 'Multiply both parts by the same number.',
          })),
        },
      });
    }
    if (body.action === 'create-lesson') {
      const custom = { ...body.lesson, id: 'custom-lesson' };
      hub.lessons.push(custom);
      return route.fulfill({ json: custom });
    }
    return route.fulfill({ status: 400, json: { error: 'Unexpected test action' } });
  });
  await page.goto('/#/learning-hub');
  await expect(page.getByRole('heading', { name: 'Learning Hub', exact: true })).toBeVisible({
    timeout: 30000,
  });
  await expect(
    page.getByRole('button', { name: /Understanding equivalent fractions/ }),
  ).toBeVisible({
    timeout: 30000,
  });
  return { state, hub, requests };
}

test('downloaded assignments and pending readings survive offline reload and sync on reconnect', async ({
  page,
}) => {
  const { state, hub } = await setup(page, 'Student');
  await expect(page.getByRole('heading', { name: 'Learning Hub', exact: true })).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole('button', { name: 'My assignments', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText(lesson.body[0], { exact: true })).toBeVisible();
  // Leave Vite available for dev-module reloads; the production suite separately
  // verifies the service-worker shell with the whole browser connection disabled.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => localStorage.getItem('test-offline') !== 'yes',
    });
  });
  await page.evaluate(() => {
    localStorage.setItem('test-offline', 'yes');
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => localStorage.getItem('test-offline') !== 'yes',
    });
    window.dispatchEvent(new Event('offline'));
  });
  await page.getByRole('button', { name: 'Mark as read', exact: true }).click();
  await expect(page.getByText(/reading update\(s\) saved on this device/)).toBeVisible();
  expect(hub.readings).toHaveLength(0);
  await page.reload();
  await expect(page.getByText(lesson.body[0], { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reading saved', exact: true })).toBeVisible();
  await expect(page.getByText(/Offline learning:/)).toBeVisible();
  const cache = await page.evaluate(async (owner) => {
    const path = '/src/learningHub/offlineHub.ts';
    const { readCachedHub, readPendingReadings } = await import(path);
    return {
      ownAssignments: (await readCachedHub(owner)).assignments.length,
      other: await readCachedHub('unrelated-account'),
      pending: (await readPendingReadings(owner)).length,
    };
  }, state.users[0].id);
  expect(cache).toEqual({ ownAssignments: 1, other: undefined, pending: 1 });
  await page.evaluate(() => {
    localStorage.removeItem('test-offline');
    window.dispatchEvent(new Event('online'));
  });
  await expect.poll(() => hub.readings.length).toBe(1);
  await expect(page.getByText(/reading update\(s\) saved on this device/)).toBeHidden();
});

test('Learning Hub learner completes assigned reading and scored practice across reloads', async ({
  page,
}) => {
  const { hub, requests } = await setup(page, 'Student');
  await expect(page.getByRole('heading', { name: 'Learning Hub', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'My assignments', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText(lesson.body[0], { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mark as read', exact: true }).click();
  await expect.poll(() => hub.readings.length).toBe(1);
  expect(hub.readings[0].assignmentId).toBe('hub-assignment');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await page.getByLabel(/2\/4/).check();
  await page.getByLabel(/2\/6/).check();
  await page.getByRole('button', { name: 'Submit answers', exact: true }).click();
  await expect.poll(() => hub.attempts.length).toBe(1);
  expect(hub.attempts[0].score).toBe(50);
  expect(requests.find((r) => r.action === 'submit-practice')).toMatchObject({
    answers: [0, 0],
    assignmentId: 'hub-assignment',
  });
  expect(requests.find((r) => r.action === 'submit-practice')).not.toHaveProperty('score');
  await expect(page.getByText(/1 of 2 correct · 50%/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Reading saved', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'My assignments', exact: true }).click();
  await expect(page.getByText('Completed', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await expect(page.getByText('50%', { exact: true }).first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/learning-hub-mobile.png' });
});

test('Learning Hub teacher assigns classes and individual learners with honest progress', async ({
  page,
}) => {
  const { hub, requests } = await setup(page, 'Teacher');
  await expect(page.getByRole('heading', { name: 'Learning Hub', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Understanding equivalent fractions/ }).click();
  await page.getByRole('button', { name: 'Assign lesson', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Assign lesson' });
  await dialog.getByLabel('Class', { exact: true }).selectOption('JHS 1');
  await dialog.getByLabel('Due date', { exact: true }).fill('2026-12-20');
  await dialog.getByRole('button', { name: 'Assign', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(hub.assignments).toHaveLength(1);
  expect(requests.find((r) => r.action === 'assign')).toMatchObject({
    lessonId: lesson.id,
    classId: 'JHS 1',
    dueDate: '2026-12-20',
  });
  expect(hub.assignments[0].studentIds).toHaveLength(2);
  await page.getByRole('button', { name: 'Assign lesson', exact: true }).click();
  await dialog.getByLabel('Assign to', { exact: true }).selectOption('students');
  await dialog.getByLabel('Hub learner 2', { exact: true }).check();
  await dialog.getByLabel('Due date', { exact: true }).fill('2026-12-21');
  await dialog.getByRole('button', { name: 'Assign', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(hub.assignments[1].studentIds).toEqual(['hub-student-1']);
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await expect(page.getByText('No attempts yet', { exact: true })).toBeVisible();
  await expect(page.getByText('Not started', { exact: true }).first()).toBeVisible();
  await page.getByLabel('Progress student', { exact: true }).selectOption('hub-student-1');
  await expect(page.locator('.lh-progress-table tbody tr')).toHaveCount(1);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'test-results/learning-hub-teacher-progress.png' });
});

test('Learning Hub teacher authors a curriculum lesson and exercise', async ({ page }) => {
  const { hub, requests } = await setup(page, 'Teacher');
  await page.getByRole('button', { name: 'Create lesson', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create lesson' });
  await dialog.getByLabel('Lesson title', { exact: true }).fill('Measuring a school garden');
  await dialog.getByLabel('Subject', { exact: true }).selectOption('Mathematics');
  await dialog.getByLabel('Level', { exact: true }).selectOption('B7');
  await dialog.getByLabel('Curriculum strand', { exact: true }).fill('Geometry and measurement');
  await dialog
    .getByLabel('Content standard / indicator', { exact: true })
    .fill('Measure the area of a rectangle');
  await dialog
    .getByLabel('Lesson summary', { exact: true })
    .fill('Find the area of a rectangular garden.');
  await dialog
    .getByLabel('Lesson content', { exact: true })
    .fill(
      'Area equals length multiplied by width.\n\nA garden 4 m long and 3 m wide has area 12 square metres.',
    );
  await dialog.getByLabel('Curriculum source URL', { exact: true }).fill('https://nacca.gov.gh/');
  await dialog.getByRole('button', { name: 'Add question', exact: true }).click();
  await dialog
    .getByLabel('Question 1 prompt', { exact: true })
    .fill('What is the area of a 4 m by 3 m rectangle?');
  for (const [letter, answer] of [
    ['A', '7 square metres'],
    ['B', '12 square metres'],
    ['C', '14 square metres'],
    ['D', '24 square metres'],
  ]) {
    await dialog.getByLabel(`Question 1 option ${letter}`, { exact: true }).fill(answer);
  }
  await dialog.getByLabel('Question 1 correct answer', { exact: true }).selectOption('1');
  await dialog
    .getByLabel('Question 1 explanation', { exact: true })
    .fill('Multiply 4 by 3 to get 12 square metres.');
  await dialog.getByRole('button', { name: 'Create lesson', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(hub.lessons).toHaveLength(2);
  const request = requests.find((r) => r.action === 'create-lesson');
  expect(request?.lesson.body).toHaveLength(2);
  expect(request?.lesson.questions[0].answer).toBe(1);
  await page.getByRole('button', { name: /Measuring a school garden/ }).click();
  await expect(
    page.getByText('A garden 4 m long and 3 m wide has area 12 square metres.', { exact: true }),
  ).toBeVisible();
});

test('Learning Hub preserves answers and reports a failed save without claiming completion', async ({
  page,
}) => {
  const { hub } = await setup(page, 'Student');
  let fail = true;
  await page.route('**/functions/v1/learning-hub', async (route) => {
    if (route.request().postDataJSON()?.action === 'submit-practice' && fail) {
      return route.fulfill({
        status: 503,
        json: { error: 'Practice could not be saved. Please retry.' },
      });
    }
    return route.fallback();
  });
  await page.getByRole('button', { name: 'My assignments', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await page.getByLabel(/2\/4/).check();
  await page.getByLabel(/4\/6/).check();
  await page.getByRole('button', { name: 'Submit answers', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Practice could not be saved. Please retry.');
  expect(hub.attempts).toHaveLength(0);
  await expect(page.getByLabel(/2\/4/)).toBeChecked();
  await expect(page.getByLabel(/4\/6/)).toBeChecked();
  fail = false;
  await page.getByRole('button', { name: 'Submit answers', exact: true }).click();
  await expect(page.getByText('2 of 2 correct · 100%', { exact: true })).toBeVisible();
  expect(hub.attempts).toHaveLength(1);
});

test('Learning Hub recommends practice from latest results and targets the selected learner', async ({
  page,
}) => {
  const { hub } = await setup(page, 'Teacher');
  hub.attempts.push(
    {
      id: 'older-attempt',
      lessonId: lesson.id,
      assignmentId: null,
      studentId: 'hub-student-1',
      score: 100,
      correct: 2,
      total: 2,
      createdAt: '2026-10-27T10:00:00Z',
    },
    {
      id: 'latest-attempt',
      lessonId: lesson.id,
      assignmentId: null,
      studentId: 'hub-student-1',
      score: 50,
      correct: 1,
      total: 2,
      createdAt: '2026-10-28T10:00:00Z',
    },
  );
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/functions/v1/learning-hub') &&
        response.request().postDataJSON()?.action === 'load',
    ),
    page.getByRole('button', { name: 'Refresh learning progress', exact: true }).click(),
  ]);
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await expect(page).toHaveURL(/tab=Progress/);
  await expect(page.getByText('75%', { exact: true })).toBeVisible();
  const row = page.locator('.lh-progress-table tbody tr');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Hub learner 2');
  await expect(row).toContainText('Developing');
  await expect(row).toContainText('50%');
  await expect(row).toContainText('Review the feedback on missed questions');
  await row.getByRole('button', { name: 'Assign practice', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Assign lesson' });
  await expect(dialog.getByLabel('Class', { exact: true })).toHaveValue('JHS 1');
  await expect(dialog.getByLabel('Assign to', { exact: true })).toHaveValue('students');
  await expect(dialog.getByLabel('Hub learner 2', { exact: true })).toBeChecked();
  await expect(dialog.getByLabel('Hub learner 1', { exact: true })).not.toBeChecked();
  await dialog.getByLabel('Due date', { exact: true }).fill('2026-12-22');
  await dialog.getByRole('button', { name: 'Assign', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(hub.assignments[0].studentIds).toEqual(['hub-student-1']);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'test-results/learning-hub-populated-progress.png' });
});

// Regression: lesson standards are not indicator IDs, and codes repeat across subjects.
import { readFileSync } from 'node:fs';
import { sortIndicators, sortQuestions } from '../src/nacca/sortOrder';
import { historyQuestions } from '../src/learningHub/historyBank';
const bank = JSON.parse(
  readFileSync(new URL('../src/nacca/importedBank.json', import.meta.url), 'utf8'),
);
const naccaIndicators = sortIndicators(bank.indicators);
const naccaQuestions = sortQuestions(bank.questions, naccaIndicators);
async function expectIndicatorQuestion(page: Page, subject: string, code: string) {
  const stem = page.locator('.practice-arena-stem-text');
  await expect(stem).toBeVisible();
  expect(
    naccaQuestions
      .filter((q) => q.subject === subject && q.indicator_code === code)
      .map((q) => q.stem),
  ).toContain(await stem.innerText());
}

test('JHS frequency lesson supplies the observations needed to interpret its counts', async ({
  page,
}) => {
  await setup(page, 'Student');
  await page.goto('/#/learning-hub?tab=Courses&lesson=nacca-mathematics-b8-4-1-1-3');
  await expect(page.locator('.lh-reading')).toContainText('The observations are 1, 2, 2, 2, 3, 3.');
  await expect(page.locator('.lh-reading')).toContainText('count of 2 → three');
});

test('JHS course opens its cited curriculum page and subject-specific practice', async ({
  page,
}) => {
  await setup(page, 'Student');
  await page.goto('/#/learning-hub?tab=Courses&lesson=nacca-french-b8-2-4-1-3');
  await expect(page.getByRole('heading', { name: 'La météo' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Worked example' })).toBeVisible();
  await expect(page.locator('.lh-reading')).toContainText('Pluie le matin, soleil le soir');
  await expect(page.getByRole('link', { name: /French.*PDF page 107/ })).toHaveAttribute(
    'href',
    /FRENCH-LANGUAGE.pdf#page=107$/,
  );
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await expect(page.locator('.practice-arena-stem-text')).toContainText(
    'Which interpretation fits “Orages demain”?',
  );
  await page.locator('.practice-arena-option-row').filter({ hasText: 'storms tomorrow' }).click();
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await page.locator('.practice-arena-next-btn').click();
  await expect(page.locator('.practice-arena-stem-text')).toContainText('Soleil demain');
  await expect(page).toHaveURL(/subject=French/);
});

test('JHS mapped writing lesson opens the matching French indicator', async ({ page }) => {
  await setup(page, 'Student');
  await page.goto('/#/learning-hub?tab=Courses&lesson=nacca-french-b9-9-3-1-4');
  await expect(page.getByRole('heading', { name: /Feelings · Writing/ })).toBeVisible();
  await expect(page.locator('.lh-reading')).toContainText(
    'Je suis heureuse parce que ma sœur arrive',
  );
  await expect(page.getByRole('link', { name: /French.*PDF page 161/ })).toHaveAttribute(
    'href',
    /FRENCH-LANGUAGE.pdf#page=161$/,
  );
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await expect(page.locator('.practice-arena-stem-text')).toContainText(
    'I am sad because he is leaving',
  );
  await expect(page).toHaveURL(/practice=B9\.9\.3\.1\.4/);
  await expect(page).toHaveURL(/subject=French/);
});

for (const subject of ['Mathematics', 'Science']) {
  for (const level of ['Basic 1', 'Basic 4', 'Basic 6']) {
    test(`indicator practice opens ${subject} ${level} from its lesson`, async ({ page }) => {
      await setup(page, 'Teacher');
      const indicator = naccaIndicators.find((i) => i.subject === subject && i.level === level)!;
      const target = {
        id: `nacca-${subject.toLowerCase()}-${indicator.code.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      };
      await page.goto(`/#/learning-hub?tab=Courses&lesson=${encodeURIComponent(target.id)}`);
      await page.getByRole('button', { name: 'Start practice', exact: true }).click();
      await expectIndicatorQuestion(page, subject, indicator.code);
      await expect(page.locator('.practice-arena-app-container')).toContainText(
        `${level} ${subject}`,
      );
      await expect(page).toHaveURL(new RegExp(`practice=${indicator.code.replaceAll('.', '\\.')}`));
      await page.reload();
      await expectIndicatorQuestion(page, subject, indicator.code);
      await page.goBack();
      await expect(page.getByRole('button', { name: 'Start practice', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Practice', exact: true }).click();
      await expectIndicatorQuestion(page, subject, indicator.code);
    });
  }
}

for (const width of [320, 390, 768, 1024, 1440, 1920]) {
  test(`question bank indicator descriptions and selection fit ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await setup(page, 'Administrator');
    await page.getByRole('button', { name: 'NaCCA Question Bank', exact: true }).click();
    await page.getByLabel('Filter by subject', { exact: true }).selectOption('Mathematics');
    await page
      .getByLabel('Filter by class or level', { exact: true })
      .selectOption({ label: 'Basic 5' });
    const summary = page.locator('.nacca-indicator-picker summary');
    await summary.click();
    const options = page.locator('.nacca-indicator-options');
    await options.scrollIntoViewIfNeeded();
    const box = await options.boundingBox();
    const hub = await page.locator('.learning-hub').boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(hub!.x);
    expect(box!.x + box!.width).toBeLessThanOrEqual(Math.min(width, hub!.x + hub!.width) + 1);
    expect(await options.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(options.locator('label').first()).toContainText(
      'Counting, Representation & Cardinality',
    );
    await page.screenshot({ path: `test-results/indicators-${width}.png` });
    const checks = options.getByRole('checkbox');
    await checks.first().check();
    await expect(summary).toHaveText('1 indicators selected');
    await checks.last().check();
    await expect(summary).toHaveText('2 indicators selected');
    await options.getByRole('button', { name: 'Clear indicator selection' }).click();
    await expect(checks.first()).not.toBeChecked();
    await expect(checks.last()).not.toBeChecked();
    await options.getByRole('button').press('Escape');
    await expect(options).not.toBeVisible();
    await expect(summary).toBeFocused();
  });
}

test('question bank practice preserves Science when Mathematics shares the code', async ({
  page,
}) => {
  await setup(page, 'Teacher');
  await page.getByRole('button', { name: 'NaCCA Question Bank', exact: true }).click();
  await page.getByLabel('Filter by subject', { exact: true }).selectOption('Science');
  const card = page.locator('.nacca-question-card').first();
  const code = await card.locator('.nacca-badge-code').innerText();
  await card.getByRole('button', { name: /Practise Indicator/ }).click();
  await expectIndicatorQuestion(page, 'Science', code);
  await expect(page).toHaveURL(/subject=Science/);
});

for (const subject of ['Computing', 'History', 'Religious and Moral Education', 'Creative Arts']) {
  test(`a teacher can build a ${subject} quiz from a Basic 5 question`, async ({ page }) => {
    await setup(page, 'Teacher');
    await expect(page.getByRole('button', { name: 'Browse Question Bank' })).toBeVisible({
      timeout: 20000,
    });
    await page.getByRole('button', { name: 'NaCCA Question Bank', exact: true }).click();
    await page.getByLabel('Filter by subject').selectOption(subject);
    await page.getByLabel('Filter by class or level').selectOption('Basic 5');
    if (subject === 'Creative Arts') {
      await page.getByPlaceholder('Search stem, skill, indicator or concept…').fill('B5.2.4.7.3');
    }
    if (subject === 'History') {
      await page.getByPlaceholder('Search stem, skill, indicator or concept…').fill('B4.5.3.1.2');
    }
    if (subject === 'Religious and Moral Education') {
      await page.getByPlaceholder('Search stem, skill, indicator or concept…').fill('B5.5.1.1.2');
    }
    const card = page.locator('.nacca-question-card').first();
    const code = await card.locator('.nacca-badge-code').innerText();
    await card.getByTitle('Create Quiz or Unit Test for indicator ' + code).click();
    await expect(page.getByLabel('Quiz subject')).toHaveValue(subject);
    await expect(page.getByLabel('Quiz level')).toHaveValue('Basic 5');
    await expect(
      page.getByRole('checkbox', { name: new RegExp(code.replaceAll('.', '\\.')) }).first(),
    ).toBeChecked();
  });
}

test('a pupil reaches the distinct Basic 2 History characteristics objective', async ({ page }) => {
  await setup(page, 'Student');
  const code = 'B2.2.1.1.1 (Characteristics)';
  await page.goto('/#/learning-hub?tab=Courses&lesson=nacca-history-b2-2-1-1-1--characteristics-');
  await page.getByRole('button', { name: 'Start practice' }).click();
  const stem = await page.locator('.practice-arena-stem-text').innerText();
  expect(historyQuestions.some((q) => q.indicator_code === code && q.stem === stem)).toBe(true);
  expect(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('practice')).toBe(code);
});

for (const [subject, indicator] of [
  ['Computing', 'B4.1.3.2.3'],
  ['History', 'B1.6.1.1.1'],
]) {
  test(`${subject} rubric tasks preserve the pupil response without recording an automatic grade`, async ({
    page,
  }) => {
    const { requests } = await setup(page, 'Student');
    await page.goto('/#/learning-hub?tab=Courses&practice=' + indicator + '&subject=' + subject);
    await page.getByTitle('Teacher-assessed tasks').click();
    await expect(page.locator('.practice-arena-rubric-table')).toBeVisible();
    await page
      .locator('.practice-arena-teacher-task-box textarea')
      .fill('I drew a key and marked the school gate.');
    await page.getByRole('button', { name: 'Save response' }).click();
    const records = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key) || '[]'),
      practiceHistoryKey('hub-student-0'),
    );
    expect(records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          subject,
          reviewStatus: 'pending',
          category: 'teacher',
          questions: [
            expect.objectContaining({
              response: { teacherInput: 'I drew a key and marked the school gate.' },
            }),
          ],
        }),
      ]),
    );
    expect(requests.some((r) => r.action === 'submit-adaptive')).toBe(false);
  });
}

test('a pupil can open a numeric Computing lesson from its course page', async ({ page }) => {
  await setup(page, 'Student');
  await page.goto('/#/learning-hub?tab=Courses&lesson=nacca-computing-b4-1-3-1-5');
  await page.getByRole('button', { name: 'Start practice' }).click();
  await expect(page).toHaveURL(/subject=Computing/);
  await expect(page.locator('.practice-arena-stem-text')).toBeVisible();
  await expect(page.locator('.practice-arena-question-view input')).toBeVisible();
});

test('Basic 6 Science retake changes the opening question even with identical random draws', async ({
  page,
}) => {
  await setup(page, 'Student');
  await page.evaluate(() => {
    Math.random = () => 0.999;
  });
  await page.goto('/#/learning-hub?tab=NaCCA+Question+Bank&practice=B6.5.4.1.1&subject=Science');
  const stem = page.locator('.practice-arena-stem-text');
  const first = await stem.innerText();
  for (let i = 0; i < 4; i++) {
    await page.locator('.practice-arena-option-row').nth(1).click();
    await page.getByRole('button', { name: 'Check', exact: true }).click();
    await page.locator('.practice-arena-next-btn').click();
  }
  await page.getByRole('button', { name: /Practise again/ }).click();
  await expect(stem).toBeVisible();
  await expect(stem).not.toHaveText(first);
});

for (const role of ['Student', 'Teacher'] as const) {
  test(`${role} opens practice from Courses and returns to the same lesson`, async ({ page }) => {
    await setup(page, role);
    const courses = page.getByRole('button', { name: 'Courses', exact: true });
    await courses.click();
    await expect(page.getByRole('button', { name: 'Practice Arena', exact: true })).toHaveCount(0);
    const lessonId = 'nacca-science-b6-5-4-1-1';
    await page.goto(`/#/learning-hub?tab=Courses&lesson=${lessonId}`);
    const start = page.getByRole('button', { name: 'Start practice', exact: true });
    await start.click();
    await expect(page.locator('.practice-arena-question-view')).toBeVisible();
    await page.getByRole('button', { name: 'Learning Hub', exact: true }).click();
    await expect(start).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`tab=Courses&lesson=${lessonId}$`));
  });
}

async function clipDuration(page: Page, name: string) {
  return page.evaluate(async (name) => {
    const audio = new AudioContext();
    try {
      return (await audio.decodeAudioData(await (await fetch(`/assets/${name}.mp3`)).arrayBuffer()))
        .duration;
    } finally {
      await audio.close();
    }
  }, name);
}

test('student practice plays the selected wrong and correct answer clips', async ({ page }) => {
  await setup(page, 'Student');
  await page.goto('/#/learning-hub?tab=Courses&practice=B6.5.4.1.1&subject=Science');
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      document.documentElement.dataset.feedbackClip = String(this.buffer?.duration ?? 0);
      return start.apply(this, args);
    };
  });
  for (const correct of [false, true]) {
    const stem = await page.locator('.practice-arena-stem-text').innerText();
    const question = naccaQuestions.find(
      (q) => q.stem === stem && q.indicator_code === 'B6.5.4.1.1' && q.subject === 'Science',
    )!;
    const key = Number(question.answer);
    const option = question.options![correct ? key : (key + 1) % question.options!.length];
    await page.getByText(option, { exact: true }).click();
    // Sounds are preloaded; playing a cached clip need not make a new request.
    const duration = await clipDuration(page, correct ? 'cute-wow-yeye' : 'wrong-answer-gameshow');
    await page.evaluate(() => {
      delete document.documentElement.dataset.feedbackClip;
    });
    await page.getByRole('button', { name: 'Check', exact: true }).click();
    await expect
      .poll(async () => Number(await page.locator('html').getAttribute('data-feedback-clip')))
      .toBeCloseTo(duration, 3);
    if (!correct) {
      await expect(page.locator('.practice-arena-next-btn')).toBeVisible();
      await page.locator('.practice-arena-next-btn').click();
    }
  }
  await expect
    .poll(async () => Number(await page.locator('html').getAttribute('data-feedback-clip')))
    .toBeGreaterThan(0);
});

test('starting student practice and skipping play their own clips', async ({ page }) => {
  await setup(page, 'Student');
  await page.goto('/#/learning-hub?tab=Courses&lesson=nacca-science-b6-5-4-1-1');
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      document.documentElement.dataset.cueLength = String(args[2]);
      return start.apply(this, args);
    };
  });
  for (const [button, clip] of [
    ['Start practice', 'practice-start-preview'],
    ['Skip', 'run-vine'],
  ]) {
    const duration = await clipDuration(page, clip);
    await page.evaluate(() => {
      delete document.documentElement.dataset.cueLength;
    });
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect
      .poll(async () => Number(await page.locator('html').getAttribute('data-cue-length')))
      .toBeCloseTo(button === 'Start practice' ? Math.min(3, duration) : duration, 3);
  }
});

test('completed adaptive practice and earlier device history appear in student Progress', async ({
  page,
}) => {
  test.setTimeout(90000); // This scenario reloads the full curriculum three times.
  const { hub } = await setup(page, 'Student');
  await page.evaluate(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify([
          {
            id: 'attempt-earlier',
            studentId: 'hub-student-0',
            indicatorCode: 'B6.5.4.1.1',
            subject: 'Science',
            level: 'Basic 6',
            category: 'auto',
            score: 75,
            correctCount: 3,
            totalCount: 4,
            completedAt: '2026-10-20T08:00:00.000Z',
            questions: [],
          },
        ]),
      ),
    practiceHistoryKey('hub-student-0'),
  );
  // Reopen the app with this pre-existing device history before starting a new attempt.
  // A hash-only navigation keeps the current in-memory Learning Hub snapshot.
  await page.reload();
  await expect(
    page.getByRole('button', { name: /Understanding equivalent fractions/ }),
  ).toBeVisible({ timeout: 30000 });
  await page.goto('/#/learning-hub?tab=Courses&practice=B6.5.4.1.1&subject=Science');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect.poll(() => hub.attempts.length).toBe(1);
  await page.getByRole('button', { name: 'Learning Hub', exact: true }).click();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  const history = page.locator('.lh-history > div');
  await expect(history).toHaveCount(2);
  await expect(history.first()).toContainText('0%');
  await expect(history.last()).toContainText('75%');
  await page.reload();
  await expect(history).toHaveCount(2, { timeout: 30000 });
  expect(hub.attempts).toHaveLength(1);
});
test('mobile practice keeps the question, answers and controls within the screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, 'Student');
  await page.goto('/#/learning-hub?tab=Courses&practice=B6.5.4.1.1&subject=Science');
  const stem = page.locator('.practice-arena-stem-text');
  await expect(stem).toBeVisible();
  for (const locator of [
    stem,
    page.locator('.practice-arena-option-row').first(),
    page.getByRole('button', { name: 'Check', exact: true }),
  ]) {
    const bounds = await locator.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  }
  expect((await stem.boundingBox())!.width).toBeGreaterThan(250);
  await page.locator('.practice-arena-option-row').first().click();
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(page.locator('.practice-arena-next-btn')).toBeVisible();
  await page.getByRole('button', { name: 'Collapse sidebar', exact: true }).click();
  await expect(page.locator('.practice-arena-sidebar')).toBeHidden();
  await page.getByRole('button', { name: 'Expand sidebar', exact: true }).click();
  await expect(page.locator('.practice-arena-sidebar')).toBeVisible();
});

test('Learning Hub background reads reuse recent data and ignore unrelated storage events', async ({
  page,
}) => {
  const { requests } = await setup(page, 'Teacher');
  const loads = () => requests.filter((request) => request.action === 'load').length;
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  const baseline = loads();
  await page.evaluate(() => {
    for (let i = 0; i < 10; i++) {
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new StorageEvent('storage', { key: 'aos-theme', newValue: 'dark' }));
    }
  });
  await page.waitForTimeout(500);
  expect(loads()).toBe(baseline);
  await page.getByRole('button', { name: 'Refresh learning progress', exact: true }).click();
  await expect.poll(loads).toBe(baseline + 1);
});
