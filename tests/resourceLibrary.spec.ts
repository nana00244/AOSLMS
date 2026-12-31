import { test, expect } from '@playwright/test';
import { mockWorkspace } from './helpers/workspace';
import { seed } from '../src/data';

test.setTimeout(75000);

async function mockYouTube(page: import('@playwright/test').Page) {
  await page.route('https://www.youtube.com/iframe_api', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `
 window.YT={Player:class{
 constructor(frame,options){this.options=options;window.pauseVideo=()=>{options.events.onStateChange({data:1});options.events.onStateChange({data:2})}}
 getCurrentTime(){return 88.4}
 destroy(){}
 }};
 window.onYouTubeIframeAPIReady();
 `,
    }),
  );
  await page.route('https://www.youtube-nocookie.com/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: 'Test player' }),
  );
}

test('library staff create a category and view a video alongside a readable handout', async ({
  page,
}) => {
  const workspace = await mockWorkspace(page);
  await mockYouTube(page);
  await page.goto('/#/resources');
  await page.getByText('Add resource', { exact: true }).click();
  await page.getByLabel('Resource title').fill('Angles');
  await page.getByLabel('Category', { exact: true }).selectOption('');
  await page.getByLabel('New category').fill('  Revision  guides ');
  await page.getByLabel('Text handout').fill('First line\n\nSecond line');
  await page.getByLabel('Resource or video link').fill('https://youtu.be/abc123XYZ_0?t=60');
  await page.getByRole('button', { name: 'Share resource' }).click();
  await page.getByLabel('View Angles').click();
  await expect(page.locator('iframe')).toHaveAttribute(
    'src',
    'https://www.youtube-nocookie.com/embed/abc123XYZ_0?start=60&enablejsapi=1&origin=' +
      encodeURIComponent(new URL(page.url()).origin),
  );

  const player = page.getByRole('region', { name: 'Video preview' });
  await player.getByRole('button', { name: 'Full screen' }).click();
  await expect(player.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
  await player.getByLabel('Zoom in').click();
  await expect(player.getByText('125%')).toBeVisible();
  await player.getByRole('button', { name: 'Exit full screen' }).click();
  await expect(player.getByRole('button', { name: 'Full screen', exact: true })).toBeVisible();
  const article = page.locator('.handout article');
  await expect(article).toContainText('Second line');

  const text = page.getByRole('region', { name: 'Text preview' });
  await text.getByLabel('Zoom in').click();
  await expect(article).toHaveCSS('font-size', '22.5px');
  await text.getByRole('button', { name: 'Full screen' }).click();
  await expect(text.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
  await text.getByLabel('Reset zoom').click();
  await expect(article).toHaveCSS('font-size', '18px');
  await text.getByRole('button', { name: 'Exit full screen' }).click();
  await expect(text.getByRole('button', { name: 'Full screen', exact: true })).toBeVisible();
  await page.waitForFunction(() => typeof (window as any).pauseVideo === 'function');
  await page.evaluate(() => (window as any).pauseVideo());
  await page.keyboard.press('Escape');
  await page.getByLabel('View Angles').click();
  await expect(page.locator('iframe')).toHaveAttribute('src', /start=88&/);
  await expect(player.getByText('125%')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect
    .poll(() => workspace.state().resources.find((r) => r.title === 'Angles')?.category)
    .toBe('Revision guides');
  await page.getByText('Add resource', { exact: true }).click();
  await page.getByLabel('Category', { exact: true }).selectOption('Revision guides');
});
test('library teacher edits and deletes another uploader’s handout on a phone', async ({
  page,
}) => {
  const state = seed();
  const original = state.resources[0];
  original.uploadedBy = state.users.find((u) => u.role === 'Administrator')!.id;
  original.targetClassIds = ['all'];
  original.term = 3;
  const backend = await mockWorkspace(page, state, 'Teacher');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#/resources');
  await page.getByLabel('Edit ' + original.title).click();
  await page.getByLabel('Resource title').fill('Revised handout');
  await page.getByRole('button', { name: 'Save resource' }).click();
  await expect
    .poll(() => backend.state().resources.find((r) => r.id === original.id)?.title)
    .toBe('Revised handout');
  await page.getByLabel('View Revised handout').click();
  await expect(page.locator('.handout article')).toBeVisible();
  expect(await page.locator('.modal').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.keyboard.press('Escape');
  page.once('dialog', (d) => d.accept());
  await page.getByLabel('Delete Revised handout').click();
  await expect.poll(() => backend.state().resources.some((r) => r.id === original.id)).toBe(false);
});
test('library student opens a private PDF in the stream without a download', async ({ page }) => {
  await page.setContent('<div>Page one</div><div style="break-before:page">Second page</div>');
  const pdf = await page.pdf();
  const state = seed();
  state.resources = [
    {
      ...state.resources[0],
      content: '',
      targetClassIds: ['all'],
      storagePath: 'owner/file.pdf',
      filename: 'file.pdf',
      type: 'PDF',
    },
  ];
  await mockWorkspace(page, state, 'Student');
  const url = 'https://itqfnzqksuacbeemrqok.supabase.co/storage/v1/object/sign/test.pdf';
  await page.route('**/functions/v1/workspace*', (r) =>
    r.request().postDataJSON()?.action === 'file-url' ? r.fulfill({ json: { url } }) : r.fallback(),
  );
  await page.route(url, (r) =>
    r.fulfill({
      headers: { 'Content-Disposition': 'attachment' },
      contentType: 'application/pdf',
      body: pdf,
    }),
  );
  let downloaded = false;
  page.on('download', () => {
    downloaded = true;
  });
  await page.goto('/#/student/stream');
  await page.getByRole('button', { name: 'View resource' }).click();
  await expect(page.getByLabel('PDF page 1')).toBeVisible({ timeout: 15000 });
  const reader = page.getByRole('region', { name: 'PDF preview' });
  await reader.getByText('Next').click();
  await reader.getByRole('button', { name: 'Full screen' }).click();
  await reader.getByLabel('Zoom in').click();
  await expect(reader.getByText('125%')).toBeVisible();
  await expect(reader.getByLabel('PDF pages')).toHaveAttribute('aria-busy', 'false');
  await expect
    .poll(() =>
      reader.locator('canvas').evaluate((c) => c.clientWidth > c.parentElement!.clientWidth),
    )
    .toBe(true);
  await reader.getByRole('button', { name: 'Exit full screen' }).click();
  await expect(reader.getByText('Page 2 of 2')).toBeVisible();
  await reader.getByLabel('Zoom out').click();
  await expect(reader.getByText('100%')).toBeVisible();
  await reader.getByLabel('Zoom in').click();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'View resource' }).click();
  await expect(reader.getByText('Page 2 of 2')).toBeVisible();
  await expect(reader.getByText('125%')).toBeVisible();
  expect(downloaded).toBe(false);
});

test('library keeps an uploaded attachment on edit and removes it on request', async ({ page }) => {
  const backend = await mockWorkspace(page);
  await page.goto('/#/resources');
  await page.getByText('Add resource', { exact: true }).click();
  await page.getByLabel('Resource title').fill('Teaching guide');
  await page.getByLabel('Text handout').fill('Read the attached guide.');
  await page.getByLabel('Upload a resource file').setInputFiles({
    name: 'guide.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.alloc(6 * 1024 * 1024),
  });
  await page.getByRole('button', { name: 'Share resource' }).click();
  const current = () => backend.state().resources.find((r) => r.title === 'Teaching guide');
  await expect.poll(() => current()?.storagePath).toMatch(/guide.pdf$/);
  const path = current()?.storagePath;
  await page.getByLabel('Edit Teaching guide').click();
  await page.getByLabel('Description').fill('Updated notes');
  await page.getByText('Save resource', { exact: true }).click();
  await expect.poll(() => current()?.description).toBe('Updated notes');
  expect(current()?.storagePath).toBe(path);
  await page.getByLabel('Edit Teaching guide').click();
  await page.getByText('Remove file', { exact: true }).click();
  await page.getByText('Save resource', { exact: true }).click();
  await expect.poll(() => current()?.storagePath).toBeUndefined();
  expect(current()?.filename).toBeUndefined();
  expect(current()?.type).toBe('TXT');
});

for (const ext of ['docx', 'xlsx', 'pptx']) {
  test(
    'formatted Office preview renders images, styled tables and charts for ' + ext,
    async ({ page }) => {
      const state = seed();
      const filename = 'club.' + ext;
      const path = 'owner/' + filename;
      const resource = {
        ...state.resources[0],
        content: '',
        title: 'Reading club',
        storagePath: path,
        filename,
        type: ext.toUpperCase(),
      };
      state.resources = [resource];
      await mockWorkspace(page, state, 'Teacher');
      const url = 'https://itqfnzqksuacbeemrqok.supabase.co/storage/v1/object/sign/' + filename;
      await page.route('**/functions/v1/workspace*', (r) => {
        const input = r.request().postDataJSON();
        if (input?.action !== 'file-url') return r.fallback();
        expect(input.resourceId).toBe(resource.id);
        expect(input.path).toBe(path);
        return r.fulfill({ json: { url } });
      });
      await page.route(url, (r) =>
        r.fulfill({
          path: 'tests/fixtures/office/' + filename,
          headers: { 'Content-Disposition': 'attachment' },
        }),
      );
      let downloaded = false;
      page.on('download', () => (downloaded = true));
      await page.goto('/#/resources');
      await page.getByLabel('View Reading club').click();
      const preview = page.getByRole('region', { name: 'Office preview' });
      await expect(preview.getByLabel('Zoom in')).toBeVisible({ timeout: 12500 });
      await expect
        .poll(
          () =>
            preview.locator('canvas').evaluateAll((nodes) => {
              // The fixtures contain a red and green image, a blue table and orange chart bars.
              let red = 0,
                green = 0,
                blue = 0,
                orange = 0;
              for (const node of nodes) {
                const source = node as HTMLCanvasElement;
                if (!source.width || !source.height) continue;
                const canvas = document.createElement('canvas');
                canvas.width = source.width;
                canvas.height = source.height;
                const ctx = canvas.getContext('2d')!;
                ctx.drawImage(source, 0, 0);
                const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                for (let i = 0; i < data.length; i += 16) {
                  const r = data[i],
                    g = data[i + 1],
                    b = data[i + 2];
                  if (r > 240 && g < 95 && b > 100 && b < 135) red++;
                  if (r < 40 && g > 168 && g < 203 && b > 135 && b < 170) green++;
                  if (b > 150 && b > r + 55) blue++;
                  if (r > 230 && g > 115 && g < 160 && b < 65) orange++;
                }
              }
              return { image: red > 10 && green > 10, table: blue > 10, chart: orange > 10 };
            }),
          { timeout: 10000 },
        )
        .toMatchObject({ image: true, table: true, chart: true });
      if (ext === 'xlsx') {
        await preview.getByText('Notes', { exact: true }).click();
        await expect(preview.getByText('Sheet 2 of 2')).toBeVisible();
        await preview.getByText('Reading log', { exact: true }).click();
      }
      await page.setViewportSize({ width: 375, height: 812 });
      await expect
        .poll(() => page.locator('.modal').evaluate((el) => el.scrollWidth <= el.clientWidth))
        .toBe(true);
      await preview.getByLabel('Zoom in').click();
      await preview.getByText('Fit width').click();
      await preview.getByRole('button', { name: 'Full screen' }).click();
      await expect(preview.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
      await expect
        .poll(() =>
          preview.evaluate(
            (el) =>
              el.clientWidth >= window.innerWidth - 2 && el.clientHeight >= window.innerHeight - 2,
          ),
        )
        .toBe(true);
      await preview.getByLabel('Reset zoom').click();
      await expect(preview.getByText('100%', { exact: true }).first()).toBeVisible();
      await preview.getByRole('button', { name: 'Exit full screen' }).click();
      await expect(preview.getByRole('button', { name: 'Full screen', exact: true })).toBeVisible();
      if (ext === 'xlsx') await preview.getByText('Notes', { exact: true }).click();
      else {
        await scrollOfficeToEnd(preview);
      }
      const second = (ext === 'docx' ? 'Page' : ext === 'xlsx' ? 'Sheet' : 'Slide') + ' 2 of 2';
      await expect(preview.getByText(second)).toBeVisible();
      await page.getByRole('button', { name: 'Close dialog' }).click();
      await page.getByLabel('View Reading club').click();
      await expect(preview.getByText(second)).toBeVisible({ timeout: 15000 });
      await expect(preview.getByText('100%', { exact: true }).first()).toBeVisible();
      await preview.getByText('Text view').click();
      await expect(page.locator('.handout article')).toContainText('Reading club');
      expect(downloaded).toBe(false);
    },
  );
}

async function scrollOfficeToEnd(preview: import('@playwright/test').Locator) {
  await preview.locator('.office-surface').evaluate((el) => {
    const scroll = [el, ...Array.from(el.querySelectorAll('*'))].find(
      (node) =>
        node.scrollHeight > node.clientHeight + 20 &&
        /scroll|auto/.test(getComputedStyle(node).overflowY),
    );
    if (!scroll) throw Error('Missing scroll surface');
    scroll.scrollTop = scroll.scrollHeight;
  });
}

async function courseworkFiles(page: import('@playwright/test').Page, role: 'Student' | 'Teacher') {
  const state = seed();
  Object.assign(state.assignments[1], { filename: 'club.docx', storagePath: 'u2/club.docx' });
  Object.assign(state.submissions[0], { filename: 'club.xlsx', storagePath: 'u3/club.xlsx' });
  const backend = await mockWorkspace(page, state, role);
  const prefix = 'https://itqfnzqksuacbeemrqok.supabase.co/storage/v1/object/sign/';
  await page.route('**/functions/v1/workspace*', (r) => {
    const input = r.request().postDataJSON();
    if (input?.action !== 'file-url') return r.fallback();
    const record = input.assignmentId
      ? backend.state().assignments.find((a) => a.id === input.assignmentId)
      : backend.state().submissions.find((s) => s.id === input.submissionId);
    expect(record?.storagePath).toBe(input.path);
    return r.fulfill({ json: { url: prefix + record!.filename } });
  });
  await page.route(prefix + '*', (r) =>
    r.fulfill({
      path: 'tests/fixtures/office/' + new URL(r.request().url()).pathname.split('/').pop(),
      headers: { 'Content-Disposition': 'attachment' },
    }),
  );
  page.on('download', () => {
    throw Error('Preview should not start a download');
  });
  return backend;
}

test('coursework files let students read an assignment and preview a submission before and after saving', async ({
  page,
}) => {
  const backend = await courseworkFiles(page, 'Student');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/student/assignments/a2');
  await page.getByText('View assignment file', { exact: true }).click();
  await expect(page.getByText('Page 1 of 2')).toBeVisible({ timeout: 15000 });

  const office = page.getByRole('region', { name: 'Office preview' });
  await office.getByLabel('Reset zoom').click();
  await scrollOfficeToEnd(office);
  await expect(office.getByText('Page 2 of 2')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByText('View assignment file', { exact: true }).click();
  await expect(office.getByText('Page 2 of 2')).toBeVisible({ timeout: 15000 });
  await expect(office.getByText('100%', { exact: true }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByLabel('Your response').fill('Reading club slides');
  await page.getByLabel('Document (optional)').setInputFiles('tests/fixtures/office/club.pptx');
  await page.getByText('Preview selected file').click();
  await expect(page.getByText('Slide 1 of 2')).toBeVisible({ timeout: 15000 });

  await office.getByLabel('Reset zoom').click();
  await scrollOfficeToEnd(office);
  await expect(office.getByText('Slide 2 of 2')).toBeVisible();
  await page.getByText('Hide preview', { exact: true }).click();
  await page.getByText('Preview selected file', { exact: true }).click();
  await expect(office.getByText('Slide 2 of 2')).toBeVisible({ timeout: 15000 });
  expect(backend.saves()).toBe(0);
  await page.getByText('Submit assignment', { exact: true }).click();
  await expect
    .poll(() => backend.state().submissions.find((s) => s.assignmentId === 'a2')?.filename)
    .toBe('club.pptx');
  await page.getByText('View submitted file', { exact: true }).click();
  await expect(page.getByText('Slide 1 of 2')).toBeVisible({ timeout: 15000 });

  await expect(office.getByText('100%', { exact: true }).first()).toBeVisible();
  await scrollOfficeToEnd(office);
  await expect(office.getByText('Slide 2 of 2')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByText('View submitted file', { exact: true }).click();
  await expect(office.getByText('Slide 2 of 2')).toBeVisible({ timeout: 15000 });
  await page.keyboard.press('Escape');
  await page.getByLabel('Your response').fill('Corrected answer');
  await page.getByText('Update submission', { exact: true }).click();
  await expect
    .poll(() => backend.state().submissions.find((s) => s.assignmentId === 'a2'))
    .toMatchObject({ text: 'Corrected answer', filename: 'club.pptx' });
});

test('coursework files let a teacher inspect a spreadsheet while grading without losing feedback', async ({
  page,
}) => {
  const backend = await courseworkFiles(page, 'Teacher');
  await page.goto('/#/coursework');
  await page.getByRole('button', { name: 'Review', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Feedback').fill('Correct totals');
  await dialog.getByText('View submitted file', { exact: true }).click();
  await expect(dialog.getByText('Sheet 1 of 2')).toBeVisible({ timeout: 15000 });
  await dialog.getByText('Notes', { exact: true }).click();
  await expect(dialog.getByText('Sheet 2 of 2')).toBeVisible();
  await dialog.getByLabel('Zoom in').click();
  const zoom = await dialog.getByLabel('Reset zoom').textContent();
  await dialog.getByText('Hide submitted file').click();
  await dialog.getByText('View submitted file', { exact: true }).click();
  await expect(dialog.getByText('Sheet 2 of 2')).toBeVisible({ timeout: 15000 });
  await expect(dialog.getByLabel('Reset zoom')).toHaveText(zoom!);
  await dialog.getByText('Hide submitted file').click();
  await expect(dialog.getByLabel('Feedback')).toHaveValue('Correct totals');
  await dialog.getByText('Save grade').click();
  await expect.poll(() => backend.state().submissions[0].feedback).toBe('Correct totals');
});

test('coursework files can be published, opened and replaced by a teacher', async ({ page }) => {
  const backend = await courseworkFiles(page, 'Teacher');
  await page.goto('/#/coursework');
  await page.getByText('Create assignment', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Assignment title').fill('Class reading project');
  await dialog.getByLabel('Instructions').fill('Review the table.');
  await dialog.getByLabel('Assignment attachment').setInputFiles('tests/fixtures/office/club.xlsx');
  await dialog.getByText('Preview selected file').click();
  await expect(dialog.getByText('Sheet 1 of 2')).toBeVisible({ timeout: 15000 });
  await dialog.getByText('Publish assignment').click();
  const current = () =>
    backend.state().assignments.find((a) => a.title === 'Class reading project');
  await expect.poll(() => current()?.filename).toBe('club.xlsx');
  const card = page.locator('.assignment-card').filter({ hasText: 'Class reading project' });
  await card.getByText('View assignment file').click();
  await expect(dialog.getByText('Sheet 1 of 2')).toBeVisible({ timeout: 15000 });
  await page.keyboard.press('Escape');
  await card.getByText('Replace file').click();
  await dialog.getByLabel('Assignment attachment').setInputFiles('tests/fixtures/office/club.docx');
  await dialog.getByText('Save attachment').click();
  await expect.poll(() => current()?.filename).toBe('club.docx');
  await card.getByText('View assignment file').click();
  await expect(dialog.getByText('Page 1 of 2')).toBeVisible({ timeout: 15000 });
});

test('web page preview zooms without reloading and Escape restores the on-page view on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() =>
    Object.defineProperty(document, 'fullscreenEnabled', { value: false }),
  );
  const state = seed();
  const url = 'https://example.org/lesson';
  state.resources = [
    { ...state.resources[0], title: 'Learning site', content: '', url, type: 'Link' },
  ];
  await mockWorkspace(page, state, 'Teacher');
  let loads = 0;
  await page.route(url, (route) => {
    loads++;
    return route.fulfill({ contentType: 'text/html', body: '<p>Read this page</p>' });
  });
  await page.goto('/#/resources');
  await page.getByLabel('View Learning site').click();
  const reader = page.getByRole('region', { name: 'Web page preview' });
  await expect(reader.frameLocator('iframe').getByText('Read this page')).toBeVisible();
  await expect(reader.getByRole('link', { name: 'Open link' })).toHaveAttribute('href', url);
  await expect(reader.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts');
  await reader.getByRole('button', { name: 'Full screen' }).click();
  await expect(reader.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
  await expect
    .poll(() => reader.evaluate((el) => Math.round(el.getBoundingClientRect().height)))
    .toBe(740);
  await expect.poll(() => reader.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const width = await reader.locator('iframe').evaluate((el) => el.getBoundingClientRect().width);
  await reader.getByLabel('Zoom in').click();
  await expect
    .poll(() => reader.locator('iframe').evaluate((el) => el.getBoundingClientRect().width))
    .toBeGreaterThan(width * 1.2);
  await page.keyboard.press('Escape');
  await expect(reader.getByRole('button', { name: 'Full screen', exact: true })).toBeVisible();
  await expect(reader.getByText('125%')).toBeVisible();
  expect(loads).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('reading progress follows the signed-in reader across devices and resets for replaced content', async ({
  page,
}) => {
  const state = seed();
  const item = {
    ...state.resources[0],
    title: 'Field notes',
    targetClassIds: ['all'],
    content: 'An observation from the field.\n'.repeat(150),
  };
  state.resources = [item];
  const workspace = await mockWorkspace(page, state, 'Teacher');
  const rows = new Map<string, any>();
  await page.route('**/rest/v1/resource_reading_progress*', (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      for (const row of request.postDataJSON()) rows.set(row.user_id + ':' + row.item_key, row);
      return route.fulfill({ status: 201, body: '' });
    }
    const owner = new URL(request.url()).searchParams.get('user_id')?.slice(3);
    return route.fulfill({ json: [...rows.values()].filter((r) => r.user_id === owner) });
  });
  const open = async () => {
    await page.goto('/#/resources');
    await page.getByLabel('View Field notes').click();
  };
  await open();
  const area = page.getByLabel('Reading area');
  const offset = () => area.evaluate((el) => el.scrollTop);
  await page.getByLabel('Zoom in').click();
  await area.evaluate((el) => {
    el.scrollTop = 820;
  });
  await expect.poll(offset).toBeGreaterThan(800);
  await page.getByLabel('Close dialog').click();
  await expect.poll(() => rows.size).toBe(2);
  expect(JSON.stringify([...rows.values()])).not.toContain('observation');
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage))
      if (k.includes(':reading:v1:')) localStorage.removeItem(k);
  });
  await page.reload();
  await open();
  await expect(page.getByText('125%', { exact: true })).toBeVisible();
  await expect.poll(offset).toBeGreaterThan(790);
  await page.getByLabel('Close dialog').click();
  await workspace.login('Administrator');
  await open();
  await expect(page.getByText('100%', { exact: true })).toBeVisible();
  expect(await offset()).toBe(0);
  await page.getByLabel('Close dialog').click();
  workspace.replace({ ...state, resources: [{ ...item, content: 'New chapter\n'.repeat(180) }] });
  await workspace.login('Teacher');
  await open();
  await expect(page.getByText('125%', { exact: true })).toBeVisible();
  expect(await offset()).toBe(0);
});

async function mockUploadedVideo(page: import('@playwright/test').Page) {
  const data = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 160;
    const stream = canvas.captureStream(15);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks: Blob[] = [];
    const done = new Promise<string>((resolve) => {
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(new Blob(chunks, { type: 'video/webm' }));
      };
    });
    recorder.start();
    for (let i = 0; i < 36; i++) {
      const c = canvas.getContext('2d')!;
      c.fillStyle = 'white';
      c.fillRect(0, 0, 240, 160);
      c.fillStyle = 'blue';
      c.fillRect(0, 0, 20 + i * 10, 64);
      await new Promise((r) => setTimeout(r, 80));
    }
    recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
    return done;
  });

  const url = 'https://itqfnzqksuacbeemrqok.supabase.co/storage/v1/object/sign/demo.webm';
  await page.route('**/functions/v1/workspace*', (r) =>
    r.request().postDataJSON()?.action === 'file-url' ? r.fulfill({ json: { url } }) : r.fallback(),
  );
  await page.route(url, (r) =>
    r.fulfill({ contentType: 'video/webm', body: Buffer.from(data.split(',')[1], 'base64') }),
  );
}
test('uploaded video resumes at the paused time and starts over after completion', async ({
  page,
}) => {
  const state = seed();
  state.resources = [
    {
      ...state.resources[0],
      title: 'Movie',
      filename: 'demo.webm',
      storagePath: 'owner/demo.webm',
      content: '',
      type: 'WEBM',
    },
  ];
  await mockWorkspace(page, state, 'Teacher');
  await mockUploadedVideo(page);
  await page.goto('/#/resources');
  await page.getByLabel('View Movie').click();
  const player = page.locator('video');
  await expect.poll(() => player.evaluate((e: HTMLVideoElement) => e.videoWidth)).toBe(240);
  await page.getByLabel('Zoom in').click();
  await player.evaluate((el: HTMLVideoElement) => {
    el.muted = true;
    return el.play();
  });
  await expect
    .poll(() => player.evaluate((el: HTMLVideoElement) => el.currentTime))
    .toBeGreaterThan(0.25);
  await player.evaluate((el: HTMLVideoElement) => el.pause());
  const seconds = await player.evaluate((el: HTMLVideoElement) => el.currentTime);

  await page.getByLabel('Close dialog').click();
  await page.getByLabel('View Movie').click();
  await expect
    .poll(() => player.evaluate((el: HTMLVideoElement) => el.currentTime))
    .toBeCloseTo(seconds, 1);
  await expect(page.getByText('125%', { exact: true })).toBeVisible();
  await player.evaluate((el: HTMLVideoElement) => {
    el.muted = true;
    return el.play();
  });
  await expect
    .poll(() => player.evaluate((el: HTMLVideoElement) => el.ended), { timeout: 12000 })
    .toBe(true);
  await page.getByLabel('Close dialog').click();
  await page.getByLabel('View Movie').click();
  await expect
    .poll(() => player.evaluate((el: HTMLVideoElement) => el.readyState))
    .toBeGreaterThan(0);
  expect(await player.evaluate((el: HTMLVideoElement) => el.currentTime)).toBe(0);
});

test('coursework instructions and linked submission videos resume independently for the teacher and student', async ({
  page,
}) => {
  const state = seed();
  const url = 'https://youtu.be/abc123XYZ_0?t=30';
  state.assignments[0].description =
    'Observe the plant. ' + url + '\n' + 'Record your observations.\n'.repeat(60);
  state.submissions[0].link = url;
  const app = await mockWorkspace(page, state, 'Student');
  await mockYouTube(page);
  await page.goto('/#/student/assignments/a1');
  const dialog = page.getByRole('dialog');
  const player = dialog.locator('iframe');
  await page.getByText('Read instructions', { exact: true }).click();
  await expect(player).toHaveAttribute('src', /start=30&/);
  const area = dialog.getByLabel('Reading area');
  await dialog.getByRole('region', { name: 'Text preview' }).getByLabel('Zoom in').click();
  await area.evaluate((el) => {
    el.scrollTop = 440;
  });
  await expect.poll(() => area.evaluate((el) => el.scrollTop)).toBeGreaterThan(400);
  await page.waitForFunction(() => typeof (window as any).pauseVideo === 'function');
  await page.evaluate(() => (window as any).pauseVideo());
  await page.keyboard.press('Escape');
  await page.getByText('Read instructions', { exact: true }).click();
  await expect(player).toHaveAttribute('src', /start=88&/);
  await expect.poll(() => area.evaluate((el) => el.scrollTop)).toBeGreaterThan(400);
  await page.keyboard.press('Escape');
  await page.getByText('Read submission', { exact: true }).click();
  await expect(player).toHaveAttribute('src', /start=30&/);
  await dialog.getByRole('region', { name: 'Video preview' }).getByLabel('Zoom in').click();
  await page.evaluate(() => (window as any).pauseVideo());
  await page.keyboard.press('Escape');
  await page.getByText('Read submission', { exact: true }).click();
  await expect(player).toHaveAttribute('src', /start=88&/);
  await page.keyboard.press('Escape');
  await app.login('Teacher');
  await page.goto('/#/coursework');
  await page.getByRole('button', { name: 'Review', exact: true }).first().click();
  await dialog.getByText('Read submission', { exact: true }).click();
  await expect(player).toHaveAttribute('src', /start=30&/);
  const video = dialog.getByRole('region', { name: 'Video preview' });
  await expect(video.getByText('100%')).toBeVisible();
  await page.waitForFunction(() => typeof (window as any).pauseVideo === 'function');
  await page.evaluate(() => (window as any).pauseVideo());
  await dialog.getByText('Hide submission', { exact: true }).click();
  await dialog.getByText('Read submission', { exact: true }).click();
  await expect(player).toHaveAttribute('src', /start=88&/);
  expect(app.saves()).toBe(0);
});

test('coursework videos keep separate positions when the same file is assigned, submitted or replaced', async ({
  page,
}) => {
  const state = seed();
  const file = { filename: 'demo.webm', storagePath: 'owner/demo.webm' };
  Object.assign(state.assignments[0], file);
  Object.assign(state.submissions[0], file);
  const workspace = await mockWorkspace(page, state, 'Student');
  await mockUploadedVideo(page);
  await page.goto('/#/student/assignments/a1');
  const video = page.locator('video');
  const open = async (label: string) => {
    await page.getByText(label, { exact: true }).click();
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState))
      .toBeGreaterThan(0);
  };
  const time = () => video.evaluate((v: HTMLVideoElement) => v.currentTime);
  const close = () => page.getByLabel('Close dialog').click();
  await open('View assignment file');
  await page.getByLabel('Zoom in').click();
  await video.evaluate((v: HTMLVideoElement) => {
    v.muted = true;
    return v.play();
  });
  await expect.poll(time).toBeGreaterThan(0.25);
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  const saved = await time();
  await close();
  await open('View submitted file');
  expect(await time()).toBe(0);
  await expect(page.getByText('125%', { exact: true })).toBeVisible();
  await close();
  await open('View assignment file');
  await expect.poll(time).toBeCloseTo(saved, 1);
  await close();
  state.assignments[0].storagePath = 'owner/replaced.webm';
  workspace.replace(state);
  await page.reload();
  await open('View assignment file');
  expect(await time()).toBe(0);
  await expect(page.getByText('125%', { exact: true })).toBeVisible();
});
