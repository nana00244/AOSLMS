import { hubLessons, jhsStudy } from '../learningHub/catalog';
import { questionIndicatorKey } from '../learningHub/questionBankFilters';
import { answerKey, prerequisite, type Skill } from '../recovery/content';
import { unitFor } from '../recovery/paper';
import { teachingExamples } from './paper';
import { typing } from './typing';
import type { TwoDayNotes } from './validation';

const lessons = new Map(hubLessons.map((l) => [l.id, l]));
const tidy = (s: string) => s.trim().replace(/[.?!]+$/, '');
const numbered = (s: string) => s.replace(/^(?:sub[- ]?)?strand\s*\d+\s*[:.]?\s*/i, '').trim();
const answer = (q: Skill['items'][number]) => answerKey(q).replace(/^[A-F]\. /, '');
function task(q: Skill['items'][number]) {
  return [
    q.stem.replace(/\n\n+/g, '\n'),
    q.options?.map((v, i) => String.fromCharCode(65 + i) + '. ' + v).join('   '),
  ]
    .filter(Boolean)
    .join('\n');
}

const workshops: Record<string, string> = {
  Mathematics:
    'Draw a second representation beside the calculation. Label each quantity and its unit. Check whether the result fits the drawing before comparing methods.',
  Science:
    'Draw two columns headed Prediction and Evidence. Sketch the example, label what can be observed and explain which part supports or changes the prediction.',
  Computing:
    'Draw the starting screen or device on paper. Take turns giving one instruction at a time and marking the change you expect. Compare the result with the model.',
  History:
    'Place the person, place or event on a class timeline. Add one detail supported by the account and one question the account leaves open.',
  'Social Studies':
    'Draw a simple map or cause-and-effect chart of the case. Label the people involved. Ask how a change in one condition could affect them.',
  'Religious and Moral Education':
    'Tell a short classroom story that illustrates the idea. Ask partners to explain a choice from two perspectives without asking anyone to state a personal belief.',
  'Creative Arts':
    'Make a quick sketch or rehearse a short performance. Show the class one choice of material, movement or sound that conveys the intended idea.',
  'Creative Arts and Design':
    'Prepare a first version and a variation for a different audience. Ask viewers to identify which change communicates the idea more clearly.',
  'Career Technology':
    'Sketch the materials and order the steps on cards. Ask a partner to check the sequence against the worked example before demonstrating on paper.',
  'Physical Education and Health':
    'Use a labelled drawing or a slow, teacher-led demonstration in a clear space. Ask an observer to identify the sequence and give one precise cue.',
};
const language =
  'Read or say the model twice. Have partners point to the target sounds, words or signs. Change one part, rehearse it and discuss the effect on meaning.';

function vocabulary(skill: Skill, objective: string, topic: string, result: string) {
  if (skill.subject === 'Computing' && /\bRAM\b/i.test(objective) && /\bROM\b/i.test(objective))
    return 'RAM, ROM, working memory, volatile, non-volatile, storage, startup instructions';
  if (skill.subject === 'Science' && /water cycle/i.test(objective))
    return 'evaporation, water vapour, condensation, precipitation, collection, infiltration';
  if (skill.subject === 'English Language' && skill.code === 'B4.4.14.1.1')
    return 'family, relationship, sister, brother, cousin, aunt, uncle';
  const words = (objective + ' ' + topic + ' ' + result).match(/[\p{L}][\p{L}\p{M}’-]{2,}/gu) ?? [];
  const skip =
    /^(?:and|the|for|from|with|that|their|are|using|use|identify|understand|explain|demonstrate|describe|show|different|apply|recognise|about|how|what|can|this|which|into|given|write|some|other|its|etc|examples?|including|them|through|such|appropriate|each|common|between|simple|make|learners|correct|basic|own|various|ways|knowledge|skills|read|relate|state|name|create|two|three|give|illustrate|discuss|select|perform|explore|find|class|distinguish|compare|types|ability|understanding|learn|develop|list|understand|more|than|where|when|any|our|your|they|have|has|will|being|shall|could|would|should|these|those|there|within|related|appropriate|order|ones|based|following|only|lesson|activities|differentiate|ask|whether|was|were|because|then|why|who|while|does|did|let|look|tell|first|last|question|answer|one|choose|choices?|clues?|matches|needs?|steps?|task|draw|solve|practice|here|also|called|says?|used|uses|refers|cannot|not|may|most|correctly|means)$/i;
  return (
    [...new Set(words.map((w) => w.toLowerCase()).filter((w) => !skip.test(w)))]
      .slice(0, 7)
      .join(', ') || topic
  );
}

