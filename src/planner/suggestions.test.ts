import { createWeek, restoreLinks } from './weeklyPlan';
import type { Plan } from './types';
import { createLesson, coverage } from './model';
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

it('prepares one to five complete periods across the indicator bank', () => {
  const invalid: string[] = [];
  for (const skill of skills) {
    const lesson = createLesson(
      { classId: skill.level, year: '2026/2027', term: 1, subject: skill.subject },
      skill,
      1,
      '2026-09-08',
      5,
    );
    const single = createLesson(
      { classId: skill.level, year: '2026/2027', term: 1, subject: skill.subject },
      skill,
      1,
      '2026-09-08',
      1,
    );
    for (const plan of [lesson, single]) {
      const n = plan.notes;
      if (
        !('days' in n) ||
        n.days.length !== (plan === single ? 1 : 5) ||
        !lessonSchema.safeParse(plan).success ||
        !ready(plan) ||
        !plan.resources.some((r) => r.url.endsWith('lesson=' + encodeURIComponent(skill.id))) ||
        n.days.some((d) => !d.example || !d.visual || !d.example.answer.trim()) ||
        new Set(n.days.map((d) => d.teaching)).size !== n.days.length ||
        n.days.some(
          (d) =>
            d.teaching.split(/\n\n+/).length !== 6 ||
            !d.plenary.includes('Exit ticket') ||
            !d.plenary.includes('Homework') ||
            lesson.questions.some((q) =>
              [d.teaching, d.starter].some((t) => t.split('\n').includes(q.prompt)),
            ),
        )
      )
        invalid.push(skill.id);
    }
  }
  expect(invalid).toEqual([]);
}, 60000);

it('keeps previously saved lessons readable and rejects invalid schedules', () => {
  const skill = skills.find((s) => s.subject === 'English Language')!;
  const ctx = { classId: skill.level, year: '2026/2027', term: 1, subject: skill.subject };
  for (const count of [1, 2, 3, 4, 5]) {
    const lesson = createLesson(ctx, skill, 1, '2026-09-08', count);
    const n = lesson.notes;
    if (!('days' in n)) throw Error('Missing days');
    expect(n.days).toHaveLength(count);
    expect(lessonSchema.parse({ ...lesson, notes: draftNotes(skill) }).notes).toEqual(
      draftNotes(skill),
    );
    for (const days of [[], Array(6).fill(n.days[0])]) {
      expect(lessonSchema.safeParse({ ...lesson, notes: { ...n, days } }).success).toBe(false);
    }
    n.days[count - 1].board = ' ';
    expect(ready(lesson)).toBe(false);
  }
});

it('advances repeated indicators in their scheduled slots and counts each once', () => {
  const a = skillById.get(skillId)!,
    b = skillById.get('b7-math-fractions')!;
  const week = createWeek(
    { classId: 'JHS 1', subject: math, term: 1, year: '2026/2027' },
    [a, b, a, b, a],
    4,
    '2026-10-05',
  );
  const { notes } = lessonSchema.parse(week);
  if (!('days' in notes)) throw Error('Expected a weekly lesson');
  expect(ready(week)).toBe(true);
  expect(notes.days.map((d) => d.skillId)).toEqual([a.id, b.id, a.id, b.id, a.id]);
  expect(notes.days[2]).not.toEqual(notes.days[0]);
  expect(notes.days.filter((d) => d.visual)).toHaveLength(5);
  expect(coverage([{ ...week, status: 'taught' } as Plan])).toEqual({
    planned: 2,
    taught: 2,
    percent: 100,
  });
  expect(new Set(week.resources.map((r) => r.url)).size).toBe(week.resources.length);
});

it('keeps data, worked answers and visual types together for the selected graph indicator', () => {
  const skill = skills.find((s) => s.subject === math && s.code === 'B8.4.1.1.3')!;
  const lesson = createLesson(
    { classId: skill.level, year: '2026/2027', subject: math, term: 1 },
    skill,
    1,
    '2026-09-08',
    3,
  );
  const n = lesson.notes;
  if (!('days' in n)) throw Error('Expected full lesson');
  expect(n.days.map((d) => d.visual?.chart?.type)).toEqual(['Bar', 'Pie', 'Line']);
  expect(n.days[0].example?.answer).toContain('8 − 4 = 4');
  expect(n.days[0].board).toContain('English | 4');
  expect(n.days[1].example?.answer).toContain('135°');
  expect(n.days[1].teaching).toContain('360°');
  expect(n.days[2].teaching).toContain('millimetres');
  expect(n.days[2].visual?.chart?.rows.map((row) => row.values[0])).toEqual([4, 8, 6, 12]);
  const custom = { url: 'https://example.org/teacher', title: 'My notes' };
  const links = restoreLinks({
    ...lesson,
    resources: [custom, lesson.resources[0], { title: '', url: '' }],
  });
  expect(links).toEqual([custom, ...lesson.resources]);
  expect(links.some((l) => l.url.endsWith('/data/pie-charts.html'))).toBe(true);
  n.days[0].visual!.chart!.rows[0].values = [];
  expect(lessonSchema.safeParse(lesson).success).toBe(false);
});

it('keeps instructional words out of the RAM and ROM vocabulary', () => {
  const skill = skills.find((s) => s.subject === 'Computing' && s.code === 'B4.1.1.1.3')!;
  const notes = draftNotes(skill);
  expect(notes.keywords).toContain('RAM, ROM, working memory');
  expect(notes.keywords).not.toMatch(/\b(ask|whether|was)\b/i);
});
