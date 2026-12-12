import { describe, expect, it } from 'vitest';
import { scoreRemark } from './scoreRemarks';

describe('report-card score remarks', () => {
  it.each([
    [0, 'Emerging'],
    [39, 'Emerging'],
    [39.9, 'Emerging'],
    [40, 'Developing'],
    [53, 'Developing'],
    [53.9, 'Developing'],
    [54, 'Approaching Proficiency'],
    [67, 'Approaching Proficiency'],
    [67.9, 'Approaching Proficiency'],
    [68, 'Proficient'],
    [79, 'Proficient'],
    [79.9, 'Proficient'],
    [80, 'Highly Proficient'],
    [100, 'Highly Proficient'],
  ])('maps a recorded score of %s to %s', (total, expected) => {
    expect(scoreRemark(Number(total), true)).toBe(expected);
  });

  it('keeps unrecorded scores blank and preserves custom teacher remarks', () => {
    expect(scoreRemark(0, false)).toBe('-');
    expect(scoreRemark(NaN, true)).toBe('-');
    expect(scoreRemark(80, true, 'Keep practising fractions.')).toBe('Keep practising fractions.');
  });

  it.each(['EXCELLENT', 'Very Good', 'GOOD', 'CREDIT', 'PASS', 'FAIL'])(
    'recalculates the saved legacy label %s using the new cutoffs',
    (remark) => {
      expect(scoreRemark(68, true, remark)).toBe('Proficient');
      expect(scoreRemark(0, true, remark)).toBe('Emerging');
    },
  );
});