// Use only the selected indicator and its teaching bank. Learner evidence is private.
export function developLesson(
  s: Skill,
  activity: Pick<TwoDayNotes, 'support' | 'core' | 'extension' | 'materials'>,
): TwoDayNotes {
  if (s.subject === 'Computing' && s.code === 'B4.1.1.1.4') return { ...typing };
  const objective = s.objective?.trim() || s.sub_strand;
  const topic = numbered(s.sub_strand) || s.strand;
  const unit = unitFor.get(s.id);
  const study = unit ? undefined : jhsStudy[questionIndicatorKey(s.subject, s.code)]?.introduction;
  const source = lessons.get(s.id)?.body;
  const body = source?.[0]?.startsWith('Curriculum indicator ') ? undefined : source;
  const [first, second] = teachingExamples(s);
  const final = s.items.at(-1)!;
  const prior = prerequisite(s);
  const recall = prior?.linked
    ? prior.skill.code + ' · ' + (prior.skill.objective || prior.skill.sub_strand)
    : unit?.prior || numbered(s.strand);
  const facts =
    s.sourceNotes?.filter((line) => !/^https?:|^The indicator prints/i.test(line)) ?? [];
  const concept =
    unit?.method || study?.teaching || body?.[0] || first.explanation || facts[0] || objective;
  const example =
    study?.worked ||
    body?.[1] ||
    (unit
      ? unit.cases[0][0] +
        ' → ' +
        unit.tasks.map((t, i) => t[0] + ' — ' + (unit.cases[0][i + 1] || t[1])).join('\n')
      : facts.slice(1, 5).join('\n'));
  const result = answer(first);
  const reason =
    first.explanation && first.explanation !== concept && !unit ? first.explanation : '';
  const model = example || s.spec?.skills?.find((x) => x.tag === 'apply')?.description || concept;
  const pairs = facts.filter((line) => line.includes('→'));
  const matching = pairs.length >= 2 && !second;
  const exercise = matching
    ? 'Match each example with its meaning.\n' +
      pairs.map((line) => line.split('→')[0].trim()).join(' • ') +
      '\n' +
      pairs
        .map((line) => line.split('→').slice(1).join('→').trim())
        .reverse()
        .join(' • ')
    : second
      ? task(second)
      : model;
  const solution = matching
    ? pairs.join('\n')
    : second
      ? [answer(second), !unit && second.explanation].filter(Boolean).join(' — ')
      : concept;
  const error = unit?.error || s.spec?.misconceptions?.[0] || first.misconception;
  const wrong = first.options?.find((v) => v !== result);
  const contrast = error
    ? 'Watch for this misunderstanding — ' + error
    : wrong
      ? 'Ask why “' + wrong + '” does not fit the question. Which detail rules it out?'
      : 'Cover a key detail in the model. What can we no longer tell for certain?';
  const workshop = workshops[s.subject] || language;
  const specific =
    s.spec?.skills
      ?.map((k) => k.description.trim())
      .filter(
        (t) =>
          t.length < 160 &&
          /^(Identify|Read|Match|Use |Write|Explain|Compare|Describe|Demonstrate|Distinguish|Recognise|Create|Select|Find|Calculate|Draw|Sort|Name|Classify|Represent|Construct)/.test(
            t,
          ) &&
          !/illustrated by|in the task|intended result/.test(t),
      )
      .slice(0, 2) ?? [];
  const keyWords = vocabulary(s, objective, topic, result);
  const goal = tidy(objective);
  const focus = goal.length < 180 ? goal : topic;
  const starterPrompt = task(first);
  const competency = /Computing/.test(s.subject)
    ? 'Digital Literacy'
    : /Arts/.test(s.subject)
      ? 'Creativity and Innovation'
      : /History|Social|Religious/.test(s.subject)
        ? 'Cultural Identity and Global Citizenship'
        : 'Personal Development and Leadership';
  return {
    ...activity,
    objective,
    topic,
    focus,
    firstFocus: focus,
    secondFocus: 'Independent practice · ' + focus,
    performance:
      'Learners can demonstrate the following independently — ' +
      goal +
      '. Look for an accurate response, a reason linked to the example and a successful check or correction.',
    competencies:
      'Communication and Collaboration, Critical Thinking and Problem Solving, ' + competency,
    keywords: keyWords,
    objectives: [
      goal + '.',
      ...specific,
      'Use the key vocabulary to explain the reasoning in the worked example.',
      ...(wrong && wrong.length < 90 && result.length < 90
        ? ['Explain why “' + result + '” fits the opening question better than “' + wrong + '”.']
        : []),
      ...(error && error.length < 160
        ? ['Recognise and correct this misunderstanding — ' + error]
        : []),
    ].join('\n'),
    starter: `Connect to prior learning
Step 1. Recall ${tidy(recall)}. Invite one pair to give an example and a second pair to add a detail. Record the two ideas without judging them yet.

Step 2. A question to investigate
${starterPrompt}
Allow silent thinking time. Ask partners to agree on an answer and point to the word, number or feature that helped.

Expected response
${result}
${reason || concept}

Step 3. Ask two pairs to compare their reasons. Mark the clue both pairs used and keep one unresolved question on the board. Introduce today’s goal in the learners’ own words.`,
    teaching: `Introduce the idea
Write the goal on the board. ${goal}. Ask what someone would have to show to meet it. Explain the following in short parts.
${concept}

Model the process
${model === concept ? starterPrompt : model}
Pause at the first decision. Ask what the class expects next. Trace the connection between the information given and the response. Have a learner repeat that step without looking.

Check understanding
Return to the starter. Ask which clue supports “${result}”. ${contrast} Let partners give a correction. Compare their reasoning with the model before moving on.

Guided activity
${activity.support} Work through the first attempt together. Ask one learner to demonstrate while a second describes the action. Swap roles and repeat without the teacher’s prompt.

Pair practice
${activity.core} Stop halfway. Ask each pair to point to the part that best shows today’s skill. Collect two responses and compare the methods, accepting accurate alternatives.

Individual check
${task(final)}
Teacher guide — ${answerKey(final)}
Ask learners to think independently before sharing. Check for an accurate answer and a reason. If either is missing, model just the first decision again.`,
    plenary: `Step 1. Oral revision
1. What was the main idea behind the starter?
2. What response did we reach?
3. Which detail helped you decide?

Expected answers
1. ${concept}
2. ${result}
3. Accept a clue that explains why the response fits. Ask the learner to point it out.

Step 2. Reflection
Ask one learner to demonstrate the most difficult step. Check whether the class can spot and repair a missing step. Note where to begin the next lesson.

Exit ticket · ${s.code}
Cover the worked solution. ${first.hints?.[0] || 'Revisit the opening question.'} Write or draw the response and point to the deciding detail. Check against “${result}”.

Homework
Find or sketch a second example. Bring one question about how it differs from the first.`,
    secondStarter: `Recall challenge
Step 1. Keep yesterday’s summary covered. Ask pairs to reconstruct the starter from the clue “${result}”. Have one learner give the question and the other justify the answer.

Expected response
${starterPrompt}
${reason || concept}

Step 2. Invite two learners to share their homework. Ask the class what both examples have in common. Reveal the summary and correct one missing detail.

Step 3. Introduce the next task. Ask learners to predict which part they can do without a prompt and what they will check first.`,
    secondTeaching: `Retrieve yesterday’s method
Ask learners to explain this principle in their own words.
${concept}
Invite a second learner to show the first step on the board. Ask the class to signal where an error could change the result.

A second example
${exercise}
Read the task aloud and mark the relevant details. Give everyone a first attempt before comparing with the model. ${second || matching ? 'Expected response — ' + solution : 'Cover the last part and ask learners to reconstruct it. Check the reasoning against the principle above.'}

Investigate a mistake
${contrast} Ask one group to present a plausible mistake and another to correct it. Have the first group test the correction against the example and say what changed.

Practical application
${workshop} Give each pair a turn as demonstrator and observer. Ask the observer to identify the exact step that supports the answer and one improvement.

Transfer the skill
${activity.extension} Exchange work. Check it for accuracy, a clear explanation and a way to verify the answer. Let the original pair revise one detail after feedback.

Independent assessment
${goal}. Give each learner a different example from those presented by the pairs. Collect an individual response without the board model. Award one check each for accuracy, relevant evidence and an independent check. Model the missed step again for anyone with fewer than two checks.`,
    secondPlenary: `Step 1. Oral questions
1. How did you approach today’s task?
2. What would a correct result look like?
3. How could you tell if an answer was wrong?

Expected responses
1. ${concept}
2. ${solution}
3. Demonstrate the check on a new example and name the change that would make it incorrect.

Step 2. Reflection
Ask learners which part they can now do independently. Compare this with the three checks. Set aside one anonymous example for the next starter.

Exit ticket
Use the Try it task in the worked example. Ask for an independent solution, then compare it with the reasoning shown.

Homework
Prepare a short question about ${topic} with an answer on the reverse. Include one clue that would help a classmate solve it.`,
    board: `${concept}

Worked example
${starterPrompt}
${result}
${reason}

Key words
${keyWords}`.trim(),
    secondBoard: `${example || exercise}

${(second || matching) && example ? exercise + '\n' : ''}${solution}

Check your work
${error ? 'Avoid this mistake — ' + error : 'Point to the evidence for each decision.'}
${body?.[2] || 'Demonstrate the method on a different example and compare the result.'}`,
    secondSupport:
      'Keep the worked example visible. Cover the response and give the first clue. ' +
      activity.support +
      ' Repeat with one prompt removed.',
    secondCore:
      'Work independently on the second example. ' +
      'Explain one difference from yesterday’s example.',
    secondExtension:
      'Create a new challenge on ' +
      topic +
      ' with one deliberate error. Exchange it with a partner. Give a corrected version and defend the change.',
  };
}
