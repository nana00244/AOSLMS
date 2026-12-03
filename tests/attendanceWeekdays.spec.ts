import { test, expect, type Page } from '@playwright/test';
import { emptyState } from '../src/emptyState';
import { applyChanges } from '../src/backendAccess';
import { workspaceSchema } from '../src/validation';
import { isSchoolAttendanceKey, schoolDaysInMonth } from '../src/schoolDays';

async function mockRegister(page: Page, threeMonths = false) {
  const owner = '00000000-0000-4000-8000-000000000001';
  let state = emptyState();
  state.settings.year = '2026/2027';
  state.classes = ['BS 1'];
  state.users = [
    {
      id: owner,
      name: 'Test Admin',
      email: 'test@example.test',
      role: 'Administrator',
      active: true,
      classes: [],
    },
  ];
  state.students = [
    {
      id: 'S1',
      name: 'Synthetic Pupil',
      classId: 'BS 1',
      gender: '',
      dob: '',
      guardian: '',
      phone: '',
      status: 'Active',
      enrolled: '',
    },
  ];
  state.attendance = {
    '2026-10-16|1|S1': 'Present',
    '2026-10-17|1|S1': 'Present',
    '2026-10-18|1|S1': 'Absent',
    '2026-10-19|1|S1': 'Late',
  };
  if (threeMonths) {
    state.attendance = Object.fromEntries(
      ['2026-09', '2026-10', '2026-11']
        .flatMap(schoolDaysInMonth)
        .map((date, i) => [
          `${date}|1|S1`,
          i === 0 ? 'Absent' : i === 1 ? 'Excused' : i === 2 ? 'Late' : 'Present',
        ]),
    );
    state.conduct['S1|1'] = { attendanceAttended: '20', attendanceTotal: '22' };
    state.conduct['S1|2'] = { attendanceAttended: '20', attendanceTotal: '22' };
  }
  let saves = 0;
  let revision = 1;
  await page.routeWebSocket('**', (socket) => socket.close());
  await page.addInitScript(
    ({ owner }) =>
      localStorage.setItem(
        'sb-itqfnzqksuacbeemrqok-auth-token',
        JSON.stringify({
          access_token: 'test-token',
          refresh_token: 'test-refresh',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          token_type: 'bearer',
          user: {
            id: owner,
            email: 'test@example.test',
            aud: 'authenticated',
            role: 'authenticated',
          },
        }),
      ),
    { owner },
  );
  await page.route('https://*.supabase.co/**', async (route) => {
    if (!route.request().url().includes('/functions/v1/workspace'))
      return route.fulfill({ json: {} });
    const body = route.request().postDataJSON();
    if (body.action === 'load') return route.fulfill({ json: { state, revision } });
    expect(['save-pending', 'save-batch']).toContain(body.action);
    // Emulate the production cleanup; the first response deliberately contained legacy data.
    state.attendance = Object.fromEntries(
      Object.entries(state.attendance).filter(([key]) => isSchoolAttendanceKey(key)),
    );
    for (const save of body.saves || [body])
      state = workspaceSchema.parse(
        applyChanges(state, state.users[0], save.changes),
      ) as typeof state;
    saves++;
    return route.fulfill({ json: { state, revision: ++revision } });
  });
  return {
    get state() {
      return state;
    },
    get saves() {
      return saves;
    },
    async remoteAttendance(date: string, status: 'Present' | 'Absent' | 'Late' | null) {
      if (status) state.attendance[`${date}|1|S1`] = status;
      else delete state.attendance[`${date}|1|S1`];
      await page.evaluate(async (revision) => {
        const modulePath = '/src/supabase.ts';
        const { supabase } = await import(modulePath);
        const channel = supabase
          .getChannels()
          .find((entry: any) => entry.topic.includes('workspace-revision-'));
        const binding = channel?.bindings.postgres_changes.find(
          (entry: any) => entry.filter.table === 'workspace_revisions',
        );
        if (!binding) throw Error('Missing realtime subscription');
        binding.callback({ new: { id: true, revision } });
      }, ++revision);
    },
  };
}

