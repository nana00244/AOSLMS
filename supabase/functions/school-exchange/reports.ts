import type { State } from '../../../src/data.ts';
import { metrics } from '../../../src/educationReporting/metrics.ts';
import type { Sheet } from '../../../src/educationReporting/types.ts';
import { periodIssue } from '../../../src/educationReporting/inputs.ts';
import { network, school, type Period } from '../../../src/exchange/model.ts';
import { HttpError } from '../_shared/security.ts';
export type Installation = { site: string; project: string };
export function ledger(state: State, p: Period) {
  const days = new Map<string, { date: string; receipts: number; approvedExpenses: number }>();
  function add(date: string, amount: number, key: 'receipts' | 'approvedExpenses') {
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      throw new HttpError(400, 'Correct invalid transaction dates before exporting.');
    if (date < p.from || date > p.asOf) return;
    const value = Math.round(amount * 100);
    if (!Number.isSafeInteger(value) || value < 0 || Math.abs(value - amount * 100) > 0.00001)
      throw new HttpError(400, 'Correct invalid transaction amounts before exporting.');
    const row = days.get(date) ?? { date, receipts: 0, approvedExpenses: 0 };
    row[key] += value;
    if (!Number.isSafeInteger(row[key])) throw new HttpError(400, 'Invalid daily total.');
    days.set(date, row);
  }
  for (const payment of state.payments)
    if (payment.term === p.term && (!payment.year || payment.year === p.year))
      add(payment.date, payment.amount, 'receipts');
  for (const expense of state.expenses)
    if (expense.status === 'Approved') add(expense.date, expense.amount, 'approvedExpenses');
  return {
    currency: 'GHS',
    unit: 'pesewa',
    basis:
      'Term fee receipts and date-range approved expenses. Approval does not establish payment.',
    days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}
export function schoolReport(
  state: State,
  scope: 'network' | 'accounting' | 'education',
  period: Period,
  installation: Installation,
) {
  const invalid = periodIssue(period);
  if (invalid || state.settings.year !== period.year)
    throw new HttpError(400, invalid || 'Choose the current school year.');
  const base = school.parse({ ...installation, version: 1, school: state.settings.name, period });
  if (scope === 'accounting') return { ...base, scope, ...ledger(state, period) };
  const stats = metrics(state, period);
  if (stats.issues.some((i) => i.severity === 'error'))
    throw new HttpError(
      400,
      'Resolve blocking checks in Ghana reporting before sharing school metrics.',
    );
  const c = stats.coverage!;
  const summary = network.parse({
    ...base,
    scope: 'network',
    learners: stats.total >= 10 ? stats.total : null,
    attendance: c.marked >= 10 ? { attended: c.attended, recorded: c.recorded } : null,
    performance: c.assessed >= 10 ? { points: c.points, results: c.complete } : null,
  });
  if (scope === 'network') return summary;
  return {
    ...summary,
    scope,
    coverage: {
      learnersWithMarks: c.marked >= 10 ? c.marked : null,
      learnersAssessed: c.assessed >= 10 ? c.assessed : null,
    },
    basis:
      'Current gradebook including complete unverified results. Attendance counts present and late among recorded weekday marks.',
  };
}
export function census(
  snapshot: {
    context: { school: string; year: string; term: number; asOf: string };
    sheets: Sheet[];
  },
  installation: Installation,
) {
  const { school: name, year, term, asOf } = snapshot.context;
  const base = school.parse({
    ...installation,
    version: 1,
    school: name,
    period: { year, term, from: asOf, asOf },
  });
  const sheets = snapshot.sheets
    .filter((s) =>
      [
        'School profile',
        'Census summary',
        'Enrolment',
        'Age by class',
        'Textbooks',
        'Infrastructure',
      ].includes(s.name),
    )
    .map(({ name, headers, rows }) => ({ name, headers, rows }));
  if (!sheets.some((s) => s.name === 'Census summary'))
    throw new HttpError(400, 'Select a reviewed census archive.');
  return { ...base, scope: 'emis' as const, sheets };
}
export async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, '0')).join('');
}
export const tokenPattern = /^aos1_([a-z]{20})_[0-9a-f]{64}$/;
export function newKey(project: string) {
  const random = crypto.getRandomValues(new Uint8Array(32));
  return (
    'aos1_' + project + '_' + Array.from(random, (v) => v.toString(16).padStart(2, '0')).join('')
  );
}
