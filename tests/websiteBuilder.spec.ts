import { expect, test, type Page, type Route } from '@playwright/test';
import { applyChanges } from '../src/backendAccess';
import { emptyState } from '../src/emptyState';
import { workspaceSchema } from '../src/validation';
import { normalizeSchoolSite } from '../src/schoolWebsiteModel';

async function openEditor(page: Page, rejectPublish = false, campus?: string) {
  const owner = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'webmaster@example.test',
    name: 'Test administrator',
    role: 'Administrator' as const,
    active: true,
    classes: [],
  };
  let state = emptyState();
  state.users = [owner];
  state.settings.publicSite = {
    headline: 'Published school homepage',
    intro: 'Welcome, families.',
    about: 'Learning together',
    contact: 'Visit our school',
    heroImage: '',
  };
  if (campus) {
    state.settings.name = 'River House School';
    const site = normalizeSchoolSite(undefined, state.settings.name);
    site.pages.home.title = 'Life at River House';
    site.pages.contact = { ...site.pages.home, title: 'Visit our campus', intro: 'Cape Coast' };
    site.navigation.push({ label: 'Visit', path: '/school/contact' });
    state.settings.publicSite = site;
  }
  const app_metadata = campus ? { aos_school: campus, aos_portal: 'school-v1' } : {};
  let revision = 1;
  let saves = 0;
  const assets = new Map<string, { body: Buffer; contentType: string }>();
  const backend = async (route: Route) => {
    const url = route.request().url();
    if (campus && url.endsWith('/rpc/school_address')) {
      const body = route.request().postDataJSON();
      expect(body).toEqual(
        body.school_id ? { school_id: campus } : { address_name: 'river-house' },
      );
      return route.fulfill({ json: { id: campus, slug: 'river-house' } });
    }
    if (url.includes('/functions/v1/'))
      expect(new URL(url).searchParams.get('school')).toBe(campus ?? null);
    if (url.includes('/auth/v1/user'))
      return route.fulfill({
        json: {
          id: owner.id,
          email: owner.email,
          app_metadata,
          aud: 'authenticated',
          role: 'authenticated',
        },
      });
    if (url.includes('/storage/v1/object/')) {
      const path = new URL(url).pathname
        .replace('/storage/v1/object/', '')
        .replace(/^public\//, '');
      if (route.request().method() === 'POST') {
        const type = route.request().headers()['content-type'];
        const bytes = route.request().postDataBuffer()!;
        if (type.includes('multipart/form-data')) {
          const form = await new Response(new Uint8Array(bytes), {
            headers: { 'Content-Type': type },
          }).formData();
          const file = [...form.values()].find((v) => typeof v !== 'string') as File;
          assets.set(path, { body: Buffer.from(await file.arrayBuffer()), contentType: file.type });
        } else assets.set(path, { body: bytes, contentType: type });
        return route.fulfill({ json: { Key: path, Id: path } });
      }
      const asset = assets.get(path);
      return asset ? route.fulfill(asset) : route.fulfill({ status: 404 });
    }
    if (url.includes('/functions/v1/school-website')) {
      expect(route.request().postDataJSON().action).toBe('public-content');
      return route.fulfill({ json: { site: state.settings.publicSite } });
    }
    if (!url.includes('/functions/v1/workspace')) return route.fulfill({ json: {} });
    const body = route.request().postDataJSON();
    if (body.action !== 'load') {
      expect(['save-pending', 'save-batch']).toContain(body.action);
      saves++;
      if (rejectPublish) return route.fulfill({ status: 503, json: { error: 'Temporary outage' } });
      for (const save of body.saves || [body]) {
        state = workspaceSchema.parse(applyChanges(state, owner, save.changes)) as typeof state;
      }
      revision++;
    }
    return route.fulfill({ json: { state, revision } });
  };
  await page.addInitScript(
    ({ id, email, campus, app_metadata }) => {
      localStorage.setItem(
        'sb-itqfnzqksuacbeemrqok-auth-token' + (campus ? '-school-' + campus : ''),
        JSON.stringify({
          access_token: 'test-token',
          refresh_token: 'test-refresh',
          token_type: 'bearer',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id, email, app_metadata, aud: 'authenticated', role: 'authenticated' },
        }),
      );
    },
    { ...owner, campus, app_metadata },
  );
  await page.routeWebSocket('**', (socket) => socket.close());
  await page.route('https://*.supabase.co/**', backend);
  await page.goto(campus ? '/?school=' + campus + '#/admin/website' : '/#/admin/website');
  await expect(page.getByRole('button', { name: 'Add section', exact: true })).toBeVisible();
  return { backend, saves: () => saves };
}

