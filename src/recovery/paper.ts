import units from './jhs.json' with { type: 'json' };
import { indicatorLessonId } from '../learningHub/indicatorLessonId.ts';
import type { NaccaIndicator, NaccaQuestion } from '../nacca/types.ts';
export const unitFor = new Map(units.map((u) => [indicatorLessonId(u.subject, u.code), u]));
export const paperIndicators: NaccaIndicator[] = units.map((u) => ({
  subject: u.subject,
  level: u.code.slice(0, 2),
  strand: u.subject + ' · Strand ' + u.code.split('.')[1],
  sub_strand: u.topic,
  code: u.code,
  content_standard: u.code.slice(0, u.code.lastIndexOf('.')),
  source_page: u.page,
  sourceNotes: [u.url + '#page=' + u.page],
  objective: u.tasks.map((t) => t[0]).join(' · '),
  spec: { misconceptions: [u.error], needsTeacherAssessment: true },
}));
export function paperQuestions(i: NaccaIndicator): NaccaQuestion[] {
  const id = indicatorLessonId(i.subject, i.code);
  const u = unitFor.get(id);
  if (!u) return [];
  return u.cases.flatMap(([context, ...keys], form) =>
    u.tasks.map(([task, key], index) => ({
      id: 'ccp-' + id + '-' + form + '-' + index,
      indicator_code: i.code,
      subject: i.subject,
      level: i.level,
      stem: context + ' — ' + task,
      type: 'short_answer' as const,
      difficulty: index + 1,
      answer: keys[index] ?? key,
      misconception: u.error,
      hints: [],
      explanation:
        'Award one mark for an accurate response to this case. Accept equivalent reasoning or an appropriate demonstration.',
    })),
  );
}
// Teacher-marked extension items for small banks. These are never auto-graded.
export const transferCount = 9;
export const transferId = (id: string, n: number) => 'apply-' + id + '-' + n;
export function transfers(i: NaccaIndicator): NaccaQuestion[] {
  const id = indicatorLessonId(i.subject, i.code);
  const goal = i.objective?.trim() || i.sub_strand;
  const oral = /Language/.test(i.subject);
  const prompts = [
    [
      'Show how you would do this with a new example from home.',
      'Accept a correct original example and a clear link to the skill.',
    ],
    [
      'Show a classmate a possible mistake and then put it right.',
      'The error must be identified and the correction must demonstrate the skill.',
    ],
    [
      'Give two different examples from school and explain what they have in common.',
      'Both examples must meet the goal and the common feature must be accurate.',
    ],
    [
      'Demonstrate this using a drawing or classroom objects. Explain your choices.',
      'The representation matches the goal and the explanation identifies its important feature.',
    ],
    [
      'Give a new example and a non-example. Explain the difference.',
      'Correctly distinguish an example that meets the goal from one that does not.',
    ],
    [
      'Teach a younger pupil this idea using your own example.',
      'The explanation and original example must both be accurate.',
    ],
    [
      'Give a practical example in your community. Explain why it fits.',
      'Accept a relevant application supported by one accurate reason.',
    ],
    [
      'Create a question about this idea for a friend. Give a model response.',
      'The question tests this precise skill and the model response is correct.',
    ],
    [
      'Show a new example, change one detail and explain what changes.',
      'The learner accurately explains the effect of a specific change.',
    ],
  ];
  return prompts.map(([prompt, answer], n) => ({
    id: transferId(id, n),
    indicator_code: i.code,
    subject: i.subject,
    level: i.level,
    stem: goal.replace(/[.]$/, '') + ' — ' + prompt,
    answer,
    explanation:
      'Check against the objective. ' +
      (oral ? 'Accept an appropriate spoken response.' : 'Accept a correct demonstration.'),
    type: 'short_answer',
    difficulty: 2,
    hints: [],
  }));
}
