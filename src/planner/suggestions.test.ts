import { createLesson } from './model';
import { lessonSchema, ready } from './validation';
import { describe, it, expect } from 'vitest';
import type { Student } from '../data';
import type { PlanRecord } from '../studyApi';
import type { HubAttempt } from '../learningHub/types';
import { skillById, skills } from '../recovery/content';
import { draftNotes, reteaching } from './suggestions';

const math = 'Mathematics';
const skillId = 'b7-math-add-fractions';
const pupil = (id: string, status: Student['status'] = 'Active') =>
  ({ id, name: 'Private ' + id, classId: 'JHS 1', status }) as Student;
const roster = [pupil('a'), pupil('b'), pupil('c', 'Inactive'), pupil('d', 'Graduated')];
function attempt(studentId: string, correct: number, total = 5, lessonId = skillId): HubAttempt {
  return {
    id: 'attempt-' + studentId,
    assignmentId: null,
    studentId,
    lessonId,
    correct,
    total,
    score: Math.round((100 * correct) / total),
    createdAt: '2026-10-01T11:00:00Z',
  };
}
const check: PlanRecord = {
  id: 'p',
  classId: 'JHS 1',
  subject: math,
  studentId: 'a',
  document: {
    kind: 'check',
    skillId,
    result: { date: '2026-10-01', recordedAt: '2026-10-01T13:00:00Z', correct: 1, total: 4 },
  },
};
describe('Planning suggestions', () => {
  it('uses the latest skill result per active learner and weights each learner equally', () => {
    const rows = reteaching(
      roster,
      math,
      [
        attempt('a', 5),
        attempt('b', 1, 2),
        attempt('c', 0),
        attempt('d', 0),
        attempt('foreign', 0),
        attempt('b', 0, 2, 'b7-science-matter'),
      ],
      [check],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ checked: 2, struggling: 1, percent: 38, latest: '2026-10-01' });
    expect(rows[0].skill.id).toBe(skillId);
    expect(JSON.stringify(rows[0])).not.toContain('Private a');
  });
  it('excludes moved records, invalid results, untested skills and scores at the halfway threshold', () => {
    expect(
      reteaching(
        roster,
        math,
        [attempt('a', 1, 2), attempt('b', 0, 0)],
        [{ ...check, classId: 'JHS 2' }],
      ),
    ).toEqual([]);
    expect(reteaching(roster, math, [], [])).toEqual([]);
  });
  it('removes a suggestion when an independent retention check shows progress', () => {
    const support: PlanRecord = {
      ...check,
      document: {
        kind: 'support',
        skillId,
        lesson: 'Try paper strips',
        baseline: check.document.result,
        reviewedBy: 'Teacher',
        reviewedOn: '2026-10-02',
        deliveredOn: '2026-10-03',
        reassessOn: '2026-10-12',
        retainOn: '2026-11-01',
        reassessment: {
          date: '2026-10-12',
          recordedAt: '2026-10-12T13:00:00Z',
          correct: 1,
          total: 4,
        },
        retention: { date: '2026-11-01', recordedAt: '2026-11-01T13:00:00Z', correct: 4, total: 4 },
      },
    };
    expect(reteaching(roster, math, [attempt('a', 0)], [check, support])).toEqual([]);
  });
  it('prioritises by number struggling then mean performance and reports the most recent date', () => {
    const rows = reteaching(
      roster,
      math,
      [
        attempt('a', 1, 5, 'b7-math-fractions'),
        attempt('a', 0, 5, 'b7-math-equations'),
        { ...attempt('b', 2), createdAt: '2026-10-04T15:00:00Z' },
      ],
      [check],
    );
    expect(rows.map((x) => x.skill.id)).toEqual([
      skillId,
      'b7-math-equations',
      'b7-math-fractions',
    ]);
    expect(rows[0].latest).toBe('2026-10-04');
  });
  it('links the curriculum objective, low-cost materials and a separate worked example', () => {
    const skill = skillById.get(skillId)!;
    const draft = draftNotes(skill);
    expect(draft.objective).toBe(skill.objective);
    expect(draft.starter).toContain('B6.1.3.1.2');
    expect(draft.materials).toContain('paper');
    expect(draft.teaching).toContain(skill.items.at(-1)!.stem);
    expect(draft.plenary).toContain(skill.code);
    expect(draftNotes(skillById.get('b7-science-matter')!).core).not.toBe(draft.core);
  });
  it('distinguishes time from centimetres and ratios from ordinary number operations', () => {
    const maths = skills.filter((s) => s.subject === math);
    const notesFor = (text: string) => draftNotes(maths.find((s) => s.objective?.includes(text))!);
    expect(notesFor('centimetre').materials).toContain('ruler');
    expect(notesFor('measure time').materials).toContain('clock');
    expect(notesFor('division as repeated subtraction').materials).toContain('sticks');
  });
  it('creates complete and distinct activities for each bank indicator', () => {
    for (const skill of skills) {
      const n = draftNotes(skill);
      expect(
        Object.values(n).every((t) => t.trim() && !t.includes('undefined')),
        skill.code,
      ).toBe(true);
      expect(new Set([n.support, n.core, n.extension]).size).toBe(3);
      expect(Math.max(...Object.values(n).map((t) => t.length))).toBeLessThanOrEqual(4000);
    }
  });
});

it('builds complete editable two-day plans with separate checks across the curriculum', () => {
  const invalid: string[] = [];
  for (const s of skills) {
    const lesson = createLesson(
      { classId: s.level, year: '2026/2027', subject: s.subject, term: 1 },
      s,
      1,
      '2026-09-08',
    );
    const n = lesson.notes;
    if (
      !('topic' in n) ||
      !lessonSchema.safeParse(lesson).success ||
      !ready(lesson) ||
      [n.teaching, n.secondTeaching].some((phase) => phase.split(/\n\n+/).length !== 6) ||
      [n.plenary, n.secondPlenary].some(
        (phase) => !phase.includes('Exit ticket') || !phase.includes('Homework'),
      ) ||
      lesson.questions.some((q) =>
        [n.teaching, n.secondTeaching, n.starter].some((text) =>
          text.split('\n').includes(q.prompt),
        ),
      )
    )
      invalid.push(s.id);
  }
  expect(invalid).toEqual([]);
}, 30000);
