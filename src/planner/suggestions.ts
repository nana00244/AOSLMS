import type { Student } from '../data';
import type { HubAttempt } from '../learningHub/types';
import { answerKey, prerequisite, skillById, type Skill } from '../recovery/content';
import { band, latestEvidence } from '../recovery/model';
import type { PlanRecord } from '../studyApi';
import type { Notes } from './types';

export interface Priority {
  skill: Skill;
  checked: number;
  struggling: number;
  percent: number;
  latest: string;
}

/** Use the Learning Recovery "Reteach" band (rounded result below 50%).
 * Each checked learner contributes once, irrespective of task length or retakes.
 * The caller selects the class. No evidence means no recommendation.
 */
export function reteaching(
  students: Student[],
  subject: string,
  attempts: HubAttempt[],
  plans: PlanRecord[],
): Priority[] {
  const active = students.filter((s) => s.status === 'Active');
  const classes = new Map(active.map((s) => [s.id, s.classId]));
  const current = plans.filter((p) => classes.get(p.studentId) === p.classId);
  const latest = latestEvidence(active, subject, attempts, current);
  const rows = new Map<string, Priority>();
  for (const e of latest.values()) {
    const skill = skillById.get(e.skillId);
    if (!skill) continue;
    const row = rows.get(e.skillId) ?? { skill, checked: 0, struggling: 0, percent: 0, latest: '' };
    row.checked++;
    if (band(e) === 'Reteach') row.struggling++;
    row.percent += (100 * e.correct) / e.total;
    if (e.date > row.latest) row.latest = e.date;
    rows.set(e.skillId, row);
  }
  return [...rows.values()]
    .filter((row) => row.struggling > 0)
    .map((row) => ({ ...row, percent: Math.round(row.percent / row.checked) }))
    .sort(
      (a, b) =>
        b.struggling - a.struggling ||
        a.percent - b.percent ||
        b.latest.localeCompare(a.latest) ||
        a.skill.id.localeCompare(b.skill.id),
    );
}

type Activities = Pick<Notes, 'materials' | 'support' | 'core' | 'extension'>;