test('publishing a hosted school design leaves a sibling site and its login independent', async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  const a = crypto.randomUUID(),
    b = crypto.randomUUID();
  await page.setViewportSize({ width: 1440, height: 900 });
  const editor = await openEditor(page, false, a);
  const sibling = await context.newPage();
  const second = normalizeSchoolSite(undefined, 'Palm Grove Academy');
  second.theme = { accent: '#18533c', layout: 'editorial' };
  second.pages.home.intro = 'Learn with us in Kumasi.';
  second.pages.about = { ...second.pages.home, title: 'Our school' };
  second.navigation.push({ label: 'About us', path: '/school/about' });
  await sibling.route('https://*.supabase.co/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/rpc/school_address')) {
      expect(route.request().postDataJSON()).toEqual({ address_name: 'palm-grove' });
      return route.fulfill({ json: { id: b, slug: 'palm-grove' } });
    }
    expect(url.pathname).toMatch(/school-website$/);
    expect(url.searchParams.get('school')).toBe(b);
    return route.fulfill({ json: { site: second } });
  });
  await sibling.goto('/s/palm-grove');
  const directory = sibling.getByRole('navigation', { name: 'Explore our school' });
  await expect(directory).toBeVisible();
  await page.getByRole('button', { name: 'Brand & navigation' }).click();
  await page.getByLabel('Page layout').selectOption('centred');
  await page.getByLabel('Accent colour', { exact: true }).fill('#77304b');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Website published.', { exact: true })).toBeVisible();
  expect(editor.saves()).toBe(1);
  await page.goto('/s/river-house');
  await expect(page.locator('.school-canvas')).toHaveAttribute('data-layout', 'centred');
  await expect(page.locator('.school-lms')).toHaveCSS('background-color', 'rgb(119, 48, 75)');
  await expect(page.locator('body')).not.toContainText(/Palm Grove|Ayisatu|Techiman/i);
  await page.locator('.school-nav').getByText('Visit').click();
  await expect(page).toHaveURL('/s/river-house#/school/contact');
  await expect(page.getByRole('heading', { name: 'Visit our campus' })).toBeVisible();
  await page.locator('.school-lms').click();
  await expect(page).toHaveURL('/s/river-house/sign-in');
  await expect(page.locator('.sidebar .brand')).toContainText('River House School');
  await expect(page.locator('html')).toHaveCSS('--campus-accent', '#77304b');
  await sibling.reload();
  await expect(sibling.locator('.school-lms')).toHaveCSS('background-color', 'rgb(24, 83, 60)');
  await sibling.setViewportSize({ width: 360, height: 780 });
  await expect(directory).toBeVisible();
  expect(
    await sibling.locator('.school-canvas').evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await directory.getByText('About us').click();
  await expect(sibling).toHaveURL('/s/palm-grove#/school/about');
  await sibling.locator('.school-footer-actions').getByText('School sign-in').click();
  await expect(sibling).toHaveURL('/s/palm-grove/sign-in');
  await expect(sibling.getByLabel('School username')).toBeVisible();
  await expect(sibling).toHaveTitle(/Palm Grove Academy/);
  await expect(sibling.locator('body')).not.toContainText(/River House|Ayisatu|Techiman/i);
});

