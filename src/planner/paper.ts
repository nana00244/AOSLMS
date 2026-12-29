import type { Question } from './types';
import type { Skill } from '../recovery/content';
import { worksheet, answerKey } from '../recovery/content';
import type { NaccaQuestion } from '../nacca/types';
import { naccaQuestions } from '../learningHub/naccaBank';
import { indicatorLessonId } from '../learningHub/indicatorLessonId';

export function marks(q: Question) {
  return q.rubric.reduce((sum, r) => sum + r.marks, 0);
}

export function questionIssue(q: Question) {
  if (!q.prompt.trim() || q.prompt.length > 3000) return 'Enter a question up to 3,000 characters.';
  if (q.options.length) {
    if (
      q.options.length < 2 ||
      q.options.length > 6 ||
      q.options.some((s) => !s.trim() || s.length > 1000)
    )
      return 'Complete each option.';
    const choices = q.options.map((s) => s.trim());
    // English capitalisation checks deliberately differ by case.
    if (new Set(choices).size !== choices.length) return 'Give every option different wording.';
    if (!choices.includes(q.answer.trim())) return 'Choose the correct option.';
  }
  if (!q.answer.trim() || q.answer.length > 3000)
    return 'Enter an expected response or marking guidance.';
  if (
    !q.rubric.length ||
    q.rubric.length > 8 ||
    q.rubric.some(
      (r) =>
        !r.description.trim() ||
        r.description.length > 500 ||
        !Number.isInteger(r.marks) ||
        r.marks < 1 ||
        r.marks > 100,
    )
  )
    return 'Give each criterion a description and 1–100 whole marks.';
  return '';
}
export const letter = (i: number) => String.fromCharCode(65 + i);
export function keyText(q: Question) {
  const i = q.options.findIndex((o) => o.trim() === q.answer.trim());
  return i < 0 ? q.answer : letter(i) + '. ' + q.answer;
}

// Keep the answer attached to the selected option while the teacher edits its wording.
// An ambiguous or removed key must be selected again before the paper can print.
export function editOption(q: Question, index: number, value: string): Question {
  const options = q.options.map((o, i) => (i === index ? value : o));
  const selected = q.answer.trim() && q.options.findIndex((o) => o.trim() === q.answer.trim());
  const answer = selected === index ? value : q.answer;
  return {
    ...q,
    options,
    answer: options.filter((o) => o.trim() === answer.trim()).length === 1 ? answer : '',
  };
}

// Practical, oral and other rubric tasks don't appear in the automatic diagnostic bank.
const tasks = new Map<string, NaccaQuestion[]>();
for (const q of naccaQuestions) {
  if (!q.rubric?.criteria?.length || q.uncertain?.length) continue;
  const id = indicatorLessonId(q.subject, q.indicator_code);
  const list = tasks.get(id) ?? [];
  list.push(q);
  tasks.set(id, list);
}
// A first word alone cannot distinguish options that differ later in the
// sentence. Clarify these three original prompts for the printed exam.
const revisedPrompts: Record<string, string> = {
  'b2.4.3.1.2-q1': 'Which sentence uses capital letters correctly throughout?',
  'b2.5.1.1.2-q2': 'Which sentence capitalises only the first word and the name of the person?',
  'b2.4.3.1.2-q6':
    'Which sentence begins with a lowercase letter and also uses a capital letter for a common noun?',
};
function sourceQuestion(q: NaccaQuestion): Question {
  const options = q.type === 'mcq' ? (q.options?.map((s) => s.trim()) ?? []) : [];
  const answer = options.length
    ? (options[Number(q.answer)] ?? '')
    : answerKey(q) || q.explanation || 'Assess the performance using the criteria below.';
  // Evenly vary frequent first-position keys. Keep positional references intact.
  if (
    options.length > 1 &&
    !/above|below|both [a-f]\b|\b[a-f] (?:and|or) [a-f]\b|first option|last option/i.test(
      [q.stem, ...options].join(' '),
    )
  ) {
    const shift = Array.from(q.id).reduce((n, c) => n + c.charCodeAt(0), 0) % options.length;
    options.push(...options.splice(0, shift));
  }
  const rubric = q.rubric?.criteria?.length
    ? q.rubric.criteria.map((r) => ({ ...r }))
    : [
        {
          description: options.length
            ? 'Selects the correct option.'
            : 'Gives the expected answer or a valid equivalent.',
          marks: 1,
        },
      ];
  return { id: q.id, prompt: revisedPrompts[q.id] ?? q.stem, options, answer, rubric };
}
export function itemBank(skill: Skill) {
  const seen = new Set<string>();
  const rows = [];
  for (const item of [...skill.items, ...(tasks.get(skill.id) ?? [])]) {
    const q = sourceQuestion(item);
    if (seen.has(q.prompt) || questionIssue(q)) continue;
    seen.add(q.prompt);
    rows.push({ q, difficulty: item.difficulty, type: item.type });
  }
  return rows;
}
// Reserve worked examples before selecting a separate assessment. Keep the
// follow-up tests out of classroom demonstrations, even for the small banks.
export function teachingExamples(skill: Skill) {
  const held = new Set(
    [...worksheet(skill, 'Reassessment'), ...worksheet(skill, 'Retention')].map((i) => i.id),
  );
  const pool = skill.items.filter(
    (i) => !held.has(i.id) && i !== skill.items.at(-1) && !i.id.startsWith('apply-'),
  );
  return pool.slice(0, pool.length >= 3 ? 2 : 1);
}
export function suggestQuestions(skill: Skill): Question[] {
  const example = skill.items.at(-1);
  const reserved = new Set(
    [...worksheet(skill, 'Reassessment'), ...worksheet(skill, 'Retention')].map((q) => q.id),
  );
  for (const item of teachingExamples(skill)) reserved.add(item.id);
  const bank = itemBank(skill)
    .filter((row) => !reserved.has(row.q.id))
    .filter((row) => row.q.id !== example?.id)
    .sort((a, b) => a.difficulty - b.difficulty);
  const first = bank.shift();
  if (!first) return [];
  const task = bank.find((row) => row.q.rubric.length > 1);
  const middle =
    bank.find((row) => row !== task && row.difficulty > first.difficulty) ??
    bank.find((row) => row !== task);
  const last =
    task ??
    bank
      .slice()
      .reverse()
      .find((row) => row !== middle);
  return [first, middle, last].flatMap((row) => (row ? [row.q] : []));
}