function activities(skill: Skill): Activities {
  const topic = skill.strand + ' ' + skill.sub_strand;
  switch (skill.subject) {
    case 'Mathematics':
      if (/money|discount|interest/i.test(topic))
        return {
          materials: 'Handwritten price tags in cedis and pesewas, paper tokens and a notebook.',
          support:
            'Read one price aloud and build the amount with tokens. Label the starting amount and the change in value.',
          core: 'Set up a class shop. Apply the method from the worked example to a purchase and record the steps on a receipt. Swap receipts and check.',
          extension:
            'Change one price or rate. Predict how the final amount will change, calculate it and explain any difference from the prediction.',
        };
      if (/fraction|decimal|percent|\bratios?\b|proportion/i.test(topic))
        return {
          materials: 'Equal strips cut from used paper, pencils and a hand-drawn number line.',
          support:
            'Mark one whole. Fold two equal strips into different numbers of equal parts. Shade the quantities and line up both strips at zero.',
          core: 'Represent a fresh problem on a strip or number line. Write the matching calculation and explain what counts as one whole.',
          extension:
            'Change the size of the whole. Ask a partner which quantities change and which relationships stay the same. Justify with a diagram.',
        };
      if (/\b(time|clock)\b/i.test(skill.objective ?? ''))
        return {
          materials: 'A paper clock with movable hands and a copy of the school timetable.',
          support:
            'Set the hands to the start of the school day. Read the hour and then the minutes together.',
          core: 'Use two events on the timetable to show their times on the clock. Draw a timeline and count the interval between events.',
          extension:
            'Move an event across the hour while keeping its duration. Explain how you worked out the new end time.',
        };
      if (/geometr|measurement|shape|position/i.test(topic))
        return {
          materials:
            'String, ruler, folded paper, cardboard outlines and objects in the classroom.',
          support:
            'Trace one object. Mark the feature being compared and follow its outline with a finger before naming or measuring it.',
          core: 'Choose two classroom objects. Draw and label each, compare the relevant features and explain how you checked.',
          extension:
            'Design a different example that has the same target property. Ask a partner to verify it and give a reason.',
        };
      if (/average|\b(mean|mode|median)\b/i.test(skill.sub_strand + ' ' + skill.objective))
        return {
          materials: 'Five number cards marked 2, 3, 3, 4 and 8, counters and a board.',
          support:
            'Arrange the cards in order. Point to the middle value and then the value repeated most often.',
          core: 'Represent the five values with counters. Redistribute the counters into five equal piles and compare the mean with the median and mode.',
          extension:
            'Replace 8 with 18. Predict which averages will change and justify a useful choice of average for this set.',
        };
      if (/data|chance|probability/i.test(topic))
        return {
          materials: 'Two colours of counters, a cloth bag and a tally grid drawn on the board.',
          support:
            'Sort counters by colour and mark one tally for each. Check that the tallies account for the full set.',
          core: 'Draw a counter, replace it and repeat. Record ten outcomes. Use the results to answer a question about the data and explain what the count represents.',
          extension:
            'Compare two groups’ records. Explain why they can differ and what further observations would help.',
        };
      if (/algebra|equation|pattern|inequal/i.test(topic))
        return {
          materials: 'Number cards, counters and folded cards to cover missing values.',
          support:
            'Build one example with counters or number cards. Cover one value and ask what information is still known.',
          core: 'Work through a similar example in pairs. Write the rule in words and check it with two different values.',
          extension:
            'Propose a value that makes the rule hold and another that breaks it. Ask a partner to test both and explain the difference.',
        };
      return {
        materials: 'Bottle tops, bundles of ten sticks, number cards and a chalkboard.',
        support:
          'Model a smaller example with counters. Point to each group and match it to the number written on the board.',
        core: 'Solve a similar problem in pairs. One learner draws the quantities while the other records the numbers. Swap and check.',
        extension:
          'Set a problem about goods at a local market. Exchange problems, solve independently and verify the result another way.',
      };
    case 'English Language':
      if (/handwriting|penmanship/i.test(topic))
        return {
          materials: 'Ruled paper, a pencil and a short model sentence on the board.',
          support:
            'Trace a large model letter in the air, then copy a short word using the line as a guide.',
          core: 'Copy the model sentence. Swap books and check letter shapes, alignment and spaces between words.',
          extension:
            'Write two original sentences and ask a partner to read them aloud. Improve any letter or gap that caused confusion.',
        };
      if (/oral language|listening|speaking/i.test(topic))
        return {
          materials:
            'A familiar rhyme, a picture drawn on card and sentence starters on the board.',
          support:
            'Listen to one line, echo it with a partner and point to the matching picture or gesture.',
          core: 'Practise a short exchange using the target language. Take turns speaking and listening, then repeat one detail your partner said.',
          extension:
            'Adapt the exchange for a different audience. Perform both versions and explain one change in expression or word choice.',
        };
      if (/writing|grammar|convention/i.test(topic))
        return {
          materials: 'Word cards made from old cartons, sentence strips and exercise books.',
          support:
            'Build one example from word cards. Read it aloud together and point out the target feature.',
          core: 'Write a short example about school life. Exchange books, underline the target feature and give a reason for one edit.',
          extension:
            'Write a contrasting example. Explain how a change in wording, order or punctuation affects the reader.',
        };
      return {
        materials: 'A short familiar text copied onto the board, word cards and scrap paper.',
        support:
          'Read a short line together. Match the target sound, word or idea to a word card or drawing.',
        core: 'Read a second line with a partner. Point to the letters or words that support your response and explain the clue.',
        extension:
          'Find another example in a class reader and give a partner a clue to identify it. Compare the two examples.',
      };
    case 'Science':
      if (/personal hygiene|sanitation|disease/i.test(topic))
        return {
          materials: 'Picture cards of everyday routines, clean water, soap and a basin.',
          support:
            'Place pictures of a hygiene routine in order. Describe what happens at each step.',
          core: 'Choose a fictional school health scenario. Identify a risk, demonstrate a suitable preventive action and explain why it helps.',
          extension:
            'Design a short school announcement about the practice. Ask a partner to check whether it gives a clear action and reason.',
        };
      if (/atom|compound|periodic|bond|acid|chemical|cell|body systems|solar system/i.test(topic))
        return {
          materials:
            'Coloured paper circles, label cards and a reference diagram drawn on the board.',
          support:
            'Match labels to a completed diagram. Cover one label and use a visible clue to restore it.',
          core: 'Build or draw a labelled model of a second example. Explain to a partner what each part or symbol represents.',
          extension:
            'Introduce one deliberate error into a new diagram. Exchange diagrams, identify the error and justify the correction.',
        };
      return {
        materials:
          'Local observation sketches, paper labels and a two-column chart for predictions and observations.',
        support:
          'Point out one visible feature on a sketch. Match a label and describe it in your own words.',
        core: 'Compare two examples from the school surroundings or prepared pictures. Predict a difference, record the evidence and explain the result.',
        extension:
          'Suggest another explanation for the observation. Name one safe observation that could help distinguish between the explanations.',
      };
    case 'Computing':
      if (/programming|algorithm|database/i.test(topic))
        return {
          materials:
            'Small cards with fictional records, instruction strips and a hand-drawn grid.',
          support:
            'Match one example card to the column labels. Follow one instruction and show what changed.',
          core: 'In pairs, write steps for organising or finding a record. Exchange steps and follow them exactly, tracing each change on the grid.',
          extension:
            'Try a repeated value or missing entry. Identify which instruction needs revision and test the corrected version.',
        };
      if (/internet etiquette|online forms|electronic email|digital literacy/i.test(topic))
        return {
          materials:
            'A fictional message or blank paper form, coloured pencils and two example replies.',
          support:
            'Locate the sender, reader or information requested. Circle details that should be kept private.',
          core: 'Complete a paper example using invented details. In pairs, check the purpose, audience, wording and privacy of the response.',
          extension:
            'Change the intended audience. Revise the example and explain what information or wording you changed and why.',
        };
      return {
        materials:
          'A paper keyboard or screen, reusable labels and step cards. Use a shared device if available.',
        support: 'Place labels on a paper model and rehearse one action at a time with a partner.',
        core: 'One partner describes the task and the other demonstrates it on the paper model or device. Swap roles and check the outcome.',
        extension:
          'Change one action or decision. Predict the consequence, trace what happens and explain how to correct the mistake.',
      };
    case 'History':
      return {
        materials: 'A local map, a short account of the past and hand-drawn event cards.',
        support:
          'Sort two cards into earlier and later. Identify a person, place or event in the account.',
        core: 'Build a short timeline or annotated map in pairs. Explain how one detail in the account supports a claim.',
        extension:
          'Compare a second account. Identify one agreement or difference and ask a question that would help check the evidence.',
      };
    case 'Creative Arts':
      if (/performing/i.test(topic))
        return {
          materials: 'A cleared space, a familiar local rhythm and picture or gesture cards.',
          support:
            'Watch a short demonstration and echo one sound, gesture or expression at a comfortable pace.',
          core: 'Rehearse a short performance in groups. Give each learner a role and ask the audience to describe the idea communicated.',
          extension:
            'Change the tempo, movement or expression. Perform again and ask the audience how the meaning changed.',
        };
      return {
        materials: 'Reused cardboard, pencils, coloured paper scraps and a local design sample.',
        support: 'Point to one feature in the sample and practise reproducing it on scrap paper.',
        core: 'Sketch a design inspired by a local scene. Exchange work and explain how a chosen line, shape or colour communicates an idea.',
        extension:
          'Revise the design for a different purpose or audience. Compare both versions and explain one choice.',
      };
    case 'Religious and Moral Education':
      return {
        materials:
          'A fictional community story, picture cards and a chart for actions and reasons.',
        support:
          'Match a scene in the story to a picture card. Describe what the character does without disclosing personal beliefs.',
        core: 'Discuss the story in pairs. Connect one action or practice to the lesson objective and explain its significance respectfully.',
        extension:
          'Give two possible viewpoints on the story. Identify a shared value and a respectful way to discuss differences.',
      };
    default:
      return {
        materials: 'Chalkboard, scrap paper and an example from the local community.',
        support:
          'Break the example into steps. Practise the first step together before completing the next.',
        core: 'Adapt the example to a familiar setting. Exchange responses and explain the reasoning.',
        extension: 'Create a contrasting example and explain how it changes the conclusion.',
      };
  }
}

