import type { NaccaIndicator, NaccaQuestion } from '../nacca/types.ts';
import curriculum from './jhsIndicatorsBank.json' with { type: 'json' };
import { indicatorLessonId } from './indicatorLessonId.ts';

export const commonCoreIndicators: NaccaIndicator[] = [];
export const commonCoreQuestions: NaccaQuestion[] = [];

function activity(subject: string, code: string, objective: string) {
  const strand = code.split('.')[1];
  if (subject === 'French') {
    return [
      '',
      'Have a partner read two examples without showing you the text. Reply in French, then swap roles.',
      'Use two expressions in a four-turn exchange. Change the speaker and repeat it.',
      'Read the examples aloud, then explain in English which words reveal the meaning.',
      'Use two expressions in your own note. Check accents and agreement before reading it back.',
    ][Number(code.split('.').at(-1))];
  }
  if (subject === 'Arabic') {
    return [
      '',
      'Ask a partner to read the examples in a new order. Repeat what you hear and explain two clues.',
      'Say each example aloud. Use two in a short exchange and ask a partner to check your pronunciation.',
      'Read from right to left. Cover the meanings, read again and identify the letters or words that helped you.',
      'Write a new example from right to left. Check letter joins, dots and vowel marks against the model.',
    ][Number(strand)];
  }
  if (subject === 'Ghanaian Language')
    return 'Give two examples in the Ghanaian language you study. Check local spelling, tone and usage with a fluent speaker.';
  if (subject === 'Mathematics')
    return 'Show your working for one example. Change a value or condition and check the new result by a second method.';
  if (subject === 'Physical Education and Health') {
    if (/injur|first aid/i.test(objective))
      return 'Study a fictional incident with your teacher. Identify a hazard, explain how to stop further harm and state when to get help from a trained adult.';
    if (/wrestl|martial|archery/i.test(objective))
      return 'Observe a teacher-approved example. Identify a safety rule and explain how the group should respond to a stop signal. Discuss the movements without contact or equipment.';
    if (/diet|water|nutri|food/i.test(objective))
      return 'Compare two choices for a fictional pupil on a sports day. Give a reason for each choice using the lesson.';
    return 'With a teacher, plan a movement activity. Explain how you would adapt it for different abilities and check that the space is safe.';
  }
  if (subject === 'Career Technology' && /workshop|tools|cook|injur/i.test(objective))
    return 'Plan a supervised demonstration with your teacher. Identify one risk and explain how to keep the group safe.';
  if (subject === 'Creative Arts and Design' || subject === 'Career Technology')
    return 'Sketch or rehearse your own version. Ask a partner for feedback and explain one change you would make.';
  if (subject === 'Computing')
    return 'Use sample data or a labelled sketch. Walk a partner through your choices and show how to check the result.';
  if (subject === 'English Language' && /listen/i.test(objective))
    return 'Ask a partner to read a short passage aloud twice. Report two details you heard and explain how they support your interpretation.';
  if (subject === 'English Language')
    return 'Create a short example for a school audience. Explain two language choices and improve one after feedback.';
  if (subject === 'Science')
    return 'Draw a labelled model or comparison table. Use it to make a prediction and explain what evidence would support it.';
  if (subject === 'Social Studies' && strand === '6')
    return 'Place two events on a timeline. Use a source to check the dates and explain how one event affected the next.';
  return 'Give a local example and compare it with a different viewpoint. Explain what evidence supports your conclusion.';
}

for (const { subject, strands, topics } of curriculum) {
  for (const { guide, examples, indicators, context } of topics) {
    const clues = examples.map(([clue]) => clue);
    const values = examples.map(([, value]) => value);
    const matches = examples.map(([clue, value]) => `${clue} → ${value}`);
    for (const [focus, row] of indicators.entries()) {
      const { code, title, objective, page } = row;
      const level = code.slice(0, 2);
      const strand = strands[Number(code.split('.')[1]) - 1];
      const task = activity(subject, code, objective);
      const id = indicatorLessonId(subject, code);
      const details = { subject, level, strand, sub_strand: title, objective };
      const next = (focus + 1) % 4;
      const last = (focus + 3) % 4;
      commonCoreIndicators.push({
        ...details,
        code,
        content_standard: code.slice(0, code.lastIndexOf('.')),
        source_page: page,
        sourceNotes: [
          context && !guide.includes(context) ? `${guide} ${context}` : guide,
          ...matches.slice(focus),
          ...matches.slice(0, focus),
          task,
          ...('printedCode' in row ? [`Printed as ${row.printedCode} on PDF page ${page}.`] : []),
        ],
      });
      const base = { ...details, indicator_code: code, hints: [], skill_tag: title };
      // Keep options stable across devices and independent of the order of other lessons.
      function check(n: number, prompt: string, choices: string[], correct: number, why: string) {
        const questionId = id + '-q' + n;
        const order = [0, 1, 2, 3];
        let seed = 0;
        for (const char of questionId) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
        for (let i = 3; i > 0; i--) {
          const j = seed % (i + 1);
          [order[i], order[j]] = [order[j], order[i]];
          seed = Math.floor(seed / (i + 1));
        }
        commonCoreQuestions.push({
          ...base,
          id: questionId,
          type: 'mcq',
          difficulty: n < 3 ? 1 : 2,
          stem: `${subject} · ${context ? context + ' ' : ''}${prompt}`,
          options: order.map((i) => choices[i]),
          answer: order.indexOf(correct),
          explanation: `${why}. ${guide}`,
        });
      }
      check(1, `What matches “${clues[focus]}”?`, values, focus, matches[focus]);
      check(2, `Which example fits “${values[next]}”?`, clues, next, matches[next]);
      const other = (focus + 2) % 4;
      check(
        3,
        `Which two answers go with “${clues[other]}” and “${clues[focus]}”, in that order?`,
        // Require both matches. Each correct half also occurs in a distractor.
        values.map((_, i) => {
          const left = i === other || i === last ? other : last;
          const right = i === other || i === focus ? focus : next;
          return `${values[left]} • ${values[right]}`;
        }),
        other,
        matches[other] + ' and ' + matches[focus],
      );
      check(
        4,
        `A classmate linked “${clues[last]}” to “${values[focus]}”. Which pair corrects the second part?`,
        values.map((value) => clues[last] + ' → ' + value),
        last,
        matches[last],
      );
      commonCoreQuestions.push({
        ...base,
        id: id + '-task',
        difficulty: 3,
        type:
          (subject === 'Arabic' && Number(code.split('.')[1]) <= 2) ||
          /listen|speak|\boral|recit|conversation|pronounc/i.test(title + ' ' + objective)
            ? 'oral'
            : /demonstrat|sketch|rehearse|walk a partner|movement activity/i.test(task)
              ? 'practical'
              : 'written',
        stem: `${title} · ${objective} ${task}`,
        rubric: {
          criteria: [
            { description: objective, marks: 2 },
            { description: task, marks: 2 },
          ],
        },
      });
    }
  }
}
