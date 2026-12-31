import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { mockWorkspace } from './helpers/workspace';
import { seed } from '../src/data';
import { requestSchema } from '../src/planner/validation';
import type { Plan } from '../src/planner/types';

async function school(page: Page) {
  const state = seed();
  const backend = await mockWorkspace(page, state, 'Teacher');
  const teacher = state.users.find((u) => u.role === 'Teacher')!;
  const schemes = new Map<string, import('../src/planner/validation').SavedScheme>();
  const records = new Map<string, Plan>();
  const assigned: string[][] = [];
  await page.route('**/functions/v1/learning-hub', async (route) => {
    const raw = route.request().postDataJSON();
    if (raw.action === 'load')
      return route.fulfill({
        json: {
          lessons: [],
          readings: [],
          assignments: [],
          attempts: teacher.classes.map((classId) => ({
            id: classId,
            lessonId: 'b7-math-fractions',
            studentId: state.students.find((s) => s.classId === classId)!.id,
            correct: 1,
            total: 4,
            score: 25,
            createdAt: '2026-09-07T10:00:00Z',
          })),
        },
      });
    if (raw.action === 'plans') return route.fulfill({ json: [] });
    if (raw.action === 'assign') {
      assigned.push(raw.studentIds);
      return route.fulfill({ json: raw });
    }
    // Account switches can start unrelated dashboard requests. Let the
    // workspace mock handle those while validating every planner operation.
    if (!String(raw?.action).startsWith('planner-')) return route.fallback();
    const input = requestSchema.parse(raw);
    if (input.action === 'planner-scheme') {
      const key = JSON.stringify([input.classId, input.subject, input.year, input.term]);
      if (input.scheme) {
        expect(input.updatedAt).toEqual(schemes.get(key)?.updatedAt);
        schemes.set(key, {
          id: crypto.randomUUID(),
          author: teacher.name,
          owner: teacher.id,
          year: input.year,
          term: input.term,
          subject: input.subject,
          classId: input.classId,
          status: 'draft',
          reviewer: '',
          comments: [],
          planIds: [],
          ...schemes.get(key),
          scheme: input.scheme,
          updatedAt: new Date().toISOString(),
        });
      }
      return route.fulfill({ json: schemes.get(key) ?? null });
    }
    if (input.action === 'planner-review') {
      const time = new Date().toISOString();
      for (const item of input.items) {
        const scheme = [...schemes.values()].find((s) => s.id === item.id)!;
        expect(scheme.updatedAt).toBe(item.updatedAt);
        scheme.updatedAt = time;
        scheme.planIds = item.plans.map((p) => p.id);
        scheme.status = (
          {
            submit: 'submitted',
            withdraw: 'draft',
            approve: 'approved',
            comment: 'submitted',
            return: 'returned',
          } as const
        )[input.transition];
        if (input.feedback)
          scheme.comments.push({ author: 'Head', body: input.feedback, at: time });
        for (const v of item.plans) {
          const plan = records.get(v.id)!;
          expect(plan.updatedAt).toBe(v.updatedAt);
          plan.status = scheme.status;
          plan.reviewSchemeId = plan.status === 'submitted' ? scheme.id : undefined;
          plan.updatedAt = time;
          if (input.feedback) plan.feedback = input.feedback;
        }
      }
      return route.fulfill({ json: { updated: input.items.length } });
    }
    if (input.action === 'planner-list') {
      const plans = [...records.values()].filter((p) => p.term === input.term);
      return route.fulfill({
        json: input.withSchemes
          ? { plans, schemes: [...schemes.values()].filter((s) => s.term === input.term) }
          : plans,
      });
    }
    const now = new Date().toISOString();
    const prior = input.id ? records.get(input.id) : undefined;
    expect(input.updatedAt).toEqual(prior?.updatedAt);
    if (input.action === 'planner-save') {
      const p: Plan = {
        id: crypto.randomUUID(),
        owner: teacher.id,
        author: teacher.name,
        status: 'draft',
        feedback: '',
        comments: [],
        reviewer: '',
        shared: false,
        ...prior,
        ...input.lesson,
        updatedAt: now,
      };
      records.set(p.id, p);
      return route.fulfill({ json: p });
    }
    const p = prior!;
    p.updatedAt = now;
    switch (input.transition) {
      case 'review-comment':
        p.feedback = input.feedback!;
        break;
      case 'submit':
        p.status = 'submitted';
        break;
      case 'approve':
        p.status = 'approved';
        p.reviewedAt = now;
        p.reviewer = 'Head';
        p.feedback = input.feedback ?? '';
        break;
      case 'teach':
        p.status = 'taught';
        p.taughtOn = input.taughtOn;
        break;
      case 'share':
        p.shared = true;
        break;
      case 'comment':
        p.comments.push({ author: teacher.name, body: input.feedback!, at: now });
        break;
    }
    return route.fulfill({ json: p });
  });
  await page.addInitScript(() => {
    window.print = () => {
      const doc = document.querySelector('.tp-sheet,.tp-document')!;
      document.body.dataset.sheet = doc.textContent ?? '';
      document.body.dataset.keys = String(doc.querySelectorAll('.tp-guide').length);
    };
  });
  await page.goto('/#/teacher-planner');
  const root = page.locator('.tp');
  const click = (name: string) => root.getByRole('button', { name, exact: true }).click();
  return { backend, root, click, records, assigned };
}

