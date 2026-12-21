import { expect, it } from 'vitest';
import * as bank from './content';
import * as profile from '../learnerProfile/skillsModel';
import { skillLabels } from './outcomes';
const stages = ['Diagnostic', 'Reassessment', 'Retention'] as const;
it('has referenced JHS recovery work for every Common Core subject at all three levels', () => {
  const added = bank.skills.filter(
    (s) => s.sourceNotes?.some((n) => n.includes('nacca.gov.gh')) && /^B[789]$/.test(s.level),
  );
  for (const level of ['B7', 'B8', 'B9']) {
    const subjects = new Set(added.filter((s) => s.level === level).map((s) => s.subject));
    expect(subjects.size).toBeGreaterThanOrEqual(12);
  }
  for (const s of added) {
    expect(skillLabels.get(s.id)?.subject).toBe(s.subject);
    expect(s.source_page).toBeGreaterThan(1);
    expect(s.objective).toBeTruthy();
    expect(s.spec?.misconceptions?.length).toBeTruthy();
    expect(bank.lessonDraft(s)).toContain('Prerequisite');
  }
});
it('keeps stems and IDs independent across three forms and avoids marked items on another attempt', () => {
  const repeated: string[] = [];
  for (const s of bank.skills) {
    const all = stages.flatMap((stage) => bank.worksheet(s, stage));
    if (
      new Set(all.map((q) => q.id)).size !== all.length ||
      new Set(all.map((q) => q.stem.trim().toLowerCase().replace(/\s+/g, ' '))).size !== all.length
    )
      repeated.push(s.id);
  }
  expect(repeated.length).toBe(0);
  const skill = bank.skills.find((s) => s.id === 'b7-math-add-fractions')!;
  const ids = bank.worksheet(skill, 'Diagnostic').map((q) => q.id);
  expect(bank.worksheet(skill, 'Diagnostic', new Set(ids)).some((q) => ids.includes(q.id))).toBe(
    false,
  );
});
it('distinguishes an unverified score, independent checks and prior exposure', () => {
  const check = {
    correct: 3,
    total: 3,
    date: '2026-10-01',
    recordedAt: '2026-10-01T08:00:00Z',
    source: 'Diagnostic' as const,
    studentId: 'one',
    skillId: 's',
  };
  expect(typeof profile.confidence).toBe('function');
  expect(profile.confidence([check]).label).toBe('Limited');
  const first = { ...check, itemIds: ['1', '2', '3'], formVersion: 1 },
    second = {
      ...first,
      source: 'Reassessment' as const,
      date: '2026-10-10',
      recordedAt: '2026-10-10T08:00:00Z',
    };
  expect(profile.confidence([second, first]).label).toBe('Repeated items');
  expect(profile.confidence([{ ...second, itemIds: ['4', '5', '6'] }, first]).label).toBe(
    'Independent checks',
  );
});
it('keeps individual criterion evidence separate and uses the corrected mark once', () => {
  const skillId = 'b7-math-add-fractions',
    student = { id: 'pupil' },
    plan = {
      id: 'criterion',
      studentId: student.id,
      classId: 'JHS 1',
      subject: 'Mathematics',
      document: {
        kind: 'check',
        skillId,
        result: {
          date: '2026-03-01',
          recordedAt: '2026-03-01T08:00:00Z',
          correct: 1,
          total: 5,
          mapping: { activity: 'Homework', criterion: 'Q4', title: 'Fractions' },
        },
      },
    };
  const current = profile.learnerSkills(student, [plan, plan], [])[0];
  expect(current.timeline).toHaveLength(1);
  expect(current.latest.source).toBe('Homework');
  plan.document.result.correct = 5;
  expect(profile.learnerSkills(student, [plan], [])[0].latest.correct).toBe(5);
});

it('keeps withdrawn coursework out of current evidence even when support was approved', () => {
  const identity = { studentId: 's', classId: 'b', subject: 'Mathematics' },
    skillId = 'b7-math-add-fractions';
  const previous = {
    date: '2026-01-05',
    recordedAt: '2026-01-05T10:00:00Z',
    correct: 1,
    total: 4,
    mapping: { activity: 'Homework', assignmentId: 'a', title: 'Task', criterion: 'Q4' },
  };
  const plan = {
    ...identity,
    id: 'support',
    document: {
      kind: 'support',
      skillId,
      lesson: 'Example',
      reviewedBy: 'teacher',
      reviewedOn: '2026-01-06',
      reassessOn: '2026-01-08',
      retainOn: '2026-02-06',
      baseline: { ...previous, source: 'Homework', studentId: 's', skillId },
    },
  };
  const student = { id: 's' };
  expect(profile.learnerSkills(student, [plan], [], '2026-01-07')).toHaveLength(1);
  expect(
    profile.learnerSkills(
      student,
      [plan, { ...identity, id: 'w', document: { kind: 'withdrawn', skillId, previous } }],
      [],
      '2026-01-07',
    ),
  ).toHaveLength(0);
});
