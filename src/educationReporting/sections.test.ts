import { it, expect } from 'vitest';
import read from 'read-excel-file/node';
import { seed, gradeKey } from '../data';
import { emptyInputs, serialize, resume, periodIssue, quantity, type Inputs } from './inputs';
import { metrics } from './metrics';
import { report, sections, type Pack } from './sections';
import { workbook } from './export';

function setup() {
  const state = seed();
  const pupil = state.students[0];
  state.attendance = { ['2026-09-09|2|' + pupil.id]: 'Present' };
  state.grades[gradeKey(pupil.id, 2, 'Mathematics')] = { sba: 35, exam: 42, remark: '' };
  const d: Inputs = {
    ...emptyInputs(state),
    asOf: '2026-09-10',
    from: '2026-09-07',
    term: 2,
    region: 'Upper West',
    district: 'Wa',
    code: '000123',
    level: 'Primary',
    ownership: 'Public',
    circuit: 'A',
    locality: 'Wa',
    staff: {
      trainedM: '20',
      trainedF: '3',
      otherM: '1',
      otherF: '0',
      supportM: '0',
      supportF: '3',
    },
    books: [
      {
        classId: pupil.classId,
        subject: 'Science',
        title: 'Course Book',
        usable: '1',
        damaged: '3',
      },
    ],
    assets: [{ item: 'Classrooms', usable: '4', damaged: '1' }],
    actions: [
      {
        measure: 'Attendance rate (%)',
        target: '99.5',
        action: 'Review registers',
        owner: 'Headteacher',
        due: '2026-11-10',
        cost: '12.50',
        status: 'Planned',
      },
    ],
  };
  const analyse = () => sections(state, d, metrics(state, d));
  const pack = (name: Pack, sync = '') => report(name, analyse(), d, sync, 12);
  return { state, d, analyse, pack, pupil };
}
it('reconciles manual staffing, title gaps and improvement baselines in the full workbook', async () => {
  const { state, d, analyse, pack, pupil } = setup();
  const summary = analyse();
  expect(summary.teachers).toBe(24);
  expect(summary.groups.Staff[0].rows.at(-1)).toEqual(['All staff', 6, 21, 27]);
  expect(summary.issues.some((i) => i.area === 'Staff' && i.severity === 'warning')).toBe(true);
  const n = metrics(state, d).byClass[pupil.classId];
  expect(summary.groups.Textbooks[0].rows[0].slice(3)).toEqual([1, 3, 4, n, Math.max(n - 1, 0)]);
  expect(summary.groups.Improvement[0].rows[0]).toEqual([
    'Attendance rate (%)',
    100,
    99.5,
    'Review registers',
    'Headteacher',
    '2026-11-10',
    12.5,
    'Planned',
  ]);
  const all = pack('All reports');
  expect(all.errors).toBe(0);
  expect(all.sheets).toHaveLength(16);
  const bytes = workbook(all.sheets, {
    school: state.settings.name,
    year: state.settings.year,
    term: d.term,
    asOf: d.asOf,
    status: 'Draft',
    generated: '2026-09-11',
    attendanceFrom: all.attendanceFrom,
  });
  const loaded = await read(bytes);
  expect(loaded.map((s) => s.sheet)).toEqual(all.sheets.map((s) => s.name));
  for (const sheet of loaded) expect(sheet.data[1][0]).toContain('Attendance from 2026-09-07');
  for (const value of [pupil.name, pupil.guardian, pupil.phone, state.users[0].email])
    expect(JSON.stringify(loaded)).not.toContain(value);
});
it('keeps unknown staff and missing inventory distinct from confirmed zero', () => {
  const { d, analyse, pack } = setup();
  d.staff.trainedM = '';
  d.books = [];
  expect(analyse().teachers).toBeNull();
  expect(analyse().books).toBeNull();
  expect(pack('Census & EMIS').errors).toBe(2);
  expect(pack('Attendance').errors).toBe(0);
  expect(pack('School improvement').errors).toBe(0);
  d.staff.trainedM = '0';
  d.noBooks = true;
  expect(analyse().books).toBe(0);
  expect(pack('Census & EMIS').errors).toBe(0);
  expect(pack('Enrolment', 'Reconnect').errors).toBe(1);
  for (const invalid of ['', '1.2', '-1', '0x12', '3e2', '12345678', ' '])
    expect(quantity(invalid)).toBeNull();
});
it('blocks duplicate stock, invalid totals and plans based on them', () => {
  const { d, pack, analyse } = setup();
  d.books.push({ ...d.books[0], title: ' course    BOOK ' });
  d.assets.push({ ...d.assets[0] });
  d.actions[0].measure = 'Usable classrooms (rooms)';
  d.actions[0].target = '8';
  expect(pack('Inventories').errors).toBe(2);
  expect(analyse().books).toBeNull();
  expect(analyse().classrooms).toBeNull();
  expect(pack('School improvement').errors).toBeGreaterThan(0);
  d.assets.pop();
  expect(pack('School improvement').errors).toBe(0);
  d.actions[0].cost = '-2';
  expect(pack('School improvement').errors).toBe(1);
});
it('rejects empty performance and attendance reviews without blocking independent reports', () => {
  const { d, state, pack } = setup();
  state.attendance = {};
  state.grades = {};
  state.assignments = [];
  expect(pack('Attendance').errors).toBeGreaterThan(0);
  expect(pack('Academic performance').errors).toBeGreaterThan(0);
  expect(pack('School improvement').errors).toBeGreaterThan(0);
  expect(pack('Census & EMIS').errors).toBe(0);
  d.actions[0].measure = 'Active enrolment (learners)';
  d.actions[0].target = '50';
  expect(pack('School improvement').errors).toBe(0);
  state.settings.year = '';
  expect(pack('Enrolment').errors).toBe(1);
});
it('rejects impossible periods, mismatched schools, extra data and forged approvals on restore', () => {
  const { state, d, pupil } = setup();
  const text = serialize(state.settings, d);
  expect(text).not.toContain(pupil.name);
  expect(resume(state.settings, text)).toEqual(d);
  for (const identity of [
    { ...state.settings, year: '1999' },
    { ...state.settings, name: 'Other' },
  ])
    expect(() => resume(identity, text)).toThrow(/school/);
  for (const extra of [
    { approved: true },
    { students: [pupil] },
    { term: 0 },
    { region: 'Invalid' },
  ])
    expect(() =>
      resume(state.settings, JSON.stringify({ ...JSON.parse(text), inputs: { ...d, ...extra } })),
    ).toThrow(/draft/);
  for (const from of ['2026-09-11', '2026-02-30', '2022-01-01', ''])
    expect(periodIssue({ ...d, from })).not.toBe('');
  expect(periodIssue({ ...d, asOf: '9999-12-31' })).not.toBe('');
});