test('teacher approves a suggested skill, head reviews, then approved work powers coverage, sharing and printing', async ({
  page,
}) => {
  test.setTimeout(100000);
  const { backend, root, click, records, assigned } = await school(page);
  await expect(root.getByText(/1 of 1 checked below 50%/)).toBeVisible({ timeout: 30000 });
  expect(records.size).toBe(0);
  await root.getByLabel('Days or periods').selectOption('3');
  await click('Plan reteaching');
  await expect(root.locator('.lesson-day')).toHaveCount(3);
  await click('Edit lesson notes');
  await expect(root.getByLabel('Teaching and learning materials')).not.toHaveValue('');
  await root.getByLabel('Extra support', { exact: true }).fill('Use folded strips.');
  await click('Add resource');
  await root.getByLabel('Resource title').last().fill('Fractions');
  await root.getByLabel('HTTPS link').last().fill('https://nacca.gov.gh/');
  await click('Print notes');
  await expect(page.locator('body')).toHaveAttribute('data-sheet', /Use folded strips/);
  await click('Save draft');
  await root.locator('.tp-list button').first().click();
  await click('Edit lesson notes');
  await expect(root.getByLabel('Extra support', { exact: true })).toHaveValue('Use folded strips.');
  await expect(root.getByRole('button', { name: 'Submit for approval' })).toBeDisabled();
  await root.getByLabel(/I have checked/).check();
  await click('Submit for approval');
  await expect(
    root.getByText('In review', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await backend.login('Administrator');
  await page.goto('/#/teacher-planner');
  await root.getByRole('button', { name: /Headteacher review/ }).click();
  await root.locator('.tp-list button').first().click();
  await root.getByLabel('Private feedback').fill('Ready for class');
  await click('Approve lesson');
  await expect(root.getByText(/No lessons waiting/)).toBeVisible();
  await backend.login('Teacher');
  await page.goto('/#/teacher-planner');
  await root.locator('.tp-list button').first().click();
  await expect(root.getByText('Ready for class')).toBeVisible();
  page.on('dialog', (d) => d.accept());
  await click('Assign class practice');
  await expect.poll(() => assigned.length).toBe(1);
  expect(assigned[0].length).toBeGreaterThan(0);
  await click('Share with colleagues');
  await root.getByLabel('Staff discussion').fill('Try this in pairs.');
  await click('Post comment');
  await expect(root.getByText('Try this in pairs.', { exact: true })).toBeVisible();
  await click('Mark as taught');
  await expect(root.getByText('Taught', { exact: true })).toBeVisible();
  await click('Back to planner');
  await expect(root.locator('progress')).toHaveAttribute('value', '100');
  await click('Shared library');
  await root.locator('.tp-list button').first().click();
  await click('Use as template');
  await click('Edit lesson notes');
  await expect(root.getByLabel('Extra support', { exact: true })).toHaveValue('Use folded strips.');
  await expect(root.getByLabel('Week', { exact: true })).toHaveValue('2');
  await click('Back to planner');
  await click('Examination');
  await root.getByRole('checkbox').first().check();
  await click('Print exam paper');
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-keys', '0');
  await expect(body).toHaveAttribute('data-sheet', /Examination paper/);
  await click('Print marking guide');
  await expect(body).toHaveAttribute('data-keys', /^[1-9]/);
  await expect(body).toHaveAttribute('data-sheet', /Teacher marking guide/);
});
test('mobile scheme schedules multiple indicators and keeps them separate by term', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 375, height: 812 });
  const { root, click, records } = await school(page);
  await click('New lesson');
  await root.getByLabel('NaCCA level').selectOption('B7');
  const checkboxes = root.getByRole('checkbox');
  await checkboxes.nth(0).check();
  await checkboxes.nth(1).check();
  await root.getByLabel('Plan layout').selectOption('separate');
  await root.getByLabel('Days or periods').nth(0).selectOption('1');
  await root.getByLabel('Days or periods').nth(1).selectOption('5');
  await root.getByLabel('First lesson date').fill('2026-10-05');
  await click('Save 2 weekly drafts');
  await expect(root.locator('.tp-list button')).toHaveCount(2);
  expect([...records.values()].map((p) => p.date)).toEqual(['2026-10-05', '2026-10-12']);
  expect([...records.values()].map((p) => ('days' in p.notes ? p.notes.days.length : 0))).toEqual([
    1, 5,
  ]);
  await click('Print scheme');
  await expect(page.locator('body')).toHaveAttribute('data-sheet', /Week 2/);
  const fits = async () =>
    expect(await root.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await fits();
  await root.getByLabel(/Term ·/).selectOption('1');
  await expect(root.getByText(/Weekly scheme · 0 lessons/)).toBeVisible();
  await root.getByLabel(/Term ·/).selectOption('2');
  await root.locator('.tp-list button').first().click();
  await fits();
});
test('student cannot reach the staff planner', async ({ page }) => {
  await mockWorkspace(page, seed(), 'Student');
  await page.goto('/#/teacher-planner');
  await expect(page.getByText('Access denied', { exact: true })).toBeVisible();
  await expect(page.locator('.tp')).toHaveCount(0);
});

