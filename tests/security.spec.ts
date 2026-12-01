import { test, expect } from '@playwright/test';
test('production browser policy blocks injected scripts and private routes require login', async ({
  page,
}) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') violations.push(message.text());
  });
  const response = await page.goto('/');
  await expect(page.getByLabel('Username or email')).toBeVisible();
  expect(response?.headers()['content-security-policy']).toContain("script-src 'self'");
  expect(response?.headers()['x-frame-options']).toBe('DENY');
  expect(violations.filter((message) => message.includes('Content Security Policy'))).toEqual([]);
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.__injectedScriptExecuted = true';
    document.body.append(script);
  });
  expect(await page.evaluate(() => '__injectedScriptExecuted' in window)).toBe(false);
  await page.goto('/#/students');
  await expect(page.getByLabel('Username or email')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New admission' })).toHaveCount(0);
  await page.goto('/#/school');
  await expect(page.locator('.school-site')).toBeVisible();
  expect(
    violations.filter(
      (message) =>
        message.includes('Content Security Policy') && !message.includes('inline script'),
    ),
  ).toEqual([]);
});
