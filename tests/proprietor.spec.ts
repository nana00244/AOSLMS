import { test, expect } from '@playwright/test';
import { mockWorkspace } from './helpers/workspace';
import type { Workspace } from '../src/groups/model';
test('Proprietor registers a hosted school, saves a class and reviews invitations on mobile', async ({
  page,
}) => {
  await mockWorkspace(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let created = false,
    school: Workspace | undefined;
  const actions: string[] = [];
  await page.route('**/functions/v1/proprietor', async (route) => {
    const b = route.request().postDataJSON();
    actions.push(b.action);
    if (b.action === 'home')
      return route.fulfill({
        json: created
          ? {
              role: 'Owner',
              canSponsor: true,
              id: 'g',
              name: 'Demo Group',
              campuses: school ? [school] : [],
              access: [],
              reports: [],
              events: [],
            }
          : { setup: true },
      });
    if (b.action === 'create') created = true;
    if (b.action === 'register')
      school = {
        id: b.campus,
        name: b.setup.name,
        setup: b.setup,
        project: 'a'.repeat(20),
        revision: 1,
        kind: 'hosted',
        active: true,
        changed_at: '',
        learners: 0,
        records: { pupils: [], marks: {}, register: {} },
      };
    if (b.action === 'open') return route.fulfill({ json: school });
    if (b.action === 'save' && school) {
      school.records = b.records;
      school.learners = b.records.pupils.length;
      school.revision++;
      return route.fulfill({ json: { revision: school.revision } });
    }
    if (b.action === 'invite') {
      expect(b.campus).toBe(school?.id);
      return route.fulfill({
        json: { code: 'grp_' + 'f'.repeat(64), expires: new Date().toISOString() },
      });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('/#/school-network');
  await page.getByRole('link', { name: 'Register or manage schools' }).click();
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).click({ timeout: 7000 });
  const fill = (name: string, value: string) =>
    page.getByLabel(name, { exact: true }).fill(value, { timeout: 7000 });
  await fill('Group name', 'Demo Group');
  await click('Create group');
  await click('Register school');
  await fill('School name', 'Demo Basic');
  await fill('District or municipality', 'Tema');
  await fill('Town or address', 'Community One');
  await click('Continue');
  await fill('Classes', 'JHS 1, JHS 2');
  await click('Continue');
  await fill('Contact person', 'Test Person');
  await fill('Phone number', '0240000000');
  await fill('Contact email', 'school@example.com');
  await click('Continue');
  await page.getByRole('checkbox').check({ timeout: 5000 });
  await click('Create school');
  await click('Open school');
  await fill('Learner name', 'Test Learner');
  await fill('Admission number', 'A001');
  await click('Add learner');
  await click('Attendance');
  await page.getByLabel('Attendance for Test Learner').selectOption('Present');
  await click('Scores');
  await fill('Score for Test Learner', '0');
  await click('Save records');
  await expect(page.getByText('School records saved.')).toBeVisible();
  expect(Object.values(school!.records.marks)).toEqual([0]);
  expect(Object.values(school!.records.register)).toEqual(['Present']);
  await click('Access');
  await page.getByLabel('Access level').selectOption(school!.id);
  await fill('Recipient name', 'Lead One');
  await click('Create invitation');
  await expect(page.getByText('One-time invitation')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await click('Schools');
  await expect(page.getByText('One-time invitation')).toHaveCount(0);
  expect(actions).toContain('register');
});
test('Proprietor campus lead cannot see group controls or use the school workspace', async ({
  page,
}) => {
  await mockWorkspace(page);
  let touched = false;
  await page.route('**/functions/v1/workspace', async (route) => {
    touched = true;
    return route.abort();
  });
  await page.route('**/functions/v1/proprietor', async (route) =>
    route.fulfill({
      json: {
        id: 'g',
        role: 'Campus lead',
        name: 'Demo Group',
        campuses: [],
        reports: [],
        access: [],
        events: [],
      },
    }),
  );
  await page.goto('/#/proprietor');
  await expect(page.getByText('No active assignment')).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Access|Register school|Connect report/ }),
  ).toHaveCount(0);
  expect(touched).toBe(false);
});
test('Proprietor activates by invitation and passes MFA before any school is shown', async ({
  page,
}) => {
  let active = false,
    verified = false;
  const user = {
    id: crypto.randomUUID(),
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { aos_portal: 'groups-v1' },
    factors: [{ id: 'totp-id', friendly_name: 'Phone', factor_type: 'totp', status: 'verified' }],
  };
  await page.routeWebSocket('**', (socket) => socket.close());
  await page.route('https://*.supabase.co/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/proprietor')) {
      const body = route.request().postDataJSON();
      if (body.action === 'activate') {
        active = true;
        return route.fulfill({ json: { success: true } });
      }
      if (!verified)
        return route.fulfill({
          status: 403,
          json: { code: 'MFA_REQUIRED', error: 'Verify sign-in' },
        });
      return route.fulfill({
        json: {
          role: 'Proprietor',
          id: 'group',
          name: 'Approved school group',
          campuses: [],
          events: [],
          access: [],
          reports: [],
        },
      });
    }
    if (path.endsWith('/user')) return route.fulfill({ json: user });
    if (path.endsWith('/challenge'))
      return route.fulfill({ json: { id: 'challenge', expires_at: 9999999999 } });
    if (path.endsWith('/verify')) verified = true;
    if (path.endsWith('/verify') || path.endsWith('/token')) {
      expect(active).toBe(true);
      if (!verified)
        expect(route.request().postDataJSON().email).toEqual('test.user@groups.aoslms.invalid');
      return route.fulfill({
        json: {
          access_token: verified ? 'verified' : 'test-token',
          refresh_token: 'test-refresh',
          expires_in: 3600,
          token_type: 'bearer',
          user,
        },
      });
    }
    expect(path).not.toContain('/workspace');
    return route.fulfill({ json: {} });
  });
  await page.goto('/#/proprietor');
  await page.getByText('I have an invitation').click();
  const fill = (label: string, value: string) =>
    page.getByLabel(label, { exact: true }).fill(value, { timeout: 6000 });
  await fill('Invitation code', 'grp_' + '0'.repeat(64));
  await fill('Username', 'Test.user');
  await fill('Password', 'synthetic-password');
  await fill('Confirm password', 'synthetic-password');
  await page.getByRole('button', { name: 'Activate account' }).click();
  await fill('Six-digit authenticator code', '123456');
  await expect(page.getByText('Approved school group')).toHaveCount(0);
  await page.getByRole('button', { name: 'Verify authenticator', exact: true }).click();
  await expect(page.getByText('Approved school group')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Access', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('I have an invitation')).toBeVisible();
});