test('indicator prepares two days of Computing notes, saves edits and prints the lesson tables', async ({
  page,
}) => {
  test.setTimeout(90000);
  const { root, click, records } = await school(page);
  await root.getByRole('combobox', { name: 'Subject' }).selectOption('Computing');
  await click('New lesson');
  await root.getByLabel('NaCCA level').selectOption('Basic 4');
  await root.getByLabel('Find an indicator').fill('B4.1.1.1.4');
  await root.getByRole('checkbox').first().check();
  await click('Prepare lesson');
  const sheet = root.locator('.lesson-template');
  await expect(sheet.getByText('COMPUTING LESSON PLAN')).toBeVisible();
  await expect(sheet.locator('.lesson-phases')).toHaveCount(2);
  await expect(sheet.locator('.lesson-phases thead').first()).toContainText(
    'Main activity (40 minutes)',
  );
  await expect(sheet.locator('.lesson-levels tbody tr')).toHaveCount(3);
  await expect(sheet).toContainText('Home row finger dance');
  await expect(sheet).toContainText('Good morning');
  await click('Print notes');
  await expect(page.locator('body')).toHaveAttribute(
    'data-sheet',
    /COMPUTING LESSON PLAN.*Typing Short Phrases[\s\S]*BOARD SUMMARY[\s\S]*DIFFERENTIATED LEARNING ACTIVITIES/,
  );
  await root.getByLabel('Minutes per day').fill('45');
  await expect(sheet.locator('.lesson-phases thead').last()).toContainText(
    'Main activity (29 minutes)',
  );
  await page.setViewportSize({ width: 375, height: 812 });
  const fits = async () =>
    expect(await root.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await fits();
  await click('Edit lesson notes');
  await root.getByLabel('Day 2 board summary').fill('Type one space between words.');
  await fits();
  await click('Save draft');
  await root.locator('.tp-list button').first().click();
  await expect(sheet).toContainText('Type one space between words.');
  expect(records.size).toBe(1);
  await click('Print notes');
  await expect(page.locator('body')).toHaveAttribute(
    'data-sheet',
    /Type one space between words\./,
  );
});

test('four English periods download as editable Word tables and searchable PDF with current edits', async ({
  page,
}, info) => {
  test.setTimeout(150000);
  const { root, click, records } = await school(page);
  await root.getByRole('combobox', { name: 'Class', exact: true }).selectOption('Basic 4 - Blue');
  await root.getByRole('combobox', { name: 'Subject' }).selectOption('English Language');
  await click('New lesson');
  await root.getByLabel('NaCCA level').selectOption('Basic 4');
  await root.getByLabel('Find an indicator').fill('B4.4.14.1.1');
  await root.getByRole('checkbox').first().check();
  await root.getByLabel('Days or periods').selectOption('4');
  await click('Prepare lesson');
  const sheet = root.locator('.lesson-template');
  await expect(sheet.locator('.lesson-day')).toHaveCount(4);
  await expect(sheet.locator('.lesson-board')).toHaveCount(4);
  await expect(sheet).toContainText('4 days (60 minutes each day)');
  await click('Edit lesson notes');
  await root
    .getByLabel('Day 4 board summary')
    .fill('We describe a family together.\n\nPerson | Action\nMy sister | Reads a book');
  await root.getByLabel('Day 3 Extra support').fill('Build a sentence from two cards.');
  await root.getByLabel('Minutes per day').fill('45');
  const files = await downloadPlan(page, click, info, 'English-4-periods');
  const xml = strFromU8(unzipSync(files.docx)['word/document.xml']);
  expect(xml.match(/<w:tbl>/g)?.length).toBeGreaterThanOrEqual(8);
  expect(xml).toContain('<w:tblHeader');
  expect(xml).toContain('We describe a family together.');
  expect(xml).toContain('Build a sentence from two cards.');
  expect(xml).toContain('DAY 4');
  expect(xml).not.toContain('DAY 5');
  expect(files.pdf.subarray(0, 5).toString()).toBe('%PDF-');
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loading = pdf.getDocument({ data: new Uint8Array(files.pdf) });
  const doc = await loading.promise;
  let text = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    text += content.items.map((t) => ('str' in t ? t.str : '')).join(' ') + ' ';
  }
  await loading.destroy();
  const words = text.replace(/\s+/g, ' ');
  for (const phrase of [
    'DAY 4',
    '45 minutes',
    'We describe a family together.',
    'My sister',
    'Build a sentence from two cards.',
    'DIFFERENTIATED LEARNING ACTIVITIES',
  ])
    expect(words).toContain(phrase);
  expect(words).not.toContain('DAY 5');
  expect(records.size).toBe(0);
  await click('Save draft');
  await root.locator('.tp-list button').first().click();
  await expect(sheet.locator('.lesson-day')).toHaveCount(4);
  await expect(sheet).toContainText('We describe a family together.');
});

