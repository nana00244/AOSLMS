import { prerequisite, skills, type Skill } from './content';
import { unitFor } from './paper';
import { impact, type Intervention } from './model';
import type { Method } from './review';

const fractions = [
  [
    'Equal parts',
    'Fold one strip into quarters. How can you check them?',
    'Four equal lengths that cover the original strip.',
    'B2.1.3.1.1',
  ],
  [
    'Multiplication facts',
    'How many objects are in three groups of four? Show it another way.',
    '12, shown for instance as four groups of three.',
    'B4.1.2.1.1',
  ],
  [
    'Equivalent fractions',
    'Show one half in sixths using equal strips.',
    'Three sixths. Both cover the same length.',
    'B5.1.3.1.1',
  ],
  [
    'Common multiples',
    'Count in threes and fours. What is the first positive number on both lists?',
    '12. Listen for both sequences.',
    'B4.1.2.1.1',
  ],
  [
    'Common denominators',
    'Write one third and one quarter with denominator 12.',
    '4/12 and 3/12 respectively.',
    'B5.1.3.1.3',
  ],
];
const fraction = (s: Skill) =>
  s.subject === 'Mathematics' && /fraction/i.test(s.sub_strand + ' ' + s.objective);
export function pathway(s: Skill) {
  const steps: { label: string; prompt: string; key: string; skill?: Skill }[] = [];
  if (fraction(s) && Number(s.level.slice(1)) >= 6) {
    for (const [label, prompt, key, code] of fractions)
      steps.push({
        label,
        prompt,
        key,
        skill: skills.find((t) => t.subject === s.subject && t.code === code),
      });
  }
  const unit = unitFor.get(s.id);
  if (unit)
    steps.push({
      label: unit.prior,
      prompt:
        'Ask for a short demonstration of ' +
        unit.prior +
        '. Change the example and ask why it works.',
      key:
        'Look for an independent demonstration, then check for this misunderstanding — ' +
        unit.error +
        '.',
    });
  const seen = new Set([s.id]);
  let next = prerequisite(s);
  while (next && steps.length < 6 && !seen.has(next.skill.id)) {
    const prior: Skill = next.skill;
    seen.add(prior.id);
    const q = prior.items[0];
    if (q && !steps.some((t) => t.skill?.id === prior.id))
      steps.push({
        label: (next.linked ? 'Suggested sequence' : 'Earlier topic') + ' · ' + prior.code,
        prompt:
          'Ask for a fresh example of ' +
          (prior.objective || prior.sub_strand) +
          '. Change one detail and ask the learner to repeat it independently.',
        key: prior.spec?.misconceptions?.[0]
          ? 'Check for this error — ' + prior.spec.misconceptions[0]
          : 'Look for correct reasoning on both examples without prompting.',
        skill: prior,
      });
    next = prerequisite(prior);
  }
  return steps;
}
export function strategies(s: Skill) {
  const topic = s.objective || s.sub_strand;
  const language = /language|french|arabic/i.test(s.subject);
  const unit = unitFor.get(s.id);
  const f = fraction(s);
  const examples: Record<Method, [string, string, string]> = {
    'Explain aloud': [
      'Voice only',
      'No cost',
      f
        ? 'Ask two pupils to describe a half and two quarters of the same whole. Have them explain why these are equal.'
        : language
          ? 'Tell a two-sentence story. Model the target language from the objective. A partner repeats it in a different story and explains the change.'
          : (unit?.method ??
              'Model one example aloud. Make one deliberate error and ask a partner to locate it.') +
            ' Ask for a fresh example without hints.',
    ],
    'Build and compare': [
      'Household objects',
      'Reuse',
      f
        ? 'Arrange 12 large counters. Separate half, then a third of the same set. Count each group and express both in twelfths.'
        : language
          ? 'Choose three familiar objects. Model a phrase about the first. Ask learners to use the target language to describe or compare the other two.'
          : 'Choose two familiar objects to represent contrasting examples. Model one, swap the objects, and ask the learner to explain which features matter.',
    ],
    'Draw and show': [
      'Paper',
      'Low cost',
      f
        ? 'Take two identical strips and fold one into halves, the other into quarters. Align the edges and shade matching lengths. Repeat with thirds and sixths.'
        : language
          ? 'Sketch three scenes. Model the target in the first caption. Have learners tell or write the next two captions, then explain one choice.'
          : 'Sketch the steps of a worked example in three boxes. Cover the middle box. Invite a learner to reconstruct it and explain what would change if a step were skipped.',
    ],
  };
  return (Object.keys(examples) as Method[]).map((method) => {
    const [material, cost, demo] = examples[method];
    return { method, material, cost, demo, topic };
  });
}
export function effectiveness(plans: Intervention[], skill: string, method: Method) {
  const sample = plans.filter(
    (p) => p.document.skillId === skill && p.document.review?.method === method,
  );
  return {
    retest: impact(sample, 'reassessment'),
    later: impact(sample, 'retention'),
    feedback: sample.flatMap((p) =>
      [p.document.reassessment?.feedback, p.document.retention?.feedback].filter(Boolean),
    ),
  };
}
