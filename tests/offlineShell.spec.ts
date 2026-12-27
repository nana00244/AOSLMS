import { test, expect } from '@playwright/test';

test('production shell reopens offline with local content and never caches APIs', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await expect(page.locator('.login-page')).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
          once: true,
        });
      });
  });
  const assets = await page.evaluate(async () => {
    const name = (await caches.keys()).find((name) => name.startsWith('aos-app-shell-'))!;
    return (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname);
  });
  expect(assets).toContain('/index.html');
  expect(assets).toContain('/school.html');
  expect(assets).toContain('/school-mark.svg');
  expect(assets).toContain('/manifest.webmanifest');
  expect(assets).toContain('/crest.svg');
  expect(assets).toContain('/assets/wrong-answer-gameshow.mp3');
  expect(assets.some((path) => path.endsWith('.woff2'))).toBe(true);
  const lesson = assets.find(
    (path) => path.startsWith('/assets/aistudio/') && path.endsWith('.json'),
  )!;
  expect(lesson).toBeTruthy();
  await context.route('**/api/offline-probe', (route) =>
    route.fulfill({ json: { private: true } }),
  );
  expect(await page.evaluate(async () => (await fetch('/api/offline-probe')).json())).toEqual({
    private: true,
  });
  expect(await page.evaluate(async () => Boolean(await caches.match('/api/offline-probe')))).toBe(
    false,
  );

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.login-page')).toBeVisible();
  const content = await page.evaluate(async (lesson) => {
    const responses = await Promise.all([
      fetch(lesson),
      fetch('/crest.svg'),
      fetch('/assets/wrong-answer-gameshow.mp3'),
    ]);
    return Promise.all(
      responses.map(async (response) => ({
        ok: response.ok,
        bytes: (await response.arrayBuffer()).byteLength,
      })),
    );
  }, lesson);
  expect(content.every((item) => item.ok && item.bytes > 0)).toBe(true);
  const second = await context.newPage();
  await second.goto('/?offline-reopen=1#/school');
  await expect(second.locator('#root')).not.toBeEmpty();
  expect(
    await second.evaluate(async () => {
      const response = await fetch('/index.html');
      return response.ok;
    }),
  ).toBe(true);
  const hosted = await second.goto('/?school=' + crypto.randomUUID() + '#/school');
  expect(await hosted!.text()).not.toMatch(/Ayisatu|Techiman|manifest.webmanifest|crest\.svg/i);
  await expect(second.getByRole('status')).toContainText('school website is unavailable');
  const url = '/s/demo-school/' + crypto.randomUUID();
  for (const path of [url, url + '/sign-in']) {
    const response = await second.goto(path);
    expect(await response!.text()).toContain('<title>School portal</title>');
    await expect(second.locator('#root')).not.toBeEmpty();
  }
  await second.close();
});

test('offline readiness detects missing cached assets', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  const inspect = () =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return new Promise<boolean>((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = (event) => {
          channel.port1.close();
          resolve(event.data.ready);
        };
        registration.active!.postMessage({ type: 'AOS_OFFLINE_STATUS' }, [channel.port2]);
      });
    });
  expect(await inspect()).toBe(true);
  await page.evaluate(async () => {
    const name = (await caches.keys()).find((name) => name.startsWith('aos-app-shell-'))!;
    await (await caches.open(name)).delete('/crest.svg');
  });
  expect(await inspect()).toBe(false);
});