async function downloadPlan(
  page: Page,
  click: (name: string) => Promise<void>,
  info: TestInfo,
  filename: string,
  prefix = 'Download ',
) {
  const files: Record<string, Buffer> = {};
  for (const [name, ext] of [
    ['Word', 'docx'],
    ['PDF', 'pdf'],
  ]) {
    const pending = page.waitForEvent('download', { timeout: 45000 });
    await click(prefix + name);
    const download = await pending;
    expect(download.suggestedFilename()).toMatch(new RegExp('[.]' + ext + '$'));
    const path = info.outputPath(filename + '.' + ext);
    await download.saveAs(path);
    files[ext] = await readFile(path);
  }
  return files;
}

test('one weekly plan preserves the period order, teacher activities, images and links in both downloads', async ({
  page,
}, info) => {
  test.setTimeout(150000);
  const { root, click, records } = await school(page);
  await root.getByRole('combobox', { name: 'Class', exact: true }).selectOption('Basic 4 - Blue');
  await root.getByRole('combobox', { name: 'Subject' }).selectOption('Computing');
  await click('New lesson');
  await root.getByLabel('NaCCA level').selectOption('Basic 4');
  const a = 'B4.1.1.1.4',
    b = 'B4.1.1.1.3';
  for (const code of [a, b]) {
    await root.getByLabel('Find an indicator').fill(code);
    await root.getByRole('checkbox').first().check();
  }
  await root.getByLabel('Number of periods').selectOption('3');
  await root.getByLabel('Day 2 or period 2').selectOption({ index: 0 });
  await expect(root.getByRole('button', { name: 'Prepare weekly plan' })).toBeDisabled();
  await root.getByLabel('Day 3 or period 3').selectOption({ index: 1 });
  await click('Prepare weekly plan');
  const days = root.locator('.lesson-day');
  await expect(days).toHaveCount(3);
  for (const [i, code] of [a, a, b].entries())
    await expect(days.nth(i).locator('h4').first()).toContainText(code);
  await expect(root.locator('.tp-aid img')).toHaveCount(3);
  await expect(root.locator('.tp-example')).toHaveCount(3);
  await expect(root.locator('.tp-chart')).toContainText('Correct phrases');
  await expect(root.locator('.tp-resources a').first()).toHaveAttribute(
    'href',
    'https://www.typingclub.com/',
  );
  const picture = await root.locator('.tp-aid img').first().screenshot();
  await click('Edit lesson notes');
  await click('Add activity to day 1');
  await root.getByLabel('Day 1 activity 1 title').fill('Partner challenge');
  await root.getByLabel('Day 1 activity 1 notes').fill('Type a greeting and swap roles.');
  await root.getByLabel('Day 1 image caption').fill('Locate the home row.');
  await root
    .getByLabel('Day 2 upload image')
    .setInputFiles({ name: 'Practice keyboard.png', mimeType: 'image/png', buffer: picture });
  await expect(root.getByLabel('Day 2 image caption')).toHaveValue('Practice keyboard');
  await click('Save draft');
  await root.locator('.tp-list button').first().click();
  expect(records.size).toBe(1);
  await expect(root.locator('.tp-aid img')).toHaveCount(3);
  await expect(root.locator('.tp-addition')).toContainText('Type a greeting and swap roles.');
  const files = await downloadPlan(page, click, info, 'Weekly-plan');
  const word = unzipSync(files.docx),
    xml = strFromU8(word['word/document.xml']);
  expect(xml.match(/<w:drawing>/g)).toHaveLength(3);
  const relationships = strFromU8(word['word/_rels/document.xml.rels']);
  expect(relationships).toContain('https://nacca.gov.gh/');
  expect(relationships).toContain('https://aoslms-liard.vercel.app/');
  expect(xml).toContain('w:anchor="/learning-hub?lesson=nacca-computing-b4-1-1-1-4"');
  expect(xml).toContain('w:anchor="/learning-hub?lesson=nacca-computing-b4-1-1-1-3"');
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loading = pdf.getDocument({ data: new Uint8Array(files.pdf) });
  const doc = await loading.promise;
  let text = '',
    links: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const sheet = await doc.getPage(i);
    text +=
      (await sheet.getTextContent()).items.map((t) => ('str' in t ? t.str : '')).join(' ') + ' ';
    links.push(...(await sheet.getAnnotations()).map((a) => a.url));
  }
  await loading.destroy();
  expect(links.join(' ')).toContain('learning-hub');
  for (const phrase of [
    a,
    b,
    'Partner challenge',
    'Type a greeting and swap roles.',
    'Locate the home row.',
    'Practice keyboard',
  ]) {
    expect(xml).toContain(phrase);
    expect(text.replace(/\s+/g, ' ')).toContain(phrase);
  }
});