test('ambiguous school addresses never load a workspace or the primary site', async ({ page }) => {
  const calls: string[] = [];
  await page.route('https://*.supabase.co/**', (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  for (const query of [
    'school=',
    'school=' + crypto.randomUUID() + '&school=' + crypto.randomUUID(),
  ]) {
    await page.goto('/?' + query + '#/school');
    await expect(page.getByRole('alert')).toContainText('Invalid school address');
  }
  const id = crypto.randomUUID();
  for (const path of [
    '/s/',
    '/s/demo?school=' + id,
    '/s/demo/sign-in?school=' + id,
    '/s/demo/no-id',
    '/s/demo/' + id + '/wrong',
    '/s/demo/' + id + '?school=' + crypto.randomUUID(),
  ]) {
    await page.goto(path);
    await expect(page.getByRole('alert')).toContainText('Invalid school address');
  }
  expect(calls).toEqual([]);
});

test('a missing or mismatched school address stays outside all workspaces', async ({ page }) => {
  const calls: string[] = [];
  await page.route('https://*.supabase.co/**', (route) => {
    calls.push(new URL(route.request().url()).pathname);
    return route.fulfill({
      json: calls.length === 1 ? null : { slug: 'wrong-school', id: crypto.randomUUID() },
    });
  });
  for (const path of ['/s/missing-school', '/s/missing-school/sign-in']) {
    await page.goto(path);
    await expect(page.getByRole('alert')).toContainText('school is unavailable');
    await expect(page.locator('body')).not.toContainText('Ayisatu');
  }
  expect(calls).toEqual(['/rest/v1/rpc/school_address', '/rest/v1/rpc/school_address']);
});

for (const width of [320, 768, 1440]) {
  test(`public school page fits ${width}px with usable navigation`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openEditor(page);
    await page.goto('/#/school');
    await expect(page.locator('.school-site')).toBeVisible();
    const clipped = await page.locator('.school-site').evaluate((root) =>
      [...root.querySelectorAll<HTMLElement>('a, button, input, h1, h2')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            getComputedStyle(el).visibility !== 'hidden' &&
            (r.left < -1 || r.right > innerWidth + 1)
          );
        })
        .map((el) => el.textContent?.trim()),
    );
    expect(clipped).toEqual([]);
  });
}

test('photo backgrounds preview and survive draft reload and publication', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const fixture = await openEditor(page);
  await page.getByRole('button', { name: 'Edit page hero', exact: true }).click();
  await page.getByText('Page title typography', { exact: true }).click();
  await page.getByLabel('Page title colour', { exact: true }).fill('#183f35');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'teal';
    ctx.fillRect(0, 0, 96, 64);
    return canvas.toDataURL().split(',')[1];
  });
  await page.getByLabel('Page hero image or video', { exact: true }).setInputFiles({
    name: 'school.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  await expect(page.locator('.school-photo-hero .school-backdrop')).toBeVisible();
  await page.getByLabel('Keep this part of the photo visible').selectOption('right');
  await page.getByRole('combobox', { name: 'Text position', exact: true }).selectOption('center');
  await page.getByLabel('Image darkening:').fill('80');
  await page.reload();
  await page.getByRole('button', { name: 'Edit page hero', exact: true }).click();
  await expect(page.getByLabel('Image darkening:')).toHaveValue('80');
  await expect(page.locator('.school-photo-hero')).toHaveAttribute('data-text-position', 'center');
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await page.getByRole('button', { name: 'Text and image', exact: true }).click();
  await page.getByLabel('Reuse a website image').selectOption({ index: 1 });
  await page.getByLabel('Image layout').selectOption('background');
  await page.getByRole('combobox', { name: 'Text position', exact: true }).selectOption('right');
  await expect(page.locator('[data-photo-background="true"]')).toHaveCSS('text-align', 'right');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(fixture.saves).toBeGreaterThan(0);
  const visitor = await browser.newPage({
    baseURL: new URL(page.url()).origin,
    viewport: { width: 375, height: 812 },
  });
  try {
    await visitor.route('https://*.supabase.co/**', fixture.backend);
    await visitor.goto('/#/school');
    const hero = visitor.locator('.school-photo-hero');
    await expect(hero.locator('.school-backdrop')).toBeVisible();
    await expect(hero).toHaveAttribute('data-text-position', 'center');
    await expect(hero).toHaveCSS('--image-overlay', '80%');
    await expect(hero.locator('h1')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(visitor.locator('[data-photo-background="true"] .school-backdrop')).toBeVisible();
    const bounds = await hero.boundingBox();
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375);
    expect(bounds!.width).toBe(375);
  } finally {
    await visitor.close();
  }
  await page.getByRole('button', { name: 'Edit page hero', exact: true }).click();
  await page.getByLabel('Image layout').selectOption('inline');
  await expect(page.locator('.school-photo-hero')).toHaveCount(0);
  await page
    .getByRole('group', { name: 'Page background and image' })
    .getByRole('button', { name: 'Remove image' })
    .click();
  await expect(page.getByLabel('Reuse a website image')).toHaveValue('');
});

