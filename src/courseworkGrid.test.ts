import { describe, expect, it } from 'vitest';
import { courseworkCellChanged } from './courseworkGrid';
import type { Assignment, Submission } from './data';

const assignment: Assignment = {
  id: 'A1',
  title: 'Exercise',
  subject: 'Mathematics',
  classId: 'Basic 1',
  points: 15,
  due: '',
  description: '',
  category: 'Exercise',
  slots: [{ slotKey: 'E1', title: 'Exercise 1', maxPoints: 15 }],
};
const next = { score: 0, feedbackType: 'none' as const, feedbackReason: '' };

describe('score grid changed cells', () => {
  it('does not rewrite existing marks or timestamps on an unchanged save', () => {
    const original = {
      ...assignment,
      slotScores: { S1: { E1: { ...next, updatedAt: 'original' } } },
    };
    const before = structuredClone(original);
    expect(courseworkCellChanged(original, undefined, 'S1', 'E1', true, next)).toBe(false);
    expect(original).toEqual(before);
    expect(
      courseworkCellChanged(original, undefined, 'S1', 'E1', true, { ...next, score: 3 }),
    ).toBe(true);
    expect(
      courseworkCellChanged(original, undefined, 'S1', 'E1', true, {
        ...next,
        feedbackReason: 'Checked',
      }),
    ).toBe(true);
  });

  it('distinguishes new zero marks and absent marks from empty cells', () => {
    expect(courseworkCellChanged(assignment, undefined, 'S1', 'E1', true, next)).toBe(true);
    expect(
      courseworkCellChanged(assignment, undefined, 'S1', 'E1', true, { ...next, score: null }),
    ).toBe(false);
    expect(
      courseworkCellChanged(assignment, undefined, 'S1', 'E1', true, {
        ...next,
        score: null,
        feedbackType: 'absent',
      }),
    ).toBe(true);
  });

  it('preserves unchanged legacy assignment and submission marks without converting them', () => {
    const legacy = { ...assignment, scores: { S1: { score: 0, feedback: ' Good ' } } };
    expect(
      courseworkCellChanged(legacy, undefined, 'S1', 'E1', true, {
        ...next,
        feedbackReason: 'Good',
      }),
    ).toBe(false);
    const submission: Submission = {
      id: 'sub',
      studentId: 'S1',
      assignmentId: 'A1',
      text: '',
      link: '',
      date: '',
      score: 0,
    };
    expect(courseworkCellChanged(assignment, submission, 'S1', 'E1', true, next)).toBe(false);
    expect(courseworkCellChanged(assignment, submission, 'S1', 'E2', false, next)).toBe(true);
  });
});
