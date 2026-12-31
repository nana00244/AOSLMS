import { skillById, type Skill } from '../recovery/content';
import { readTopic } from './topicId';
import type { WeeklyNotes, Reading, Visual } from './validation';
import type { Question } from './types';

export function planSkill(id: string, subject: string): Skill | undefined {
  const custom = readTopic(id);
  if (!custom) return skillById.get(id);
  const { level, topic } = custom;
  return {
    id,
    level,
    subject,
    code: 'Teacher topic',
    strand: 'Teacher-selected topics',
    sub_strand: topic,
    content_standard: 'Teacher-defined · ' + topic,
    objective: topic,
    items: [],
    paperOnly: true,
  };
}

export function topicQuestions(s: Skill, reading?: Reading): Question[] {
  return [
    {
      id: s.id,
      prompt:
        reading?.question ||
        'Explain ' +
          s.sub_strand +
          ' using an example from the lesson. Which detail supports your explanation?',
      options: [],
      answer:
        reading?.answer ||
        'Accept an accurate description of ' +
          s.sub_strand +
          ' and a relevant example with a clear connection.',
      rubric: [
        { description: 'Gives an accurate explanation', marks: 1 },
        { description: 'Supports it with a relevant detail', marks: 1 },
      ],
    },
  ];
}

export function topicNotes(
  s: Skill,
  count: number,
  visual: Visual,
  reading?: Reading,
): WeeklyNotes {
  const topic = s.sub_strand;
  const objective = 'Explain ' + topic + ' and demonstrate it using a concrete example.';
  const question = reading?.question || 'What does ' + topic + ' mean in an everyday situation?';
  const model =
    reading?.example ||
    'Draw a familiar situation involving ' +
      topic +
      '. Label the parts you can observe and mark one question that needs evidence.';
  const explanation =
    reading?.explanation ||
    'Use a class text or a demonstration to introduce ' +
      topic +
      '. Record an observation, an explanation and the evidence that connects them.';
  const task =
    reading?.activity ||
    'Work in pairs to make a labelled example of ' +
      topic +
      '. Exchange drawings and check the labels against the class text.';
  const answer =
    reading?.answer ||
    'An accurate description of ' +
      topic +
      ' with a relevant example and a supporting observation.';
  const stages = ['Explore', 'Demonstrate', 'Compare', 'Apply', 'Evaluate'];
  const challenges = [
    task,
    'Reconstruct the example without the labels. Add the missing labels and explain how each helps us understand ' +
      topic +
      '.',
    'Compare the class example with a different case. Show one similarity and one difference in a two-column table. Which detail matters most for ' +
      topic +
      '?',
    'Design an example of ' +
      topic +
      ' for a younger class. Let a partner try it and use their feedback to correct one part.',
    'Check an explanation of ' +
      topic +
      ' against the lesson source. Identify one accurate claim, one missing detail and a way to verify it.',
  ];
  return {
    topic,
    focus: objective,
    objective,
    performance:
      'Give an accurate explanation of ' +
      topic +
      ', support it with evidence and apply it in another situation.',
    materials:
      'Board, paper, pencils, teaching illustration and a reading or demonstration about ' +
      topic +
      '.',
    objectives: [
      objective,
      'Use evidence from the example to justify a conclusion.',
      'Identify and correct one misunderstanding about ' + topic + '.',
    ].join('\n'),
    keywords: reading?.keywords.join(', ') || topic,
    competencies: 'Critical Thinking and Problem Solving, Communication and Collaboration',
    days: Array.from({ length: count }, (_, i) => ({
      focus: stages[i] + ' · ' + topic,
      starter:
        (i
          ? 'Retrieval\nRecall the previous demonstration of '
          : 'Prediction\nWhat do you already know about ') +
        topic +
        '? Ask pairs to sketch one idea before showing the illustration.',
      teaching: [
        'Introduce the idea\n' + explanation,
        'Model the example\n' + model,
        'Guided investigation\n' + challenges[i],
        'Check understanding\n' +
          question +
          ' Ask each pair to support its response with evidence.',
        'Compare responses\n' +
          answer +
          ' Discuss where the reasoning differs and ask learners to revise one detail.',
        'Independent work\nRecord a labelled explanation of ' +
          topic +
          ' and justify one choice without referring to the board.',
      ].join('\n\n'),
      plenary:
        'Exit ticket\n' +
        question +
        '\n\nTeacher check\n' +
        answer +
        '\n\nHomework\nFind or sketch another example of ' +
        topic +
        ' and explain how it differs from today’s demonstration.',
      board: [topic, explanation, model, question, answer].join('\n\n'),
      support:
        'Break the demonstration into short steps. Provide the words ' +
        (reading?.keywords.join(', ') || topic) +
        ' on cards to support an oral explanation.',
      core: challenges[i],
      extension:
        'Create a counterexample and explain which feature prevents it from illustrating ' +
        topic +
        '.',
      example: { task: question, method: model, answer, practice: challenges[i] },
      visual:
        i === 0 && !['Concept map', 'Timeline', 'Story sequence'].includes(visual.kind)
          ? visual
          : reading?.keywords.length
            ? {
                kind: 'Concept map' as const,
                caption: 'Use each branch to explain a connection with ' + topic + '.',
                terms: [topic, ...reading.keywords].join(', '),
              }
            : {
                kind: 'Worked steps' as const,
                terms: topic,
                caption: 'Trace the question, evidence and explanation for ' + topic + '.',
              },
    })),
  };
}