test('term scheme saves weekly choices, exports tables and generates only missing lesson drafts', async ({
  page,
}, info) => {
  test.setTimeout(200000);
  const { root, click, records } = await school(page);
  await root.getByRole('combobox', { name: 'Class', exact: true }).selectOption('Basic 4 - Blue');
  await root.getByRole('combobox', { name: 'Subject' }).selectOption('Computing');
  await click('Plan full term');
  await root.getByLabel('Weeks in term').selectOption('13');
  await root.getByLabel('First lesson date').fill('2027-01-11');
  await root.getByLabel('Minutes per period').fill('40');
  await root.getByLabel('Start with indicator').selectOption('nacca-computing-b4-1-1-1-4');
  await click('Edit week 7');
  await root.getByLabel('Week 7 type').selectOption('Break');
  await root.getByLabel('Week 7 remarks').fill('Mid-term break');
  await click('Edit week 12');
  await root.getByLabel('Week 12 type').selectOption('Revision');
  await click('Edit week 13');
  await root.getByLabel('Week 13 type').selectOption('Assessment');
  await root.getByLabel('Week 13 remarks').fill('End of term practical assessment');
  await click('Generate term scheme');
  await click('Edit week 1');
  await root
    .getByRole('combobox', { name: 'Week 1 period 2', exact: true })
    .selectOption('nacca-computing-b4-1-1-1-3');
  await root.getByLabel('Week 1 remarks').fill('Practise using the classroom keyboard.');
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await root.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await click('Save scheme');
  await expect(root.getByText('Scheme saved', { exact: true })).toBeVisible();
  await click('Back to planner');
  await click('Plan full term');
  await expect(root.getByText('13 of 13 weeks planned')).toBeVisible();
  expect(records.size).toBe(0);
  const files = await downloadPlan(page, click, info, 'Term-scheme', 'Scheme · ');
  const xml = strFromU8(unzipSync(files.docx)['word/document.xml']);
  expect(xml.match(/<w:tbl>/g)).toHaveLength(13);
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loading = pdf.getDocument({ data: new Uint8Array(files.pdf) });
  const doc = await loading.promise;
  let content = '';
  for (let i = 1; i <= doc.numPages; i++)
    content +=
      (await (await doc.getPage(i)).getTextContent()).items
        .map((t) => ('str' in t ? t.str : ''))
        .join(' ') + ' ';
  await loading.destroy();
  for (const phrase of [
    'Week 13',
    'Revision',
    'End of term practical assessment',
    '2027-02-01',
    'Mid-term break',
    'B4.1.1.1.4',
    'B4.1.1.1.3',
    '40 min',
    'Practise using the classroom keyboard.',
  ]) {
    expect(xml.includes(phrase), phrase).toBe(true);
    expect(content.replace(/\s+/g, ' ').includes(phrase), phrase).toBe(true);
  }
  await click('Edit week 1');
  await click('Generate week 1 lesson plan');
  await expect(root.locator('.lesson-day')).toHaveCount(2);
  await expect(root.locator('.lesson-day').nth(1)).toContainText('B4.1.1.1.3');
  await click('Edit lesson notes');
  await root
    .getByLabel('Day 1 board summary')
    .fill('Rest your fingers on the home row. Press the spacebar once between words.');
  await click('Save draft');
  await click('Generate 10 weekly plans');
  await expect(root.getByRole('button', { name: /Open week/ })).toHaveCount(11);
  expect([...records.values()].slice(0, 3).map((p) => p.date)).toEqual([
    '2027-01-11',
    '2027-01-18',
    '2027-01-25',
  ]);
  expect([...records.values()].map((p) => p.week)).toEqual([1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12]);
  await root.getByText('Download all detailed lesson plans').click();
  const pack = await downloadPlan(page, click, info, 'Term-lessons', 'All lessons · ');
  const lessons = strFromU8(unzipSync(pack.docx)['word/document.xml']);
  expect(lessons.match(/COMPUTING LESSON PLAN/g)).toHaveLength(11);
  expect(
    lessons.includes('Rest your fingers on the home row. Press the spacebar once between words.'),
  ).toBe(true);
  expect(pack.pdf.subarray(0, 5).toString()).toBe('%PDF-');
  await click('Back to planner');
  await expect(root.locator('.tp-list button')).toHaveCount(11);
});

