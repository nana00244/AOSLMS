import { test, expect, type Page } from '@playwright/test';
import { emptyState } from '../src/emptyState';
import read from 'read-excel-file/node';
import { applyChanges, projectWorkspace } from '../src/backendAccess';
import { workspaceSchema } from '../src/validation';
import { isSchoolAttendanceKey, schoolDaysInMonth } from '../src/schoolDays';

async function mockRegister(page: Page, threeMonths = false, teacher = false) {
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
  if (teacher) {
    state.users[0] = {
      ...state.users[0],
      role: 'Teacher',
      classes: ['BS 1', 'BS 2'],
      classAllowedSubjects: { 'BS 1': ['Mathematics'] },
    };
    state.classes.push('BS 2');
    state.students.push(
      { ...state.students[0], id: 'S2', name: 'Other Class', classId: 'BS 2' },
      { ...state.students[0], id: 'S3', name: 'Classmate' },
    );
    state.attendance['2026-10-16|1|S3'] = 'Absent';
    state.attendance['2026-10-16|1|S2'] = 'Present';
    state.attendance['2026-10-20|1|S2'] = 'Present';
    state.attendance['2026-10-16|2|S1'] = 'Late';
    state.grades['S1|1|English Language'] = { sba: 27, exam: 32, remark: '' };
  }
  const visible = () => projectWorkspace(state, state.users[0]);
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
    if (body.action === 'load') return route.fulfill({ json: { state: visible(), revision } });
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
    return route.fulfill({ json: { state: visible(), revision: ++revision } });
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
test('subject teacher undoes a saved date for the entire selected class only', async ({ page }) => {
  const fixture = await mockRegister(page, false, true);
  await page.goto('/#/attendance');
  await page.getByLabel('Attendance month', { exact: true }).fill('2026-10');
  await page.getByLabel('Attendance date', { exact: true }).selectOption('2026-10-16');
  await expect(page.getByText(/2 saved sessions/)).toBeVisible();
  await page.getByPlaceholder('Search student name or ID...').fill('Synthetic');
  const undo = page.getByRole('button', { name: 'Undo register' });
  page.once('dialog', (d) => d.dismiss());
  await undo.click();
  await expect(undo).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await undo.click();
  await expect.poll(() => fixture.saves).toBe(1);
  await expect(undo).toBeDisabled();
  expect(fixture.state.attendance).toEqual({
    '2026-10-19|1|S1': 'Late',
    '2026-10-16|1|S2': 'Present',
    '2026-10-20|1|S2': 'Present',
    '2026-10-16|2|S1': 'Late',
  });
  await page.goto('/#/reports?student=S1');
  await expect(page.locator('.assessment-bar').first()).toContainText(
    /ATTENDANCE:\s*1\s*OUT OF\s*1\s*SESSIONS/,
  );
});

test('subject teacher can see and save another subject on the full report', async ({ page }) => {
  const fixture = await mockRegister(page, false, true);
  await page.goto('/#/reports?student=S1');
  await page.getByRole('button', { name: 'Edit report card' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('English Language Exam', { exact: true })).toHaveValue('32');
  await dialog.getByLabel('English Language Exam', { exact: true }).fill('43');
  await dialog.getByLabel('Class Teacher’s Remarks').fill('A good term.');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => fixture.saves).toBe(1);
  expect(fixture.state.grades['S1|1|English Language']).toEqual({ sba: 27, exam: 43, remark: '' });
  expect(fixture.state.remarks['S1|1']).toBe('A good term.');
  await page.reload();
  await expect(
    page.locator('.assessment-table tbody tr').filter({ hasText: 'English Language' }).first(),
  ).toContainText('43');
});

test('directory exports all filtered rows to an Excel file with text IDs and phone numbers', async ({
  page,
}) => {
  const fixture = await mockRegister(page);
  for (let i = 0; i < 10; i++)
    fixture.state.students.push({
      ...fixture.state.students[0],
      name: 'Match ' + i,
      id: '000' + i,
      phone: '0123456789',
    });
  await page.goto('/#/students');
  await page.getByPlaceholder('Search name or admission number...').fill('Match');
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Excel (10)' }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  const [sheet] = await read(await file.path());
  expect(sheet.data.slice(5)).toHaveLength(10);
  expect(sheet.data.at(-1)).toEqual(expect.arrayContaining(['0009', 'Match 9', '0123456789']));
});
test('Undo stays visible on mobile and monthly audit and lists saved dates across months', async ({
  page,
}) => {
  const fixture = await mockRegister(page, false, true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/attendance');
  const undo = page.getByRole('button', { name: 'Undo register' });
  await page.getByLabel('Attendance month', { exact: true }).fill('2026-11');
  await expect(undo).toBeVisible();
  await expect(undo).toBeDisabled();
  await page.getByRole('tab', { name: 'Monthly audit' }).click();
  await page.getByLabel('Saved register dates').selectOption('2026-10-19');
  await expect(undo).toBeEnabled();
  await undo.scrollIntoViewIfNeeded();
  await expect(undo).toBeInViewport({ ratio: 1 });
  page.once('dialog', (d) => d.accept());
  await undo.click();
  await expect.poll(() => fixture.saves).toBe(1);
  await page.reload();
  await expect(page.getByLabel('Saved register dates').locator('option')).toHaveCount(2);
  expect(fixture.state.attendance['2026-10-19|1|S1']).toBeUndefined();
});

test('directory transfer survives reload, splits monthly registers and protects the new class during undo', async ({
  page,
}) => {
  const fixture = await mockRegister(page);
  fixture.state.classes.push('BS 2');
  fixture.state.students.push({
    ...fixture.state.students[0],
    id: 'S2',
    name: 'Other Pupil',
    classId: 'BS 2',
  });
  fixture.state.attendance['2026-10-16|1|S2'] = 'Absent';
  await page.goto('/#/students');
  await page.getByRole('button', { name: 'Edit Synthetic Pupil' }).click();
  await page.getByLabel('Class / stream').selectOption('BS 2');
  await page.getByLabel('Transfer date').fill('2026-10-19');
  await page.getByRole('button', { name: 'Save student' }).click();
  await expect.poll(() => fixture.saves).toBe(1);
  await page.reload();
  await page.goto('/#/attendance');
  await page.getByLabel('Saved register dates').selectOption('2026-10-16');
  await expect(page.getByRole('group', { name: 'Attendance for Synthetic Pupil' })).toBeVisible();
  await page.getByRole('tab', { name: 'Monthly audit' }).click();
  await expect(page.locator('.monthly-register tbody')).toContainText('1 / 0 / 0 / 0');
  await page.getByLabel('Attendance class', { exact: true }).selectOption('BS 2');
  await expect(
    page.locator('.monthly-register tbody tr').filter({ hasText: 'Synthetic Pupil' }),
  ).toContainText('0 / 1 / 0 / 0');
  await page.getByRole('tab', { name: 'Daily register' }).click();
  await expect(page.getByRole('group', { name: 'Attendance for Synthetic Pupil' })).toHaveCount(0);
  await page.getByLabel('Attendance class', { exact: true }).selectOption('BS 1');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Undo register' }).click();
  await expect.poll(() => fixture.saves).toBe(2);
  expect(fixture.state.attendance).toEqual({
    '2026-10-16|1|S2': 'Absent',
    '2026-10-19|1|S1': 'Late',
  });
  await page.goto('/#/reports?student=S1');
  await expect(page.locator('.assessment-bar').first()).toContainText(
    /ATTENDANCE:\s*1\s*OUT OF\s*1\s*SESSIONS/,
  );
});
