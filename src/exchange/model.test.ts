import { expect, it } from 'vitest';
import { emptyState } from '../emptyState';
import { network, periodKey, consolidate, networkCsv } from './model';
import { census, schoolReport, ledger } from '../../supabase/functions/school-exchange/reports';
const p = { year: '2025/2026', term: 1, from: '2025-09-01', asOf: '2025-09-10' };
const site = 'https://example.edu.gh';
const project = 'a'.repeat(20);
const make = (letter: string, count: number, attended: number) => {
  const r = network.parse({
    scope: 'network',
    version: 1,
    school: '=' + letter,
    site,
    project: letter.repeat(20),
    learners: count,
    period: p,
    attendance: { attended, recorded: count },
    performance: { points: attended * 100, results: count },
  });
  return { id: crypto.randomUUID(), issuedAt: '2025-09-10T09:00:00Z', report: r };
};
it('consolidates the latest matched period once and suppresses benchmarks without three schools', () => {
  const entries = [make('a', 50, 15), make('b', 20, 10), make('c', 30, 30)];
  const members = entries.map((e) => ({
    project: e.report.project,
    site,
    school_name: 'school',
    active: true,
  }));
  const previous = { ...make('a', 500, 500), issuedAt: '2025-09-10T07:00:00Z' };
  const mismatched = make('a', 30, 30);
  mismatched.report.period.from = '2025-09-02';
  const result = consolidate([previous, mismatched, ...entries, previous], members, periodKey(p));
  expect(result).toMatchObject({ attendance: 55, learners: 100, mean: 55, schools: 3 });
  expect(networkCsv(result)).toContain("'=a");
  members[1].active = false;
  expect(consolidate(entries, members, periodKey(p))).toMatchObject({
    mean: null,
    learners: 80,
    attendance: null,
    schools: 2,
  });
  expect(network.safeParse({ ...entries[0].report, studentIds: ['abc'] }).success).toBe(false);
  expect(network.safeParse({ ...entries[0].report, learners: 4 }).success).toBe(false);
});
it('counts distinct pupils with evidence rather than repeated marks and keeps names local', () => {
  const state = emptyState();
  state.settings.year = p.year;
  state.settings.name = 'Test';
  state.classes = ['Basic 4'];
  for (let i = 0; i < 10; i++) {
    const id = 'id-' + i;
    state.students.push({
      id,
      classId: 'Basic 4',
      name: 'Private learner',
      status: 'Active',
      guardian: 'Private',
      phone: '123',
      dob: '2016-01-01',
      gender: 'Male',
      enrolled: p.from,
    });
    state.attendance[p.from + '|1|' + id] = 'Present';
    state.attendance['2025-09-02|1|' + id] = 'Late';
  }
  const first = schoolReport(state, 'education', p, { site, project });
  expect(first).toMatchObject({
    learners: 10,
    attendance: { attended: 20, recorded: 20 },
    performance: null,
  });
  expect(JSON.stringify(first)).not.toContain('Private');
  state.students.pop();
  expect(schoolReport(state, 'network', p, { site, project })).toMatchObject({
    learners: null,
    attendance: null,
    performance: null,
  });
});
it('only includes allowed census sheets and excludes drafts and staff details from the output', () => {
  const sheets = [
    'Census summary',
    'School profile',
    'Staff register',
    'Teacher accounts',
    'Improvement plan',
  ].map((name) => ({ name, headers: [], rows: [], note: 'private' }));
  const output = census(
    { sheets, context: { school: 'School', year: p.year, asOf: p.asOf, term: 1 } },
    { project, site },
  );
  expect(output.sheets.map((s) => s.name)).toEqual(['Census summary', 'School profile']);
  expect(JSON.stringify(output)).not.toContain('private');
});
it('reconciles payments by term and year and only includes approved expenses in integer pesewas', () => {
  const state = emptyState();
  const payment = {
    id: 'p',
    studentId: 'private',
    method: 'cash',
    date: p.from,
    term: p.term,
    amount: 7.65,
    notes: 'private',
  };
  state.payments = [
    payment,
    { ...payment, id: 'p2', year: 'other' },
    { ...payment, id: 'p3', term: 2 },
  ];
  const expense = {
    id: 'e',
    title: 'Supplies',
    category: 'Books',
    vendor: 'private',
    amount: 3.03,
    status: 'Approved',
    date: p.from,
    paymentMethod: 'cash',
  };
  state.expenses = [expense, { ...expense, id: 'e2', status: 'Pending' }];
  expect(ledger(state, p).days).toEqual([{ date: p.from, receipts: 765, approvedExpenses: 303 }]);
  state.payments[0].amount = 6.432;
  expect(() => ledger(state, p)).toThrow();
});