test('teachers submit two full terms and headteachers comment and approve both in bulk', async ({
  page,
}) => {
  test.setTimeout(150000);
  const { root, click, records, backend } = await school(page);
  page.on('dialog', (d) => d.accept());
  await root.getByRole('combobox', { name: 'Class', exact: true }).selectOption('Basic 4 - Blue');
  for (const subject of ['Computing', 'English Language']) {
    await root.getByRole('combobox', { name: 'Subject' }).selectOption(subject);
    await click('Plan full term');
    await root.getByLabel('Weeks in term').selectOption('2');
    await click('Generate term scheme');
    await click('Generate 2 weekly plans');
    await root.getByLabel(/I have checked the scheme/).check();
    await click('Submit scheme and all lessons');
    await expect(root.getByText(/Weekly scheme · 2 lessons/)).toBeVisible();
  }
  expect(records.size).toBe(4);
  expect([...records.values()].every((p) => p.status === 'submitted')).toBe(true);
  await backend.login('Administrator');
  await page.goto('/#/teacher-planner');
  await root.getByRole('button', { name: /Headteacher review/ }).click();
  await expect(root.getByText('Review scheme and weekly lessons')).toHaveCount(2);
  await root.getByText('Review scheme and weekly lessons').first().click();
  await root.getByRole('button', { name: 'Review week 1 lesson' }).first().click();
  await expect(root.getByText('Assessment and marking guide')).toBeVisible();
  await expect(root.getByRole('button', { name: 'Approve selected terms' })).toBeDisabled();
  await root.getByLabel('Select all term submissions').check();
  await root.getByLabel('Private term feedback').fill('Include paired practice.');
  await click('Send comment');
  await expect(root.getByText('Include paired practice.', { exact: true })).toHaveCount(2);
  await root.getByLabel('Select all term submissions').check();
  await expect(root.getByText('2 schemes selected · 4 pending lessons')).toBeVisible();
  await click('Approve selected terms');
  await expect(root.getByText(/No lessons waiting/)).toBeVisible();
  expect([...records.values()].every((p) => p.status === 'approved')).toBe(true);
  await backend.login('Teacher');
  await page.goto('/#/teacher-planner');
  await root.getByRole('combobox', { name: 'Class', exact: true }).selectOption('Basic 4 - Blue');
  await root.getByRole('combobox', { name: 'Subject' }).selectOption('Computing');
  await click('Plan full term');
  await expect(root.getByText('Include paired practice.', { exact: true })).toBeVisible();
  await expect(root.getByText('Approved', { exact: true })).toBeVisible();
  await expect(root.getByRole('button', { name: 'Submit scheme and all lessons' })).toHaveCount(0);
});

