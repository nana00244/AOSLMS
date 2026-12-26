import { it, expect } from 'vitest';
import { schoolImpact } from './impact';
import type { Snapshot } from './model';
const skillId = 'b7-math-add-fractions';
const score = (correct: number, date: string) => ({
  correct,
  total: 5,
  date,
  recordedAt: date + 'T08:00:00Z',
});
const pupils = ['one', 'two', 'three'].map((id) => ({ id, classId: 'JHS 1' }));
const snapshot: Snapshot = {
  pupils,
  asOf: '2026-12-10T10:00:00Z',
  attempts: [],
  family: [],
  plans: pupils.slice(0, 2).map(({ id, classId }, i) => ({
    id,
    studentId: id,
    classId,
    subject: 'Mathematics',
    document: {
      kind: 'support',
      skillId,
      lesson: 'Practice',
      reviewedBy: 'Teacher',
      reviewedOn: '2026-11-02',
      deliveredOn: '2026-11-03',
      reassessOn: '2026-11-10',
      retainOn: '2026-11-30',
      baseline: { ...score(1, '2026-11-01'), skillId, studentId: id, source: 'Diagnostic' },
      ...(!i ? { reassessment: score(4, '2026-11-12'), retention: score(4, '2026-12-01') } : {}),
    },
  })),
};
it('shows follow-up denominators even when only successful learners were checked', () => {
  expect(schoolImpact(snapshot)).toMatchObject({
    learners: 3,
    missing: 1,
    planned: 2,
    delivered: 2,
    due: 2,
    checked: 1,
    improved: 1,
    overdue: 1,
    retained: 1,
    retentionDue: 1,
    immediate: 1,
  });
  expect(schoolImpact(snapshot, 'JHS 2').learners).toBe(0);
  expect(schoolImpact(snapshot, '', 'Science').checked).toBe(0);
});
it('distinguishes missing evidence and failed checks', () => {
  expect(schoolImpact({ ...snapshot, plans: [] })).toMatchObject({
    missing: 3,
    gaps: 0,
    improved: 0,
    failed: 0,
  });
});

it('includes a flat reassessment in the denominator and excludes later retention from an earlier snapshot', () => {
  const flat = JSON.parse(JSON.stringify(snapshot));
  flat.plans[0].document.reassessment.correct = 1;
  flat.asOf = '2026-11-13T08:00:00Z';
  expect(schoolImpact(flat)).toMatchObject({
    failed: 1,
    improved: 0,
    recovered: 0,
    due: 2,
    checked: 1,
    retained: 0,
    retentionDue: 0,
  });
});
