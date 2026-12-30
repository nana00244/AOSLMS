import { expect, it } from 'vitest';
import { skillById } from '../recovery/content';
import { emptyWeek, fillScheme, resizeSlots, termRows } from './term';
import type { Plan } from './types';
import { lessonSchema, ready, type TermScheme } from './validation';

it('plans a full term around saved work, mixed indicators, revision and non-teaching weeks', () => {
  const ctx = { classId: 'Basic 4', subject: 'Computing', term: 2, year: '2026/2027' };
  const options = ['4', '3', '1'].map((code) => skillById.get('nacca-computing-b4-1-1-1-' + code)!);
  const blank: TermScheme = {
    level: 'Basic 4',
    minutes: 40,
    start: '2027-01-11',
    periods: 5,
    weeks: Array.from({ length: 13 }, () => emptyWeek(5)),
  };
  blank.weeks[2].slots = [options[1].id, options[0].id, ''];
  blank.weeks[5].kind = 'Break';
  blank.weeks[11].kind = 'Revision';
  blank.weeks[12].kind = 'Assessment';
  const filled = fillScheme(blank, options, 0, []);
  expect(filled.weeks[2].slots).toEqual([options[1].id, options[0].id, options[1].id]);
  expect(filled.weeks[5].slots).toEqual(Array(5).fill(''));
  const rows = termRows(ctx, filled, []);
  expect(rows).toHaveLength(13);
  expect(rows[5].lesson).toBeUndefined();
  expect(rows[6].date).toBe('2027-02-22');
  expect(rows[12].lesson).toBeUndefined();
  expect(rows[11].lesson?.notes).toMatchObject({
    days: expect.arrayContaining([
      expect.objectContaining({ additions: [expect.objectContaining({ title: 'Revision' })] }),
    ]),
  });
  for (const row of rows.filter((r) => !!r.lesson))
    expect(ready(lessonSchema.parse(row.lesson))).toBe(true);
  const plan = {
    ...rows[0].lesson!,
    id: 'existing',
    status: 'approved',
    date: '2027-01-12',
  } as Plan;
  const second = fillScheme(blank, options, 0, [plan]);
  expect(second.weeks[0].slots).toEqual(Array(5).fill(''));
  expect(termRows(ctx, second, [plan])[0].lesson).toBe(plan);
  expect(resizeSlots(['a', 'b'], 4)).toEqual(['a', 'b', 'b', 'b']);
});