// Only curriculum material enters these editable drafts. Evidence stays in the teacher's private view.
export function draftNotes(skill: Skill): Notes {
  const objective = skill.objective?.trim() || skill.sub_strand;
  const prior = prerequisite(skill);
  const example = skill.items.at(-1);
  const cue = example?.misconception || skill.spec?.misconceptions?.[0];
  const teaching = ['Ask learners to think independently, then model one response aloud.'];
  if (example) {
    teaching.push(example.stem);
    if (example.options?.length)
      teaching.push(
        example.options.map((v, i) => String.fromCharCode(65 + i) + '. ' + v).join('   '),
      );
    teaching.push('Teacher guide — ' + answerKey(example));
    if (example.explanation) teaching.push(example.explanation);
  }
  if (cue) teaching.push('Ask learners to test this common misunderstanding — ' + cue);
  return {
    objective,
    ...activities(skill),
    starter: prior?.linked
      ? 'Recall ' +
        prior.skill.code +
        ' together. ' +
        (prior.skill.objective || prior.skill.sub_strand) +
        ' Ask a pair to demonstrate one example and explain how it connects to today’s lesson.'
      : 'Introduce the focus — ' +
        skill.sub_strand +
        '. Ask each pair to share a familiar example or a question. Collect two contrasting ideas on the board.',
    teaching: teaching.join('\n'),
    plenary:
      'Give a new example linked to ' +
      skill.code +
      '. Ask each learner to respond independently and explain one choice. Compare the response with the objective, note who needed a prompt and use the results to plan the next lesson.',
  };
}
