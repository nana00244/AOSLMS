import { describe, it, expect } from 'vitest';
import type { Student } from '../data';
import type { HubAttempt, HubAssignment } from '../learningHub/types';
import {
  skills,
  skillById,
  answerKey,
  worksheet,
  prerequisite,
  progressions,
  lessonDraft,
} from './content';
import { indicatorLessonId } from '../learningHub/indicatorLessonId';
import {
  addDays,
  latestEvidence,
  evidenceKey,
  band,
  suggestGroups,
  recordDelivery,
  recordFollowUp,
  nextStep,
  impact,
  pendingPractice,
  isIntervention,
  validResult,
  type Intervention,
  type Result,
  type Evidence,
} from './model';

const skillId = 'b7-math-add-fractions';
const skill = skillById.get(skillId)!;
const entered = (date: string, correct: number): Result => ({
  correct,
  total: 5,
  date,
  recordedAt: date + 'T09:00:00Z',
});
const baseline: Evidence = {
  ...entered('2026-01-01', 1),
  skillId,
  studentId: 's1',
  source: 'Diagnostic',
};
const record: Intervention = {
  id: '1',
  classId: 'JHS 1',
  studentId: 's1',
  subject: 'Mathematics',
  document: {
    kind: 'support',
    skillId,
    baseline,
    lesson: 'Model equivalent fractions',
    reviewedOn: '2026-01-02',
    reviewedBy: 'Teacher',
    reassessOn: '2026-01-09',
    retainOn: '2026-01-30',
  },
};
const attempt: HubAttempt = {
  id: 'h',
  lessonId: skillId,
  assignmentId: 'p',
  studentId: 's1',
  score: 80,
  correct: 4,
  total: 5,
  createdAt: '2026-01-03T00:00:00Z',
};

describe('Curriculum-linked checks', () => {
  it('uses the most frequently missed example for the teacher review and checks item counts', () => {
    const [q1, q2] = worksheet(skill, 'Diagnostic');
    expect(lessonDraft(skill, [q1.id, q2.id, q2.id])).toContain(q2.stem);
    const result = entered('2026-01-04', 3);
    expect(validResult({ ...result, missedIds: [q1.id, q2.id] })).toBe(true);
    expect(validResult({ ...result, missedIds: [q1.id] })).toBe(false);
    expect(validResult({ ...result, missedIds: [q2.id, q2.id] })).toBe(false);
  });
  it('resolves subject-specific progressions against real Learning Hub IDs', () => {
    for (const [subject, paths] of Object.entries(progressions)) {
      for (const code of paths.flat())
        expect(skillById.get(indicatorLessonId(subject, code))?.code, subject + ' ' + code).toBe(
          code,
        );
    }
    expect(prerequisite(skill)?.skill.code).toBe('B6.1.3.1.2');
    expect(prerequisite(skill)?.skill.subject).toBe('Mathematics');
    expect(lessonDraft(skill)).toContain(worksheet(skill, 'Diagnostic')[0].stem);
    expect(lessonDraft(skill)).not.toContain(worksheet(skill, 'Retention')[0].stem);
  });
  it('builds marked sheets without duplicate items and rotates where there is enough content', () => {
    expect(skills.length).toBeGreaterThan(1000);
    expect(new Set(skills.map((s) => s.subject)).size).toBeGreaterThanOrEqual(7);
    expect(skillById.size).toBe(skills.length);
    for (const s of skills) {
      const forms = [
        worksheet(s, 'Diagnostic'),
        worksheet(s, 'Reassessment'),
        worksheet(s, 'Retention'),
      ];
      if (s.items.length >= forms.flat().length)
        expect(new Set(forms.flat()).size).toBe(forms.flat().length);
      for (const f of forms) {
        expect(f.length).toBeGreaterThanOrEqual(3);
        expect(new Set(f.map((i) => i.id)).size).toBe(f.length);
        expect(f.every((item) => item.subject === s.subject && !!answerKey(item))).toBe(true);
      }
    }
  });
});

