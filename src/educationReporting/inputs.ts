import { z } from 'zod';
import { today, type State } from '../data.ts';
import type { Scope } from './types.ts';

export const regions = [
  'Ahafo',
  'Ashanti',
  'Bono',
  'Bono East',
  'Central',
  'Eastern',
  'Greater Accra',
  'North East',
  'Northern',
  'Oti',
  'Savannah',
  'Upper East',
  'Upper West',
  'Volta',
  'Western',
  'Western North',
] as const;
export const facilities = [
  'Classrooms',
  'Desks',
  'Chairs',
  'Computers',
  'Library rooms',
  'Science laboratories',
  'Girls’ toilet seats',
  'Boys’ toilet seats',
  'Accessible toilet seats',
  'Handwashing stations',
  'Drinking water points',
  'Electricity connections',
  'Ramps',
] as const;
export const indicators = [
  'Attendance rate (%)',
  'Mean subject score (%)',
  'Usable textbooks (copies)',
  'Usable classrooms (rooms)',
  'Active enrolment (learners)',
] as const;
export const stages = ['Planned', 'In progress', 'Completed'] as const;
export const staffFields = {
  trainedF: 'Trained women',
  trainedM: 'Trained men',
  otherF: 'Other female teachers',
  otherM: 'Other male teachers',
  supportF: 'Female non-teaching staff',
  supportM: 'Male non-teaching staff',
};
const label = z.string().max(180);
const qty = z.string().max(12);
const date = z.string().max(10);
const staff = z
  .object({ trainedF: qty, trainedM: qty, otherF: qty, otherM: qty, supportF: qty, supportM: qty })
  .strict();
export const schema = z
  .object({
    code: z.string().max(40),
    district: label,
    circuit: label,
    locality: label,
    region: z.enum(['', ...regions]),
    ownership: z.enum(['', 'Public', 'Private', 'Other']),
    level: label,
    from: date,
    asOf: date,
    term: z.number().int().min(1).max(3),
    staff,
    books: z
      .array(
        z
          .object({ classId: label, title: label, subject: label, usable: qty, damaged: qty })
          .strict(),
      )
      .max(500),
    noBooks: z.boolean(),
    assets: z
      .array(z.object({ item: z.enum(facilities), usable: qty, damaged: qty }).strict())
      .max(facilities.length),
    actions: z
      .array(
        z
          .object({
            measure: z.enum(indicators),
            action: z.string().max(500),
            owner: label,
            target: qty,
            cost: qty,
            due: date,
            status: z.enum(stages),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();
export type Inputs = z.infer<typeof schema>;
export type Identity = Pick<State['settings'], 'name' | 'year'>;
export function emptyInputs(data: State): Inputs {
  const now = today();
  const dates = Object.keys(data.attendance)
    .filter((k) => k.split('|')[1] === String(data.settings.term))
    .map((k) => k.split('|')[0])
    .filter((d) => validDay(d) && d <= now && Date.parse(now) - Date.parse(d) <= 366 * 86400000)
    .sort();
  return {
    term: data.settings.term,
    from: dates[0] ?? now.slice(0, 8) + '01',
    asOf: now,
    region: '',
    district: '',
    circuit: '',
    locality: '',
    code: '',
    level: '',
    ownership: '',
    staff: { trainedF: '', trainedM: '', otherF: '', otherM: '', supportF: '', supportM: '' },
    books: [],
    noBooks: false,
    assets: [{ item: 'Classrooms', usable: '', damaged: '' }],
    actions: [],
  };
}
export function validDay(d: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    !d.startsWith('0000-') &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d
  );
}
export function periodIssue(scope: Scope) {
  if (!validDay(scope.asOf) || scope.asOf > today())
    return 'Enter a valid reference date up to today.';
  if (!validDay(scope.from) || scope.from > scope.asOf)
    return 'Enter an attendance start date on or before the reference date.';
  if (Date.parse(scope.asOf) - Date.parse(scope.from) > 366 * 86400000)
    return 'Limit the attendance period to one school year.';
  return '';
}
export function quantity(value: string) {
  return /^\d{1,7}$/.test(value) ? Number(value) : null;
}
const envelope = z
  .object({
    format: z.literal('aos-report-inputs-v1'),
    school: z.string(),
    year: z.string(),
    inputs: schema,
  })
  .strict();
// Exclude the workspace, aggregates and any review decision. Recompute on every reopen.
export function serialize(identity: Identity, inputs: Inputs) {
  return JSON.stringify(
    envelope.parse({
      format: 'aos-report-inputs-v1',
      school: identity.name,
      year: identity.year,
      inputs,
    }),
  );
}
export function resume(identity: Identity, text: string) {
  if (text.length > 1500000) throw Error('This file is too large for a reporting draft.');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw Error('Select a valid AOS reporting draft file.');
  }
  const parsed = envelope.safeParse(value);
  if (!parsed.success) throw Error('This file is not an AOS reporting draft.');
  if (parsed.data.year !== identity.year || parsed.data.school !== identity.name)
    throw Error('Choose a draft for this school and academic year.');
  return parsed.data.inputs;
}
