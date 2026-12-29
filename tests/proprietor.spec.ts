import { applyEdit, registerPatch } from '../src/groups/patch';
import { test, expect } from '@playwright/test';
import { mockWorkspace } from './helpers/workspace';
import type { Workspace } from '../src/groups/model';
test('Settings requires exact confirmation and targets only the selected term or school', async ({
  page,
}) => {
  const workspace = await mockWorkspace(page);
  const year = workspace.state().settings.year;
  const campuses = ['Sample A', 'Sample B'].map((name, i) => ({
    id: crypto.randomUUID(),
    kind: 'hosted',
    name,
    slug: 'sample-' + i,
    learners: 2,
    revision: 7,
    setup: { district: 'Tema' },
  }));
  const actions: unknown[] = [];
  await page.route('**/functions/v1/proprietor', async (route) => {
    const cmd = route.request().postDataJSON();
    if (cmd.action === 'home') return route.fulfill({ json: { role: 'Owner', campuses } });
    actions.push(cmd);
    return route.fulfill({ json: { deleted: true } });
  });
  await page.route('**/functions/v1/workspace', async (route) => {
    const cmd = route.request().postDataJSON();
    if (cmd.action !== 'reset-term') return route.fallback();
    actions.push(cmd);
    workspace.replace({
      ...workspace.state(),
      settings: { ...workspace.state().settings, academicCycleId: crypto.randomUUID() },
    });
    return route.fulfill({ json: { revision: 2 } });
  });
  await page.goto('/#/settings');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const modal = page.getByRole('dialog');
  await page.getByLabel('Term to reset in').selectOption('3');
  await button('Reset term').click();
  await modal.getByRole('textbox').fill('RESET TERM 2');
  await expect(button('Reset Term 3')).toBeDisabled();
  await button('Cancel').click();
  expect(actions).toHaveLength(0);
  await button('Reset term').click();
  await modal.getByRole('textbox').fill('RESET TERM 3');
  await button('Reset Term 3').click();
  await expect(modal).toHaveCount(0);
  expect(actions).toEqual([
    { action: 'reset-term', year, term: 3, revision: 1, confirm: 'RESET TERM 3' },
  ]);
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Delete school').click();
  await modal.getByLabel('School to remove').selectOption(campuses[1].id);
  const submit = modal.getByRole('button', { name: 'Delete school' });
  await modal.getByRole('textbox').fill('Sample A');
  await expect(submit).toBeDisabled();
  await modal.getByRole('textbox').fill('Sample B');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await submit.click();
  await expect(modal).toHaveCount(0);
  expect(actions[1]).toEqual({
    action: 'delete-school',
    campus: campuses[1].id,
    revision: 7,
    kind: 'hosted',
    confirm: 'Sample B',
  });
});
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
        slug: 'demo-basic',
        adminReady: false,
        setup: b.setup,
        project: 'a'.repeat(20),
        revision: 1,
        kind: 'hosted',
        active: true,
        changed_at: '',
        learners: 0,
        records: { pupils: [], marks: {}, register: {} },
      };
    if (b.action === 'school-admin' && school) {
      expect(b.campus).toBe(school.id);
      expect(b.username).toBe('head.teacher');
      school.adminReady = true;
      return route.fulfill({ json: { success: true } });
    }
    if (b.action === 'open') return route.fulfill({ json: school });
    if (b.action === 'patch' && school) {
      const patch = registerPatch.parse(b);

      for (const e of patch.edits) applyEdit(school.records, e);
      school.learners = school.records.pupils.length;
      return route.fulfill({
        json: {
          operation: b.operation,
          base: school.revision,
          revision: ++school.revision,
          conflicts: [],
        },
      });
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
  const preview = await page.locator('.gp-url').allTextContents();
  expect(new URL(preview[0]).pathname).toBe('/s/demo-basic');
  expect(preview[1]).toBe(preview[0] + '/sign-in');
  await fill('District or municipality', 'Tema');
  await fill('Town or address', 'Community One');
  await click('Continue');
  await fill('Classes', 'JHS 1, JHS 2');
  await click('Continue');
  await fill('Contact person', 'Test Person');
  await fill('Phone number', '0240000000');
  await fill('Contact email', 'school@example.com');
  await click('Continue');
  await click('Classes');
  await expect(page.getByLabel('Classes', { exact: true })).toHaveValue('JHS 1, JHS 2');
  await click('Continue');
  await click('Continue');
  await expect(page.locator('.gp-url')).toHaveText(preview);
  await page.getByRole('checkbox').check({ timeout: 5000 });
  await click('Create school');
  await expect(page.getByRole('link', { name: /Open LMS/ })).toHaveAttribute('href', preview[1]);
  await expect(page.getByRole('link', { name: 'School website' })).toHaveAttribute(
    'href',
    preview[0],
  );
  expect(preview[0]).not.toContain(school!.id);
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value;
        },
      },
    }),
  );
  await click('Copy sign-in link');
  await expect(page.locator('body')).toHaveAttribute('data-copied', preview[1]);
  await click('Copy school website');
  await expect(page.locator('body')).toHaveAttribute('data-copied', preview[0]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await click('Activate first administrator');
  await fill('Administrator name', 'Demo Head');
  await fill('School username', 'head.teacher');
  await fill('New password', 'synthetic-test-pass');
  await fill('Repeat password', 'synthetic-test-pass');
  await click('Create school administrator');
  await expect(page.getByText(/Administrator activated/)).toBeVisible();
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
test('Proprietor can find schools with identical names and share the right address', async ({
  page,
}) => {
  await mockWorkspace(page);
  const campuses = ['Tema', 'Ada', 'Keta'].map((district, i) => ({
    id: crypto.randomUUID(),
    name: 'Élan & Co.',
    slug: i ? 'elan-co-' + (i + 1) : 'elan-co',
    kind: 'hosted',
    active: i !== 2,
    adminReady: i === 0,
    learners: 0,
    setup: {
      district,
      region: 'Greater Accra',
      address: district,
      year: '2026/2027',
      term: 1,
      classes: ['Basic 1'],
    },
  }));
  await page.route('**/functions/v1/proprietor', (route) =>
    route.fulfill({
      json: {
        id: 'g',
        role: 'Owner',
        name: 'Demo Group',
        campuses,
        access: [],
        events: [],
        reports: [],
      },
    }),
  );
  await page.goto('/#/proprietor');
  const links = page.getByRole('link', { name: 'School website' });
  await expect(links).toHaveCount(2);
  const filter = page.getByLabel('Find a school');
  for (const school of campuses.slice(0, 2)) {
    await filter.fill(school.setup.district.toLowerCase());
    await expect(links).toHaveCount(1);
    const path = '/s/' + school.slug;
    expect(new URL((await links.getAttribute('href'))!).pathname).toBe(path);
    expect(await page.getByRole('link', { name: /Open LMS/ }).getAttribute('href')).toContain(
      path + '/sign-in',
    );
  }
  await filter.fill('Keta');
  await expect(page.getByText('Paused')).toBeVisible();
  await expect(links).toHaveCount(0);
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

test('Proprietor offline copy survives reload, syncs once and refuses stale year data', async ({
  page,
}) => {
  const id = crypto.randomUUID();
  const account = crypto.randomUUID();
  const school: Workspace = {
    id,
    kind: 'hosted',
    name: 'Demo school',
    active: true,
    adminReady: true,
    project: 'a'.repeat(20),
    revision: 2,
    learners: 0,
    changed_at: '',
    setup: {
      name: 'Demo school',
      year: '2025/2026',
      classes: ['JHS 1'],
      district: 'Tema',
      region: 'Greater Accra',
      term: 1,
      contact: 'Demo',
      address: 'Tema',
      phone: '0240000000',
      email: 'demo@example.org',
    },
    records: { pupils: [], register: {}, marks: {} },
  };
  let saves = 0;
  await page.addInitScript((owner) => {
    Object.defineProperty(navigator, 'onLine', {
      get: () => !localStorage.getItem('simulate-offline'),
    });
    localStorage.setItem(
      'sb-itqfnzqksuacbeemrqok-auth-token',
      JSON.stringify({
        access_token: 'header.' + btoa(JSON.stringify({ aal: 'aal2' })) + '.test',
        refresh_token: 'refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: 'bearer',
        user: { id: owner, app_metadata: { aos_portal: 'groups-v1' }, role: 'authenticated' },
      }),
    );
  }, account);
  await page.route('https://*.supabase.co/**', async (route) => {
    if (!route.request().url().includes('/proprietor')) return route.fulfill({ json: {} });
    const b = route.request().postDataJSON();
    if (b.action === 'home')
      return route.fulfill({
        json: {
          id: 'g',
          role: 'Owner',
          name: 'Demo Group',
          campuses: [school],
          reports: [],
          events: [],
          access: [],
        },
      });
    if (b.action === 'open') return route.fulfill({ json: school });
    if (b.action === 'patch' && school) {
      const patch = registerPatch.parse(b);
      saves++;
      for (const e of patch.edits) applyEdit(school.records, e);
      school.learners = school.records.pupils.length;
      return route.fulfill({
        json: {
          operation: b.operation,
          base: school.revision,
          revision: ++school.revision,
          conflicts: [],
        },
      });
    }
    throw Error('Unexpected operation');
  });
  const offline = async (value: boolean) =>
    page.evaluate((flag) => {
      if (flag) localStorage.setItem('simulate-offline', 'yes');
      else localStorage.removeItem('simulate-offline');
      window.dispatchEvent(new Event(flag ? 'offline' : 'online'));
    }, value);
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).click({ timeout: 8000 });
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/#/proprietor');
  await click('Enable offline access');
  await expect(page.getByText(/Offline access ready/)).toBeVisible();
  await offline(true);
  await page.reload();
  await click('Open school');
  await page.getByLabel('Learner name').fill('Test Offline');
  await page.getByLabel('Admission number').fill('ABC');
  await click('Add learner');
  await click('Save records');
  await expect(page.getByText(/Sync pending/)).toBeVisible();
  await page.reload();
  await click('Open school');
  await expect(page.getByLabel('Name for ABC')).toHaveValue('Test Offline');
  expect(saves).toBe(0);
  await offline(false);
  await expect(page.getByText(/All pending school records synced/)).toBeVisible();
  expect(saves).toBe(1);
  await offline(true);
  await click('Open school');
  await click('Scores');
  await page.getByLabel('Score for Test Offline').fill('55');
  await click('Save records');
  await expect(page.getByText(/Sync pending/)).toBeVisible();
  school.setup.year = '2026/2027';
  school.revision++;
  await offline(false);
  await expect(page.getByText(/changed on another device/)).toBeVisible();
  expect(saves).toBe(1);
  await click('Discard local changes');
  await expect(page.getByText(/Server register restored/)).toBeVisible();
  expect(school.records.marks).toEqual({});
});
test('Proprietor public campus address keeps the website and authentication school scoped', async ({
  page,
}) => {
  const id = crypto.randomUUID();
  let submitted = false;
  await page.route('https://*.supabase.co/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/rpc/school_address')) {
      const body = route.request().postDataJSON();
      if (body.school_id) expect(body.school_id).toBe(id);
      else expect(body.address_name).toBe('adom-demo');
      return route.fulfill({ json: { id, slug: 'adom-demo' } });
    }
    if (url.pathname.endsWith('/school-website')) {
      expect(route.request().postDataJSON().school).toBe(id);
      expect(url.searchParams.get('school')).toBe(id);
      return route.fulfill({
        json: {
          site: {
            brandName: 'Adom Demo',
            brandSubtitle: 'School',
            navigation: [{ label: 'Home', path: '/school' }],
            pages: {
              home: {
                eyebrow: 'New school',
                title: 'Hello from Adom',
                intro: 'Tema',
                image: '',
                blocks: [],
              },
            },
          },
        },
      });
    }
    if (url.pathname.endsWith('/token')) {
      expect(route.request().postDataJSON().email).toBe('head@' + id + '.schools.aoslms.invalid');
      submitted = true;
      return route.fulfill({ status: 400, json: { message: 'Synthetic invalid login' } });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('/?school=' + id + '#/school');
  await expect(page.getByText('Hello from Adom').first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Ayisatu Owen');
  await page.goto('/s/old-name/' + id);
  await expect(page.getByText('Hello from Adom').first()).toBeVisible();
  const url = '/s/adom-demo';
  await page.goto(url);
  await expect(page.getByText('Hello from Adom').first()).toBeVisible();
  await page.locator('.school-lms').click();
  await expect(page).toHaveURL(url + '/sign-in');
  await page.getByRole('link', { name: 'School website' }).click();
  await expect(page).toHaveURL(url);
  await page.goto(url + '/sign-in');
  await page.getByLabel('School username').fill('head');
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect.poll(() => submitted).toBe(true);
});