test('attendance hides legacy weekends, offers only weekdays and saves valid school days', async ({
  page,
}) => {
  const fixture = await mockRegister(page);
  await page.goto('/#/attendance');
  await page.getByLabel('Attendance month', { exact: true }).fill('2026-10');
  expect(
    await page
      .getByLabel('Attendance date', { exact: true })
      .locator('option')
      .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value)),
  ).toEqual(schoolDaysInMonth('2026-10'));
  await page.getByRole('tab', { name: 'Monthly audit', exact: true }).click();
  await expect(page.locator('.monthly-register thead th')).toHaveText([
    'Student',
    ...schoolDaysInMonth('2026-10').map((day) => String(Number(day.slice(-2)))),
    'P / L / A / E',
    'Standing',
  ]);
  await expect(page.locator('.monthly-register tbody')).toContainText('1 / 1 / 0 / 0');
  await page.goto('/#/reports?student=S1');
  await expect(page.locator('.assessment-bar').first()).toContainText(
    /ATTENDANCE:\s*2\s*OUT OF\s*2\s*SESSIONS/,
  );
  await page.goto('/#/attendance');
  await page.getByLabel('Attendance month', { exact: true }).fill('2026-10');
  await page.getByLabel('Attendance date', { exact: true }).selectOption('2026-10-20');
  await page.getByRole('button', { name: 'Mark all present', exact: true }).click();
  await page.getByRole('button', { name: /Save register/ }).click();
  await expect.poll(() => fixture.saves).toBe(1);
  expect(fixture.state.attendance['2026-10-20|1|S1']).toBe('Present');
  expect(Object.keys(fixture.state.attendance).every(isSchoolAttendanceKey)).toBe(true);
  await page.getByLabel('Attendance month', { exact: true }).fill('2026-11');
  await expect(page.getByLabel('Attendance date', { exact: true })).toHaveValue('2026-11-02');
  expect(await page.getByLabel('Attendance date', { exact: true }).locator('option').count()).toBe(
    schoolDaysInMonth('2026-11').length,
  );
  await page.getByRole('tab', { name: 'Monthly audit', exact: true }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.monthly-register thead th')).toHaveCount(
    schoolDaysInMonth('2026-11').length + 3,
  );
});

test('report attendance stays live across three months, report edits, corrections and printing', async ({
  page,
}) => {
  const fixture = await mockRegister(page, true);
  await page.goto('/#/reports?student=S1');
  const report = page.locator('.assessment-bar').first();
  await expect(report).toContainText(/ATTENDANCE:\s*63\s*OUT OF\s*65\s*SESSIONS/);
  await page.getByRole('button', { name: 'Edit report card', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Sessions Attended', { exact: true })).toHaveValue('63');
  await expect(dialog.getByLabel('Sessions Attended', { exact: true })).toHaveAttribute(
    'readonly',
    '',
  );
  await expect(dialog.getByLabel('Total Sessions', { exact: true })).toHaveAttribute(
    'readonly',
    '',
  );
  // Exercise the real revision handler while both the report and its editor remain mounted.
  await fixture.remoteAttendance('2026-12-01', 'Present');
  await expect(dialog.getByLabel('Sessions Attended', { exact: true })).toHaveValue('64');
  await expect(dialog.getByLabel('Total Sessions', { exact: true })).toHaveValue('66');
  await dialog.getByLabel('Class Teacher’s Remarks').fill('Steady progress.');
  await dialog.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(report).toContainText(/ATTENDANCE:\s*64\s*OUT OF\s*66\s*SESSIONS/);
  // Saving unrelated report fields must never replace legacy fields with another frozen total.
  expect(fixture.state.conduct['S1|1'].attendanceAttended).toBe('20');
  await fixture.remoteAttendance('2026-09-01', 'Late');
  await expect(report).toContainText(/ATTENDANCE:\s*65\s*OUT OF\s*66\s*SESSIONS/);
  await fixture.remoteAttendance('2026-12-01', null);
  await expect(report).toContainText(/ATTENDANCE:\s*64\s*OUT OF\s*65\s*SESSIONS/);
  await page.getByLabel('Report term', { exact: true }).selectOption('2');
  await expect(report).toContainText(/ATTENDANCE:\s*—\s*OUT OF\s*—\s*SESSIONS/);
  await page.getByLabel('Report term', { exact: true }).selectOption('1');
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.getByRole('button', { name: /Print selected class/ }).click();
  await expect(page.locator('.report-print-stack .assessment-bar').first()).toContainText(
    /ATTENDANCE:\s*64\s*OUT OF\s*65\s*SESSIONS/,
  );
  await page.goto('/#/attendance');
  await page.getByLabel('Attendance month', { exact: true }).fill('2026-12');
  await page.getByLabel('Attendance date', { exact: true }).selectOption('2026-12-02');
  await page.getByRole('button', { name: 'Mark all present', exact: true }).click();
  await page.getByRole('button', { name: /Save register/ }).click();
  await expect.poll(() => fixture.saves).toBe(2);
  await page.goto('/#/reports?student=S1');
  await expect(report).toContainText(/ATTENDANCE:\s*65\s*OUT OF\s*66\s*SESSIONS/);
});
