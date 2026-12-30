import { it, expect } from 'vitest';
import { skills, worksheet } from '../recovery/content';
import {
  teachingExamples,
  marks,
  suggestQuestions,
  keyText,
  editOption,
  itemBank,
  questionIssue,
} from './paper';
import { lessonSchema } from './validation';

it('builds separate assessment items after reserving the teaching example, with valid keys and marks', () => {
  const invalid = [];
  for (const skill of skills) {
    const qs = suggestQuestions(skill);
    const sample = skill.items.at(-1)!;
    const reserved = new Set(
      [
        ...teachingExamples(skill),
        ...worksheet(skill, 'Reassessment'),
        ...worksheet(skill, 'Retention'),
      ].map((q) => q.id),
    );
    const base = {
      classId: 'B1',
      subject: skill.subject,
      year: '2026/2027',
      term: 1,
      week: 1,
      date: '2026-12-13',
      minutes: 45,
      skillId: skill.id,
      notes: {
        objective: 'Test',
        starter: '',
        teaching: '',
        support: '',
        core: '',
        extension: '',
        plenary: '',
        materials: '',
      },
      resources: [],
    };
    const bank = itemBank(skill).map((row) => row.q);
    for (let i = 0; i < bank.length; i += 30) {
      const schema = lessonSchema.safeParse({ ...base, questions: bank.slice(i, i + 30) });
      if (!schema.success) invalid.push([skill.id, schema.error.issues[0]?.message]);
    }
    if (
      qs.length < 2 ||
      qs.length > 3 ||
      qs.some((q) => q.id === sample.id || reserved.has(q.id) || marks(q) < 1 || questionIssue(q))
    )
      invalid.push([skill.id, 'Invalid suggestion']);
  }
  expect(invalid).toEqual([]);
}, 30000);
it('follows the MCQ answer through editing and rejects blank or ambiguous keys', () => {
  const q = {
    id: 'q',
    prompt: 'Which?',
    options: ['word', 'phrase'],
    answer: 'phrase',
    rubric: [{ description: 'One', marks: 2 }],
  };
  const edited = editOption(q, 1, 'sentence');
  expect(keyText(edited)).toBe('B. sentence');
  expect(q.answer).toBe('phrase');
  expect(questionIssue(editOption(edited, 0, 'Sentence'))).toBe('');
  const bad = editOption(edited, 0, ' sentence ');
  expect(bad.answer).toBe('');
  expect(questionIssue(bad)).toMatch(/different/);
  expect(questionIssue({ ...q, answer: '' })).toMatch(/correct option/);
  expect(questionIssue({ ...q, rubric: [{ description: 'One', marks: 0 }] })).toMatch(/marks/);
});
it('includes teacher-scored activities from the matching indicator with independent copies of criteria', () => {
  const s = skills.find(
    (skill) => skill.subject === 'Computing' && itemBank(skill).some((r) => r.type === 'practical'),
  )!;
  const item = () => itemBank(s).find((r) => r.type === 'practical')!.q;
  const original = item();
  const draft = item();
  expect(marks(original)).toBeGreaterThan(1);
  expect(original.options).toEqual([]);
  draft.rubric[0].marks++;
  expect(marks(item())).toEqual(marks(original));
});
