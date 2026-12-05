import { test, expect, type Page } from '@playwright/test';
import { seed } from '../src/data';
import { mockWorkspace } from './helpers/workspace';

async function mfaFixture(page: Page, existing = false, signedOut = false) {
  const state = seed();
  const admin = state.users.find((u) => u.role === 'Administrator')!;
  if (signedOut) await page.routeWebSocket('**', (socket) => socket.close());
  else await mockWorkspace(page, state);
  let allowed = false;
  let released = 0;
  let factors = existing
    ? [{ id: 'primary', factor_type: 'totp', status: 'verified', friendly_name: 'School phone' }]
    : [];
  const user = () => ({
    id: admin.id,
    email: admin.email,
    aud: 'authenticated',
    role: 'authenticated',
    factors,
  });
  await page.route('https://*.supabase.co/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (signedOut && path.endsWith('/token'))
      return route.fulfill({
        json: {
          access_token: 'test-token',
          refresh_token: 'test-refresh',
          expires_in: 3600,
          token_type: 'bearer',
          user: user(),
        },
      });
    if (path.endsWith('/workspace')) {
      if (!allowed)
        return route.fulfill({
          status: 403,
          json: { error: 'Verify your authenticator to continue.', code: 'MFA_REQUIRED' },
        });
      released++;
      if (signedOut) return route.fulfill({ json: { state, revision: 1 } });
      return route.fallback();
    }
    if (path.endsWith('/user')) return route.fulfill({ json: user() });
    if (path.endsWith('/factors') && method === 'POST') {
      factors.push({
        id: 'new-factor',
        factor_type: 'totp',
        status: 'unverified',
        friendly_name: 'Backup phone',
      });
      return route.fulfill({
        json: {
          id: 'new-factor',
          type: 'totp',
          totp: {
            qr_code:
              '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100"/></svg>',
            secret: 'SYNTHETICSETUPKEY',
            uri: 'otpauth://totp/test',
          },
        },
      });
    }
    if (path.endsWith('/challenge'))
      return route.fulfill({ json: { id: 'challenge', expires_at: 9999999999 } });
    if (path.endsWith('/verify')) {
      if (route.request().postDataJSON().code !== '123456')
        return route.fulfill({
          status: 422,
          json: { msg: 'Invalid authenticator code', code: 'mfa_verification_failed' },
        });
      allowed = true;
      factors = factors.map((f) => ({ ...f, status: 'verified' }));
      return route.fulfill({
        json: {
          access_token: 'verified-test-token',
          refresh_token: 'test-refresh',
          expires_in: 3600,
          token_type: 'bearer',
          user: user(),
        },
      });
    }
    if (path.includes('/factors/') && method === 'DELETE') {
      const id = path.split('/').at(-1);
      factors = factors.filter((f) => f.id !== id);
      return route.fulfill({ json: { id } });
    }
    return signedOut ? route.fulfill({ json: {} }) : route.fallback();
  });
  return { released: () => released, factors: () => factors };
}

for (const viewport of [
  { width: 320, height: 568 },
  { width: 320, height: 240 },
  { width: 844, height: 390 },
  { width: 1440, height: 900 },
]) {
  test(`password sign-in exposes the authenticator at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const backend = await mfaFixture(page, true, true);
    await page.goto('/#/');
    await page.getByLabel('Username or email', { exact: true }).fill('admin@example.test');
    await page.getByLabel('Password', { exact: true }).fill('synthetic-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const code = page.getByLabel('Six-digit authenticator code');
    await expect(code).toBeVisible();
    await expect(code).toBeInViewport();
    await expect(code).toBeFocused();
    await page.screenshot({
      path: `test-results/authenticator-${viewport.width}x${viewport.height}.png`,
    });
    expect(backend.released()).toBe(0);
    await code.fill('123456');
    await page.getByRole('button', { name: 'Verify authenticator', exact: true }).click();
    await expect(page.locator('.app-shell')).toBeVisible();
    expect(backend.released()).toBeGreaterThan(0);
  });
}

test('admin must enroll and verify before records load; invalid codes do not unlock access', async ({
  page,
}) => {
  const backend = await mfaFixture(page);
  await page.goto('/#/students');
  await expect(page.getByRole('heading', { name: 'Verify your sign-in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New admission' })).toHaveCount(0);
  expect(backend.released()).toBe(0);
  await page.getByRole('button', { name: 'Set up authenticator', exact: true }).click();
  await expect(page.getByAltText('Authenticator setup QR code')).toBeVisible();
  await page.getByLabel('Six-digit authenticator code').fill('000000');
  await page.getByRole('button', { name: 'Verify authenticator', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid authenticator code');
  expect(backend.released()).toBe(0);
  await page.getByLabel('Six-digit authenticator code').fill('123456');
  await page.getByRole('button', { name: 'Verify authenticator', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New admission' })).toBeVisible();
  expect(backend.released()).toBeGreaterThan(0);
  await expect(page.getByAltText('Authenticator setup QR code')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    'SYNTHETICSETUPKEY',
  );
});

test('enrolled admin can verify and manage a backup without removing the last device', async ({
  page,
}) => {
  await mfaFixture(page, true);
  await page.goto('/#/settings');
  await expect(page.getByLabel('Authenticator', { exact: true })).toHaveValue('primary');
  await expect(page.getByRole('button', { name: 'Set up authenticator', exact: true })).toHaveCount(
    0,
  );
  await page.getByLabel('Six-digit authenticator code').fill('123456');
  await page.getByRole('button', { name: 'Verify authenticator', exact: true }).click();
  await page.getByRole('button', { name: 'Manage authenticators' }).click();
  await expect(page.getByRole('button', { name: 'Remove selected authenticator' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add backup authenticator' }).click();
  await page.getByLabel('Six-digit authenticator code').fill('123456');
  await page.getByRole('button', { name: 'Verify authenticator', exact: true }).click();
  await expect(page.getByLabel('Authenticator', { exact: true }).locator('option')).toHaveCount(2);
  await page.getByLabel('Authenticator', { exact: true }).selectOption('primary');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Remove selected authenticator' }).click();
  await expect(page.getByLabel('Authenticator', { exact: true }).locator('option')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Remove selected authenticator' })).toHaveCount(0);
});

test('interrupted enrollment can restart without leaving duplicate unverified factors', async ({
  page,
}) => {
  const backend = await mfaFixture(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Set up authenticator', exact: true }).click();
  await expect(page.getByAltText('Authenticator setup QR code')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Set up authenticator', exact: true }).click();
  await expect(page.getByAltText('Authenticator setup QR code')).toBeVisible();
  expect(backend.factors()).toHaveLength(1);
  await page.getByRole('button', { name: 'Cancel setup' }).click();
  await expect(
    page.getByRole('button', { name: 'Set up authenticator', exact: true }),
  ).toBeVisible();
  expect(backend.factors()).toHaveLength(0);
});
