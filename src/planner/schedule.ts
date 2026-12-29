import type { Skill } from '../recovery/content';
import type { Day, TwoDayNotes, WeeklyNotes } from './validation';

// Keep prior plans intact until a teacher edits and saves them.
export function weekly(notes: TwoDayNotes | WeeklyNotes): WeeklyNotes {
  if ('days' in notes) return notes;
  const {
    objective,
    materials,
    topic,
    focus,
    performance,
    competencies,
    keywords,
    objectives,
    firstFocus,
    starter,
    teaching,
    plenary,
    board,
    support,
    core,
    extension,
  } = notes;
  return {
    objective,
    materials,
    topic,
    focus,
    performance,
    competencies,
    keywords,
    objectives,
    days: [
      { focus: firstFocus, starter, teaching, plenary, board, support, core, extension },
      {
        focus: notes.secondFocus,
        starter: notes.secondStarter,
        teaching: notes.secondTeaching,
        plenary: notes.secondPlenary,
        board: notes.secondBoard,
        support: notes.secondSupport,
        core: notes.secondCore,
        extension: notes.secondExtension,
      },
    ],
  };
}

function single(week: WeeklyNotes, typing: boolean): Day {
  const [intro, final] = week.days;
  const first = intro.teaching.split('\n\n');
  const last = final.teaching.split('\n\n');
  return {
    focus: week.focus,
    starter: intro.starter,
    teaching: (typing
      ? [first[0], first[2] + '\n' + first[3], last[1], last[2], last[3], last[5]]
      : [first[0], first[1], first[3], first[4], last[1], last[5]]
    ).join('\n\n'),
    plenary: final.plenary,
    board: [intro.board, final.board].join('\n\n'),
    support: intro.support + ' ' + final.support,
    core: typing ? final.core : intro.core,
    extension: final.extension,
  };
}

// Each extra period practises a different part of the indicator before the final independent task.
function practice(week: WeeklyNotes, skill: Skill, stage: number, typing: boolean): Day {
  const [intro, final] = week.days;
  const language = /language|french|arabic/i.test(skill.subject);
  const cue = typing
    ? [
        'A S D F G H J K L and semicolon',
        'dad, ask, glad, hall',
        'My school, Good morning, I love Ghana',
      ][stage]
    : week.keywords;
  const target = typing
    ? [
        'Find the home keys by touch',
        'Type words and repair errors',
        'Build and check short phrases',
      ][stage]
    : ['Guided practice', 'Finding and correcting mistakes', 'Applying the skill in a new context'][
        stage
      ] +
      ' · ' +
      week.focus;
  const example = typing
    ? [
        'Start on F and J. Reach for G with the left index finger and H with the right. Return to F and J after each reach.',
        'Type glad. Add an extra d by mistake. Press Backspace once. Check all four letters and return your fingers to the home row.',
        'Type My school. Hold Shift for M, press the Spacebar once after My and use Enter to start the next line.',
      ][stage]
    : stage === 0
      ? intro.board.split('\n\n').slice(0, 2).join('\n')
      : final.board.split('\n\n')[0];
  const scenario = typing
    ? [
        'Call F, G, J and H in a different order. Ask one learner to tap each key on a paper keyboard while a partner watches the index fingers.',
        'Compare hall, hal and haal. Point to the first different letter in each attempt and correct it. Type fall and tall next.',
        'Make labels for our class display. Give each pair a card showing a place in school. Type a two-word label, then exchange labels for checking.',
      ][stage]
    : language
      ? [
          'Read the model twice. Mark the words or sounds that demonstrate the skill. Build a parallel example from word cards, rehearse it aloud and let a partner check its meaning.',
          'Change one word, sound or punctuation mark in the model. Read both versions aloud. Decide which fits the intended meaning and explain why.',
          'Prepare a short dialogue or notice for a school event. Demonstrate the target language twice. Ask a partner to identify the expressions and explain their effect.',
        ][stage]
      : [intro.support, intro.extension, final.extension][stage];
  const fault = typing
    ? [
        'the index fingers stay on G and H',
        'a repeated letter changes the spelling',
        'two words run together',
      ][stage]
    : (skill.spec?.misconceptions?.[stage] || skill.spec?.misconceptions?.[0])
        ?.trim()
        .replace(/[.?!]+$/, '') ||
      'a response gives a result without showing the step that supports it';
  const aim = typing ? target : week.objective;
  const challenge = [
    'Rebuild the model without the last step. Ask your partner to supply the missing part and explain how it fits.',
    'Make two versions that differ in one important detail. Ask a partner to find the error without a hint and justify a repair.',
    'Create a fresh example for a younger class. Choose a way to demonstrate it, then check whether a classmate can follow it without help.',
  ][stage];
  const product = [
    'a labelled example',
    'a corrected example with the change marked',
    'an original example for a new audience',
  ][stage];
  const check = [
    'the steps are in the right order',
    'the correction fixes the error and preserves the correct parts',
    'the new example meets the original goal',
  ][stage];
  return {
    focus: target,
    starter: `Recall and predict
Write these clues on the board — ${cue}. Ask each learner to connect one clue to the lesson goal. Let partners compare ideas before revealing the model.

Expected response
${example}

Today’s challenge
Ask how the class could check that ${check}. Invite two different suggestions and record them for the final check.`,
    teaching: `Set the goal
${aim}
Show learners what they will produce today — ${product}. Agree how a partner will recognise success.

Think aloud
${example}
Pause before the final decision and ask what evidence is still needed. Let one learner demonstrate the next step.

Guided investigation
${scenario}
Work through the first attempt together. Repeat with roles reversed and remove one prompt.

Test a common mistake
Consider this common mistake — ${fault}. Ask which part needs changing and which should stay. Let a volunteer repair the example and repeat the check.

Partner workshop
${challenge} Give feedback by pointing to one successful detail and one part to improve. Allow time for a second attempt.

Individual assessment
Collect ${product} from each learner. Check that ${check}. Ask learners to mark their evidence. Record whether they succeeded independently, with a cue or after a demonstration.`,
    plenary: `Oral review
1. Which clue guided your first decision?
2. What mistake did the class investigate?
3. What makes the final attempt successful?

Expected answers
1. Accept a relevant clue from ${cue}.
2. Look for this error — ${fault}.
3. Check that ${check}.

Teacher reflection
Compare the first and final attempts. Choose one difficult step to revisit with a small group.

Exit ticket
Show ${product}. Point out the strongest evidence that it meets the goal.

Homework
${challenge}`,
    board: `${target}\n${example}\n\nWatch for this error — ${fault}.\nCheck that ${check}.\n\nPractice\n${scenario}`,
    support:
      'Work beside a partner with the example visible. ' +
      scenario +
      ' Pause after each step for a check.',
    core: 'Prepare ' + product + ' independently. Explain how you know that ' + check + '.',
    extension: challenge,
  };
}

export function scheduleNotes(skill: Skill, notes: TwoDayNotes, count: number): WeeklyNotes {
  if (!Number.isInteger(count) || count < 1 || count > 5)
    throw Error('Choose between 1 and 5 periods.');
  const week = weekly(notes);
  const typing = skill.subject === 'Computing' && skill.code === 'B4.1.1.1.4';
  if (count === 1) return { ...week, days: [single(week, typing)] };
  const [first, last] = week.days;
  const extra = Array.from({ length: count - 2 }, (_, i) => practice(week, skill, i, typing));
  return { ...week, days: [first, ...extra, last] };
}