describe('Evidence and temporary groups', () => {
  it('keeps a real zero and ignores missing or malformed attempts, other subjects and other learners', () => {
    const students = [{ id: 's1' }, { id: 's2' }] as Student[];
    const attempts = [
      attempt,
      { ...attempt, studentId: 'other' },
      { ...attempt, lessonId: 'b7-science-cells' },
      { ...attempt, total: 0, createdAt: '2026-02-01T00:00:00Z' },
    ];
    const diagnostic = {
      ...record,
      document: { kind: 'check', skillId, result: entered('2026-01-04', 0) },
    };
    const latest = latestEvidence(students, 'Mathematics', attempts, [record, diagnostic]);
    expect(latest.size).toBe(1);
    expect(latest.get(evidenceKey('s1', skillId))?.correct).toBe(0);
    expect(band(latest.get(evidenceKey('s2', skillId)))).toBe('Unchecked');
    expect(
      [...latestEvidence(students, 'Mathematics', attempts, [record]).values()][0].correct,
    ).toBe(4);
  });
  it('separates support levels, limits group size and excludes existing active plans', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      ...baseline,
      studentId: 's' + i,
      correct: i === 9 ? 4 : i === 8 ? 3 : 1,
    }));
    const latest = new Map(rows.map((r) => [evidenceKey(r.studentId, skillId), r]));
    const groups = suggestGroups(latest, [record]);
    expect(groups.map((g) => g.students.length)).toEqual([6, 1, 1]);
    expect(groups.flatMap((g) => g.students).some((s) => s.studentId === 's1')).toBe(false);
    expect(groups.at(-1)?.level).toBe('Guided practice');
  });
  it('prevents assigning duplicate open practice to the same pupil', () => {
    const assignment = {
      id: 'p',
      lessonId: skillId,
      dueDate: '2026-01-05',
      studentIds: ['s1'],
    } as HubAssignment;
    expect(pendingPractice([assignment], [], 's1', skillId, '2026-01-05')).toBe(assignment);
    expect(pendingPractice([assignment], [attempt], 's1', skillId, '2026-01-05')).toBeUndefined();
    expect(pendingPractice([assignment], [], 's2', skillId, '2026-01-05')).toBeUndefined();
  });
});

describe('Follow-up schedule and effectiveness', () => {
  it('enforces delivery before checking, adjusts delayed checks and waits two weeks for retention', () => {
    expect(isIntervention(record)).toBe(true);
    expect(addDays('2028-02-28', 2)).toBe('2028-03-01');
    const d = record.document;
    expect(() => recordFollowUp(d, entered('2026-01-12', 2), '2026-01-12')).toThrow();
    const taught = recordDelivery(d, '2026-01-12', '2026-01-12');
    expect(nextStep(taught)).toEqual({ stage: 'Reassessment', date: '2026-01-19' });
    expect(() => recordFollowUp(taught, entered('2026-01-18', 1), '2026-01-21')).toThrow();
    const checked = recordFollowUp(taught, entered('2026-01-20', 4), '2026-01-20');
    expect(nextStep(checked)).toEqual({ stage: 'Retention', date: '2026-02-03' });
    const completed = recordFollowUp(checked, entered('2026-02-03', 3), '2026-02-03');
    expect(nextStep(completed).stage).toBe('Complete');
    expect(() => recordFollowUp(completed, entered('2026-02-04', 1), '2026-02-04')).toThrow();
    const plans = [{ ...record, document: completed }, record];
    expect(impact(plans, 'reassessment')).toEqual({ count: 1, onTrack: 1, meanChange: 60 });
    expect(impact(plans, 'retention')).toEqual({ count: 1, onTrack: 0, meanChange: 40 });
    expect(impact([record], 'retention').meanChange).toBeNull();
  });
});