test('planner bell opens the submitted lesson, tracks read status and links a teacher to feedback', async ({
  page,
}) => {
  test.setTimeout(110000);
  const { backend, root, click, records } = await school(page);
  await root.getByLabel('Days or periods').selectOption('1');
  await click('Plan reteaching');
  await root.getByLabel(/I have checked/).check();
  await click('Submit for approval');
  await expect(
    root.getByText('In review', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  const plan = Array.from(records.values())[0];
  const alert = {
    id: crypto.randomUUID(),
    plan_id: plan.id,
    event: 'submitted',
    is_scheme: false,
    term: plan.term,
    week: plan.week,
    class_id: plan.classId,
    subject: plan.subject,
    author: plan.author,
    created_at: new Date().toISOString(),
    read_at: null as string | null,
  };
  await page.route('**/functions/v1/planner-notifications', async (route) => {
    const data = route.request().postDataJSON();
    if (data.read?.includes(alert.id)) alert.read_at = new Date().toISOString();
    return route.fulfill({ json: { items: [alert] } });
  });
  await backend.login('Administrator');
  const unread = page.getByRole('button', { name: 'Planner notifications, 1 unread' });
  await unread.click();
  const dialog = page.getByRole('dialog', { name: 'Planner notifications' });
  await dialog.getByRole('link', { name: /submitted a week/ }).click();
  await expect(root.getByText('Headteacher decision')).toBeVisible();
  await expect.poll(() => alert.read_at).not.toBeNull();
  await root.getByLabel('Private feedback').fill('Please clarify the example.');
  await click('Send private comment');
  await expect(root.getByText('Please clarify the example.')).toBeVisible();
  expect(plan.status).toBe('submitted');
  alert.event = 'comment';
  alert.read_at = null;
  alert.id = crypto.randomUUID();
  await backend.login('Teacher');
  await page.setViewportSize({ width: 375, height: 812 });
  await unread.click();
  await dialog.getByRole('button', { name: 'Mark shown as read' }).click();
  await expect(dialog.getByText('Unread ·')).toHaveCount(0);
  await dialog.getByRole('link', { name: /New comment/ }).click();
  await expect(root.getByText('Please clarify the example.')).toBeVisible();
  await expect(root.getByText('Headteacher decision')).toHaveCount(0);
});

test('graph lessons show the source data, worked answers and restorable links in both exports', async ({
  page,
}, info) => {
  test.setTimeout(150000);
  const { root, click } = await school(page);
  await root.getByRole('combobox', { name: 'Subject' }).selectOption('Mathematics');
  await click('New lesson');
  await root.getByLabel('NaCCA level').selectOption('Basic 5');
  await root.getByLabel('Find an indicator').fill('B5.4.1.2.1');
  await root.getByRole('checkbox').first().check();
  await root.getByLabel('Days or periods').selectOption('1');
  await click('Prepare lesson');
  await expect(root.locator('.tp-chart')).toContainText('Library loans by subject');
  await expect(root.locator('.tp-example')).toContainText('from 4 to 8 loans');
  await expect(root.locator('.tp-aid img')).toHaveJSProperty('naturalWidth', 1200);
  const url = 'https://www.mathsisfun.com/data/bar-graphs.html';
  const activity = root.locator('.tp-resources a[href="' + url + '"]');
  await expect(activity).toBeVisible();
  await root.getByRole('button', { name: 'Remove link' }).first().click();
  await expect(activity).toHaveCount(0);
  await click('Restore suggested links');
  await expect(activity).toBeVisible();
  await click('Edit lesson notes');
  await root.getByLabel('Day 1 example practice').fill('Compare the Monday and Tuesday totals.');
  const files = await downloadPlan(page, click, info, 'Library-loans');
  const entries = unzipSync(files.docx);
  const xml = strFromU8(entries['word/document.xml']);
  expect(xml).toContain('<w:drawing>');
  expect(xml).toContain('Compare the Monday and Tuesday totals.');
  expect(strFromU8(entries['word/_rels/document.xml.rels'])).toContain(url);
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loading = pdf.getDocument({ data: new Uint8Array(files.pdf) });
  const doc = await loading.promise;
  let found = false;
  for (let i = 1; i <= doc.numPages; i++) {
    if ((await (await doc.getPage(i)).getAnnotations()).some((a) => a.url === url)) found = true;
  }
  await loading.destroy();
  expect(found).toBe(true);
});

test('regenerate a saved lesson keeps teacher edits, previews new aids and protects approved originals', async ({
  page,
}, info) => {
  test.setTimeout(170000);
  const { root, click, records } = await school(page);
  await root.getByRole('combobox', { name: 'Subject' }).selectOption('Mathematics');
  await click('New lesson');
  await root.getByLabel('NaCCA level').selectOption('Basic 5');
  await root.getByLabel('Find an indicator').fill('B5.4.1.2.1');
  await root.getByRole('checkbox').first().check();
  await root.getByLabel('Days or periods').selectOption('1');
  await click('Prepare lesson');
  await click('Save draft');
  await expect(root.locator('.tp-list button')).toHaveCount(1);
  const old = [...records.values()][0];
  if (!('days' in old.notes)) throw Error('Expected weekly notes');
  const day = old.notes.days[0];
  delete day.example;
  day.visual = { kind: 'Concept map', caption: 'Our reading groups', terms: 'Books,Maths,English' };
  day.additions = [{ title: 'My classroom routine', body: 'Work in table groups.' }];
  day.board = 'Teacher board notes';
  old.resources = [{ title: 'Our reading site', url: 'https://example.org/books' }];
  old.questions[0].prompt = 'My own quiz question';
  const before = structuredClone(old);
  const open = async () => {
    await page.reload();
    await root.getByRole('combobox', { name: 'Subject' }).selectOption('Mathematics');
    await root.locator('.tp-list button').first().click();
  };
  await open();
  await click('Edit lesson notes');
  await root.getByLabel('Day 1 board summary').fill('Updated teacher board notes');
  await root.getByLabel(/I have checked/).check();
  await page.setViewportSize({ width: 375, height: 812 });
  await click('Regenerate lesson');
  const dialog = page.getByRole('dialog', { name: 'Preview lesson enhancements' });
  await dialog.getByText('Preview day 1').click();
  await expect(dialog.locator('.tp-chart')).toContainText('Library loans by subject');
  await expect(dialog.locator('.tp-aid img')).toHaveJSProperty('naturalWidth', 1200);
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await click('Cancel');
  await expect(root.locator('.tp-chart')).toHaveCount(0);
  await expect(root.getByLabel(/I have checked/)).toBeChecked();
  await click('Regenerate lesson');
  await click('Apply enhancements');
  await expect(root.getByLabel(/I have checked/)).not.toBeChecked();
  await expect(root.locator('.tp-chart')).toHaveCount(1);
  await click('Undo enhancements');
  await expect(root.getByLabel('Day 1 board summary')).toHaveValue('Updated teacher board notes');
  await expect(root.locator('.tp-chart')).toHaveCount(0);
  await click('Regenerate lesson');
  await dialog.getByRole('checkbox', { name: /Learning Hub/ }).uncheck();
  await click('Apply enhancements');
  await root.getByLabel('Day 1 supplement 1 example practice').fill('Count our own class loans.');
  expect(records.get(old.id)).toEqual(before);
  await click('Save draft');
  await expect(root.locator('.tp-list button')).toHaveCount(1);
  const saved = records.get(old.id)!;
  expect(saved.resources).toContainEqual(old.resources[0]);
  expect(saved.resources.some((r) => r.url.includes('learning-hub'))).toBe(false);
  expect(saved.questions).toEqual(before.questions);
  await root.locator('.tp-list button').first().click();
  await expect(root.locator('.tp-aid img')).toHaveCount(2);
  await expect(root.locator('.tp-example')).toContainText('Count our own class loans.');
  await expect(root.locator('.lesson-board')).toContainText('Updated teacher board notes');
  await click('Regenerate lesson');
  await expect(dialog.getByRole('checkbox', { name: /Day 1/ })).not.toBeChecked();
  await click('Cancel');
  const files = await downloadPlan(page, click, info, 'Enhanced-lesson');
  const docx = unzipSync(files.docx);
  const xml = strFromU8(docx['word/document.xml']);
  expect(xml.match(/<w:drawing>/g)).toHaveLength(2);
  for (const text of [
    'Count our own class loans.',
    'Our reading groups',
    'My classroom routine',
    'Updated teacher board notes',
    'My own quiz question',
  ])
    expect(xml).toContain(text);
  expect(strFromU8(docx['word/_rels/document.xml.rels'])).toContain('https://example.org/books');
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loading = pdf.getDocument({ data: new Uint8Array(files.pdf) });
  const doc = await loading.promise;
  let words = '';
  for (let i = 1; i <= doc.numPages; i++)
    words +=
      (await (await doc.getPage(i)).getTextContent()).items
        .map((t) => ('str' in t ? t.str : ''))
        .join(' ') + ' ';
  await loading.destroy();
  expect(words.replace(/\s+/g, ' ')).toContain('Count our own class loans.');
  saved.status = 'approved';
  const approved = structuredClone(saved);
  await open();
  await expect(root.getByRole('button', { name: 'Regenerate lesson' })).toHaveCount(0);
  await click('Enhance as new draft');
  await click('Create enhanced draft');
  await expect(root.getByLabel('Week', { exact: true })).toHaveValue('2');
  await click('Save draft');
  await expect(root.locator('.tp-list button')).toHaveCount(2);
  expect(records.get(saved.id)).toEqual(approved);
  expect([...records.values()].find((p) => p.id !== saved.id)?.status).toBe('draft');
});

test('custom topics use online sources, keep edits and export images and YouTube links', async ({
  page,
}, info) => {
  test.setTimeout(240000);
  const { root, click, records } = await school(page);
  const requests: string[] = [];
  await page.route('**/functions/v1/learning-hub', async (route) => {
    const raw = route.request().postDataJSON();
    if (raw.action !== 'lesson-research') return route.fallback();
    requests.push(raw.topic);
    expect(Object.keys(raw).sort()).toEqual([
      'action',
      'classId',
      'goal',
      'id',
      'level',
      'standard',
      'subject',
      'topic',
    ]);
    if (requests.length === 2) return route.fulfill({ json: { reading: null } });
    return route.fulfill({
      json: {
        reading: {
          explanation: 'Each pixel stores a colour. Together pixels form the image.',
          example: 'Colour two squares blue and two yellow in a row of four pixels.',
          activity: 'Create a small image using a grid.',
          question: 'What does one pixel store?',
          answer: 'A colour.',
          keywords: ['colour', 'pixel'],
          video: { id: 'abcdefghijk', title: 'Make pixel art' },
          sources: [{ title: 'Pixel art lesson', url: 'https://example.org/pixels' }],
        },
        image: {
          credit: 'Pixel grid · Example · CC0',
          url: 'https://example.org/grid',
          photo:
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        },
      },
    });
  });
  await root.getByRole('combobox', { name: 'Subject' }).selectOption('Computing');
  await click('New lesson');
  await root.getByLabel('NaCCA level').selectOption('Basic 4');
  for (const title of ['Pixel art', 'Digital images']) {
    await root.getByLabel('Add a topic').fill(title);
    await click('Add topic');
  }
  await click('Prepare weekly plan');
  await expect(root.locator('.lesson-reading').first()).toContainText('Each pixel stores');
  expect(requests.sort()).toEqual(['Digital images', 'Pixel art']);
  await expect(root.locator('.lesson-reading img').first()).toHaveAttribute(
    'src',
    /^data:image\/jpeg/,
  );
  await expect(root.getByText(/Search YouTube for Digital images/).first()).toBeVisible();
  await click('Edit lesson notes');
  await root.getByLabel('Day 1 board summary').fill('Keep the teacher drawing.');
  await click('Search online');
  await expect(root.getByRole('button', { name: 'Search online' })).toHaveCount(0);
  await expect(root.getByLabel('Day 1 board summary')).toHaveValue('Keep the teacher drawing.');
  const files = await downloadPlan(page, click, info, 'research');
  const archive = unzipSync(files.docx);
  const links = strFromU8(archive['word/_rels/document.xml.rels']);
  expect(links).toContain('example.org/pixels');
  expect(links).toContain('youtube.com/watch?v=abcdefghijk');
  expect(strFromU8(archive['word/document.xml'])).toContain('Keep the teacher drawing.');
  expect(files.pdf.subarray(0, 5).toString()).toBe('%PDF-');
  await click('Save draft');
  await expect.poll(() => records.size).toBe(1);
  const saved = [...records.values()][0];
  expect(saved.skillId).toEqual('topic:B4:Pixel art');
  expect(JSON.stringify(saved.notes)).toContain('Pixel grid');
});
