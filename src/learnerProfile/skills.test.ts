import { expect, it } from 'vitest';
import type { Student } from '../data';
import type { HubAttempt } from '../learningHub/types';
import type { PlanRecord } from '../studyApi';
import type { Result, Intervention } from '../recovery/model';
import { learnerSkills, skillSummary } from './skillsModel';

const student: Student = {
  id: 'l1',
  name: 'Learner',
  classId: 'JHS 1',
  status: 'Active',
  guardian: '',
  phone: '',
  gender: '',
  dob: '',
  enrolled: '2026-09-01',
};
const asOf = '2026-10-01';
const skillId = 'b7-math-add-fractions';
const result = (date: string, correct: number): Result => ({
  date,
  recordedAt: date + 'T10:00:00Z',
  total: 5,
  correct,
});
const base = result('2026-09-02', 2);
const check: PlanRecord = {
  classId: student.classId,
  studentId: student.id,
  id: 'c1',
  subject: 'Mathematics',
  document: { kind: 'check', skillId, result: base },
};
const plan: Intervention = {
  ...check,
  id: 's1',
  document: {
    kind: 'support',
    skillId,
    baseline: { ...base, source: 'Diagnostic', studentId: student.id, skillId },
    reviewedBy: 'Teacher',
    reviewedOn: '2026-09-03',
    lesson: 'Add fractions with matching denominators.',
    reassessOn: '2026-09-10',
    retainOn: '2026-09-24',
  },
};
const attempt: HubAttempt = {
  id: 'h1',
  lessonId: skillId,
  assignmentId: null,
  studentId: student.id,
  score: 80,
  correct: 4,
  total: 5,
  createdAt: '2026-09-04T12:00:00Z',
};

it('uses a correction once in a linked baseline without mutating the original approval or moving the assessment date', () => {
  const corrected = {
    ...check,
    correctedAt: '2026-09-13T10:00:00Z',
    document: { ...check.document, result: { ...base, correct: 4 } },
  };
  for (const records of [
    [plan, corrected],
    [corrected, plan],
  ]) {
    const [skill] = learnerSkills(student, records, [], asOf);
    expect(skill.timeline).toHaveLength(1);
    expect(skill.latest.correct).toBe(4);
    expect(skill.latest.date).toBe(base.date);
    expect(skill.correctedAt).toBe(corrected.correctedAt);
    expect(skill.support[0].document.baseline.correct).toBe(4);
    expect(plan.document.baseline.correct).toBe(2);
  }
});
it('keeps unknown skills out of counts and isolates records by learner, skill and subject', () => {
  const forged = {
    ...plan,
    document: { ...plan.document, baseline: { ...plan.document.baseline, studentId: 'l2' } },
  };
  const plans = [forged, { ...check, studentId: 'l2' }, { ...check, subject: 'Science' }];
  const attempts = [
    { ...attempt, studentId: 'l2' },
    { ...attempt, lessonId: 'unmapped' },
    { ...attempt, correct: 8 },
  ];
  expect(skillSummary(student, plans, attempts, asOf)).toEqual({
    gaps: 0,
    strong: 0,
    due: 0,
    firstSkillId: '',
  });
});
it('uses assessment dates before upload dates and the newest valid entry for same-day ties', () => {
  const laterUpload = {
    ...check,
    document: { ...check.document, result: { ...base, recordedAt: '2026-09-15T01:00:00Z' } },
  };
  const laterSameDay = {
    ...attempt,
    id: 'h2',
    createdAt: '2026-09-04T15:00:00Z',
    correct: 3,
    score: 60,
  };
  const [r] = learnerSkills(
    student,
    [laterUpload],
    [attempt, laterSameDay, { ...attempt, createdAt: '2026-12-10T00:00:00Z' }],
    asOf,
  );
  expect(r.timeline.map((e) => e.correct)).toEqual([3, 4, 2]);
  expect(r.latest.source).toBe('Learning Hub');
});
it('preserves a reviewed baseline without double-counting the original result or an echoed support plan', () => {
  const [r] = learnerSkills(student, [check, plan, plan], [], asOf);
  expect(r.timeline).toHaveLength(1);
  expect(r.support).toHaveLength(1);
  expect(r.due).toBe(1);
  expect(learnerSkills(student, [plan], [], asOf)[0].latest.correct).toBe(2);
});
it('prioritises a due retention check even when reassessment is strong', () => {
  const delivered = {
    ...plan,
    document: {
      ...plan.document,
      deliveredOn: '2026-09-04',
      reassessment: result('2026-09-10', 4),
    },
  };
  const science = { ...attempt, lessonId: 'b7-science-elements', correct: 1, score: 20 };
  expect(skillSummary(student, [delivered], [science], asOf)).toEqual({
    gaps: 1,
    strong: 1,
    due: 1,
    firstSkillId: skillId,
  });
  expect(skillSummary(student, [delivered], [science], '2026-09-12').due).toBe(0);
});
it('shows a renewed gap when a completed plan has a weaker retention result', () => {
  const completed = {
    ...plan,
    document: {
      ...plan.document,
      deliveredOn: '2026-09-04',
      reassessment: result('2026-09-10', 4),
      retention: result('2026-09-24', 3),
    },
  };
  const [r] = learnerSkills(student, [completed], [], asOf);
  expect(r.timeline.map((e) => e.source)).toEqual(['Retention', 'Reassessment', 'Diagnostic']);
  expect(skillSummary(student, [completed], [], asOf)).toEqual({
    strong: 0,
    gaps: 1,
    due: 0,
    firstSkillId: skillId,
  });
});