test('a school website draft can be composed, restored, previewed on mobile and published', async ({
  page,
  browser,
}) => {
  const fixture = await openEditor(page);
  const heading = 'Meet our reading club';
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await page.getByRole('button', { name: 'Blank section', exact: true }).click();
  await page.getByLabel('Element type').selectOption('heading');
  await page.getByRole('button', { name: 'Add element', exact: true }).click();
  const elementText = page.getByRole('textbox', { name: 'Text', exact: true });
  await elementText.fill(heading);
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('heading', { name: heading, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mobile preview', exact: true }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Toggle navigation' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to editor', exact: true }).click();
  expect(fixture.saves()).toBe(0);

  const visitor = await browser.newPage({ baseURL: new URL(page.url()).origin });
  try {
    await visitor.route('https://*.supabase.co/**', fixture.backend);
    await visitor.goto('/#/school');
    await expect(visitor.getByRole('heading', { name: 'Published school homepage' })).toBeVisible();
    await expect(visitor.getByRole('heading', { name: heading, exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByText('Website published.', { exact: true })).toBeVisible();
    await visitor.reload();
    await expect(visitor.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    expect(fixture.saves()).toBe(1);
  } finally {
    await visitor.close();
  }
});

test('a publish outage keeps the edited title recoverable and the visitor site unchanged', async ({
  page,
  browser,
}) => {
  const fixture = await openEditor(page, true);
  const title = 'Draft admissions announcement';
  await page.getByRole('button', { name: 'Page header', exact: true }).click();
  await page.getByRole('textbox', { name: 'Page title', exact: true }).fill(title);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(fixture.saves).toBeGreaterThan(0);
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeEnabled();
  await expect(page.getByText('Website published.', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  const visitor = await browser.newPage({ baseURL: new URL(page.url()).origin });
  try {
    await visitor.route('https://*.supabase.co/**', fixture.backend);
    await visitor.goto('/#/school');
    await expect(visitor.getByRole('heading', { name: 'Published school homepage' })).toBeVisible();
    await expect(visitor.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
  } finally {
    await visitor.close();
  }
});

test('an administrator can select and drag a canvas element between sections on a new page', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await page.screenshot({ path: testInfo.outputPath('website-studio.png') });
  await page.getByRole('button', { name: 'Add page', exact: true }).click();
  await page.getByLabel('New page name').fill('Reading club');
  await page.getByRole('button', { name: 'Create page' }).click();
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await page.getByRole('button', { name: 'Blank section', exact: true }).click();
  await page.getByRole('button', { name: 'Add element', exact: true }).click();
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Club events');
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await page.getByRole('button', { name: 'Blank section', exact: true }).click();
  const sections = page.locator('.school-block-blank');
  const element = page.locator('[data-canvas-element]').filter({ hasText: 'Club events' });
  await element.getByRole('heading').click();
  await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toBeFocused();
  await element.dragTo(
    sections.nth(1).getByRole('button', { name: 'Add elements to this section' }),
  );
  await expect(sections.nth(1).getByRole('heading', { name: 'Club events' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(sections.nth(0).getByRole('heading', { name: 'Club events' })).toBeVisible();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(sections.nth(1).getByRole('heading', { name: 'Club events' })).toBeVisible();
});

test('new pages publish with resized media, video playback and a rotating carousel', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1360, height: 900 });
  const fixture = await openEditor(page);
  // Academics already belongs to a built-in page. The duplicate title needs its own URL.
  await page.getByRole('button', { name: 'Add page', exact: true }).click();
  await page.getByLabel('New page name').fill('Academics');
  await page.getByLabel('New page name').press('Enter');
  await expect(page.getByLabel('Page', { exact: true })).toHaveValue('academics-2');
  await expect(page.getByText('Draft page', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Page', { exact: true })).toHaveValue('academics-2');
  await page.getByRole('button', { name: 'Add section', exact: true }).click();
  await page.getByRole('button', { name: 'Media carousel', exact: true }).click();
  const media = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'teal';
    ctx.fillRect(0, 0, 96, 64);
    const png = canvas.toDataURL().split(',')[1];
    const stream = canvas.captureStream(0);
    const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    const result = new Promise<Blob>((resolve) => {
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.onstop = () => resolve(new Blob(parts, { type: 'video/webm' }));
    });
    recorder.start();
    for (let n = 0; n < 10; n++) {
      await new Promise((resolve) => setTimeout(resolve, 85));
      ctx.fillStyle = n % 2 ? 'navy' : 'teal';
      ctx.fillRect(0, 0, 96, 64);
      track.requestFrame();
    }
    recorder.stop();
    const clip = await result;
    stream.getTracks().forEach((track) => track.stop());
    return { png, video: Array.from(new Uint8Array(await clip.arrayBuffer())) };
  });
  expect(media.video.length).toBeGreaterThan(250);
  await page.getByLabel('Import photos or videos').setInputFiles([
    { name: 'campus.png', mimeType: 'image/png', buffer: Buffer.from(media.png, 'base64') },
    { name: 'assembly.webm', mimeType: 'video/webm', buffer: Buffer.from(media.video) },
  ]);
  await expect(page.getByText('2 added.', { exact: true })).toBeVisible();
  await page.getByLabel('Seconds per slide').selectOption('2');
  const frame = page.locator('.carousel-window .website-media-box');
  await frame.scrollIntoViewIfNeeded();
  await frame.hover();
  const before = (await frame.boundingBox())!;
  const grip = (await frame
    .getByRole('button', { name: 'Resize media right', exact: true })
    .boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x - 115, grip.y + grip.height / 2, { steps: 6 });
  await page.mouse.up();
  expect((await frame.boundingBox())!.width).toBeLessThan(before.width - 50);
  await frame
    .getByRole('button', { name: 'Resize media right', exact: true })
    .press('Shift+ArrowRight');
  const resizedWidth = await frame.evaluate((el) => el.style.width);
  await frame.hover();
  await frame.getByRole('button', { name: 'Page width', exact: true }).click();
  expect(
    Math.abs(
      (await frame.boundingBox())!.width -
        (await page.locator('.school-canvas').boundingBox())!.width,
    ),
  ).toBeLessThan(2);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await frame.hover();
  await frame.getByRole('button', { name: 'Fit entire image' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Website published.', { exact: true })).toBeVisible();
  const live = page.getByRole('link', { name: 'Live site' });
  await expect(live).toHaveAttribute('href', /#\/school\/academics-2$/);
  const visitor = await browser.newPage({ baseURL: new URL(page.url()).origin });
  try {
    await visitor.emulateMedia({ reducedMotion: 'no-preference' });
    await visitor.route('https://*.supabase.co/**', fixture.backend);
    await visitor.goto('/#/school');
    await visitor
      .getByRole('navigation', { name: 'School navigation' })
      .getByRole('link', { name: 'Academics', exact: true })
      .click();
    await expect(visitor.getByRole('heading', { name: 'Academics', exact: true })).toBeVisible();
    await visitor.reload();
    const carousel = visitor.getByRole('region', { name: 'School highlights' });
    await carousel.getByRole('button', { name: 'Pause slideshow' }).click();
    if (await carousel.locator('video').count())
      await carousel.getByRole('button', { name: 'Previous slide' }).click();
    await expect(carousel.locator('img')).toHaveCSS('object-fit', 'contain');
    expect(
      await carousel
        .locator('.website-media-box')
        .evaluate((el) => (el as HTMLElement).style.width),
    ).toBe(resizedWidth);
    await carousel.getByRole('button', { name: 'Play slideshow' }).click();
    await expect(carousel.locator('video')).toBeVisible({ timeout: 5000 });
    await carousel.getByRole('button', { name: 'Pause slideshow' }).click();
    await expect
      .poll(() => carousel.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth))
      .toBe(96);
    await carousel.locator('video').evaluate(async (v: HTMLVideoElement) => {
      v.muted = true;
      await v.play();
    });
    await expect
      .poll(() => carousel.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime))
      .toBeGreaterThan(0);
    await visitor.setViewportSize({ width: 390, height: 844 });
    expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await expect(visitor.getByRole('button', { name: 'Resize media right' })).toHaveCount(0);
  } finally {
    await visitor.close();
  }
});
