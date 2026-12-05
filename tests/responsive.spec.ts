import { test, expect, type Page } from '@playwright/test';
import { mockWorkspace } from './helpers/workspace';
import { type Role } from '../src/data';

const routes: Record<Role, string[]> = {
  Administrator: [
    '',
    'students',
    'attendance',
    'coursework',
    'reports',
    'timetable',
    'resources',
    'certificates',
    'community',
    'finance',
    'payroll',
    'users',
    'audit',
    'settings',
    'admin/website',
  ],
  Teacher: ['', 'attendance', 'coursework', 'reports', 'timetable', 'resources', 'community'],
  Student: [
    'student/stream',
    'student/assignments',
    'student/fees',
    'student/report-cards',
    'student/certificates',
    'student/performance',
    'student/schedule',
  ],
  Accountant: [
    '',
    'accountant/students',
    'accountant/fees',
    'accountant/expenditures',
    'accountant/payroll',
    'accountant/payments/new',
    'accountant/batch-receipts',
  ],
};

async function clippedControls(page: Page) {
  return page.locator('.topbar, #main-content, .website-studio').evaluateAll((roots) => {
    const result: string[] = [];
    for (const root of roots)
      for (const el of root.querySelectorAll<HTMLElement>(
        'button, a, input, select, textarea, summary, h1, h2',
      )) {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height || getComputedStyle(el).visibility === 'hidden') continue;
        // Wide data tables are intentionally scrollable; the page itself must fit.
        let scrollable = false;
        for (
          let parent = el.parentElement;
          parent && parent !== root;
          parent = parent.parentElement
        ) {
          if (
            ['auto', 'scroll'].includes(getComputedStyle(parent).overflowX) &&
            parent.scrollWidth > parent.clientWidth + 1
          )
            scrollable = true;
        }
        if (!scrollable && (rect.left < -1 || rect.right > innerWidth + 1))
          result.push(
            `${el.tagName}.${el.className}: ${el.textContent?.trim().slice(0, 50) || el.getAttribute('aria-label')} [${Math.round(rect.left)},${Math.round(rect.right)}]`,
          );
      }
    return result;
  });
}

for (const width of [320, 390, 768, 1024, 1280, 1440, 1920]) {
  test(`responsive controls stay reachable at ${width}px`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 844 });
    const backend = await mockWorkspace(page);
    for (const role of ['Administrator', 'Teacher', 'Student', 'Accountant'] as Role[]) {
      await backend.login(role);
      for (const route of routes[role]) {
        await page.goto('/#/' + route);
        const root = page.locator(route === 'admin/website' ? '.website-studio' : '#main-content');
        await expect(root).toBeVisible();
        await expect(root.locator('h1').first()).toBeVisible();
        expect(new URL(page.url()).hash.split('?')[0]).toBe('#/' + route);
        const clipped = await clippedControls(page);
        expect(clipped, `${role} /${route} at ${width}px`).toEqual([]);
      }
    }
  });
}

test('short phone navigation and admission dialog remain reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 360 });
  const backend = await mockWorkspace(page);
  await backend.login();
  await page.getByRole('button', { name: 'Open menu', exact: true }).click();
  const settings = page.locator('.sidebar').getByRole('link', { name: 'Settings', exact: true });
  await settings.click();
  await expect(page.getByRole('heading', { name: 'System settings', exact: true })).toBeVisible();
  await page.goto('/#/students');
  await page.getByRole('button', { name: 'New admission', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const submit = dialog.locator('button[type="submit"]');
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeInViewport();
  const box = await dialog.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
});
