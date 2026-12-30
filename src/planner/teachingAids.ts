import { answerKey, type Skill } from '../recovery/content';
import { teachingExamples } from './paper';
import type { Day, TeachingAid, Visual } from './validation';

type Example = NonNullable<Day['example']>;
type Chart = NonNullable<Visual['chart']>;
type Aid = { example: Example; map?: string } & (
  { chart: Chart; caption: string } | { chart?: undefined }
);

function graphExample(skill: Skill, period: number): Aid | undefined {
  const goal = skill.objective || skill.sub_strand;
  if (skill.subject !== 'Mathematics') return;
  const double = /double bar/i.test(goal);
  const bars = /bar (chart|graph)|many-to-one correspondence/i.test(goal);
  const pie = /pie (chart|graph)/i.test(goal);
  const line = /line (chart|graph)/i.test(goal);
  const mean = /\bmean\b/i.test(goal) && /median|data|average|calculate|mode/i.test(goal);
  if (!bars && !pie && !line && !mean) return;
  const n = 2 + period;
  if (mean) {
    const books = [n, n + 2, n + 2, n + 4, n + 7];
    return {
      chart: {
        type: 'Bar',
        title: 'Books read in one week',
        series: ['Books'],
        rows: books.map((value, i) => ({
          name: ['Ama', 'Kofi', 'Esi', 'Yaw', 'Kojo'][i],
          values: [value],
        })),
      },
      example: {
        task:
          'Five readers finished ' +
          books.join(', ') +
          ' books. If we shared the total equally, how many books would each reader have?',
        method:
          'Add the five counts to get ' +
          (5 * n + 15) +
          '. Divide by the number of readers, including those with the same count.',
        answer:
          5 * n +
          15 +
          ' ÷ 5 = ' +
          (n + 3) +
          ' books per reader. The middle value and the most frequent value are both ' +
          (n + 2) +
          '.',
        practice:
          'Kojo reads five more books. Recalculate the mean and median. The mean rises to ' +
          (n + 4) +
          ' and the median stays at ' +
          (n + 2) +
          '.',
      },
      caption: 'Why is the mean above the middle bar? Point to the reader whose count pulls it up.',
    };
  }
  if (pie && (!bars || period % 3 === 1)) {
    return {
      chart: {
        type: 'Pie',
        title: 'How learners travel to school',
        series: ['Learners'],
        rows: [
          { name: 'Walk', values: [4 * n] },
          { name: 'Bus', values: [3 * n] },
          { name: 'Bicycle', values: [n] },
        ],
      },
      example: {
        task:
          'Of ' +
          8 * n +
          ' learners, ' +
          3 * n +
          ' travel by bus. What angle should represent the bus group?',
        method:
          'Draw one circle for all ' +
          8 * n +
          ' learners. The bus group accounts for ' +
          3 * n +
          '/' +
          8 * n +
          ' = 3/8 of a turn. Divide 360° by eight, then multiply by three.',
        answer: '3 × 45° = 135°. Walking takes half a turn (180°) and cycling takes 45°.',
        practice: 'Check the sectors together. 180° + 135° + 45° must make a full 360° turn.',
      },
      caption: 'Trace the three sectors and compare the size of the bus sector with half a turn.',
    };
  }
  if (line && (!bars || period % 3 === 2)) {
    return {
      chart: {
        type: 'Line',
        title: 'Water collected in a rain gauge',
        series: ['Millimetres'],
        rows: ['Mon', 'Tue', 'Wed', 'Thu'].map((name, i) => ({
          name,
          values: [n + [0, 4, 2, 8][i]],
        })),
      },
      example: {
        task: 'A class empties its rain gauge each morning. Between which two readings did the daily amount increase most?',
        method:
          'Read the heights from left to right. Compare neighbours by subtracting the earlier reading from the later one. The changes are +4, −2 and +6 mm.',
        answer:
          'Wednesday to Thursday. The reading increased from ' +
          (n + 2) +
          ' mm to ' +
          (n + 8) +
          ' mm.',
        practice:
          'How much rain fell over all four days? Add the four readings to check for ' +
          (4 * n + 14) +
          ' mm.',
      },
      caption: 'Find the falling segment. Explain how it represents a smaller daily amount.',
    };
  }
  const a = 2 * n,
    b = a + 4;
  return {
    chart: {
      type: 'Bar',
      title: 'Library loans by subject',
      series: double ? ['Monday', 'Tuesday'] : ['Books'],
      rows: ['English', 'Science', 'Maths'].map((name, i) => ({
        name,
        values: double ? [[a, b, a + 2][i], [b, a, a + 4][i]] : [[a, b, a + 2][i]],
      })),
    },
    example: {
      task: double
        ? 'Which subject gained the most loans from Monday to Tuesday?'
        : 'How many more Science books than English books were borrowed?',
      method: double
        ? 'Use the key to match each day to a bar. Compare the two heights for each subject. English rises by 4, Science falls by 4 and Maths rises by 2.'
        : 'Read both bars from the zero line. Use the labelled scale to read the number of books. Science reaches ' +
          b +
          ' and English reaches ' +
          a +
          '.',
      answer: double
        ? 'English gained the most, from ' + a + ' to ' + b + ' loans.'
        : b + ' − ' + a + ' = 4 more Science books.',
      practice: double
        ? 'Add both days for Science. Check that the ' + (a + b) + ' loans equal the English total.'
        : 'If two more Maths books go out, which two bars match? Maths and Science both reach ' +
          b +
          '.',
    },
    caption: 'Sample library records. Use the scale to check the labelled values before answering.',
  };
}

function demonstration(s: Skill, i: number): Aid | undefined {
  if (
    s.subject === 'Mathematics' &&
    /add.*fraction/i.test(s.objective || '') &&
    /unlike|different denominator|unrelated|b7-math-add-fractions/i.test(
      (s.objective || '') + ' ' + s.id,
    )
  ) {
    const d = [4, 8, 6, 10, 12][i];
    return {
      example: {
        task:
          'Ama uses half a metre of ribbon and Esi uses 1/' +
          d +
          ' of a metre. How much ribbon do they use altogether?',
        method:
          'Draw two equal strips. Divide both into ' +
          d +
          ' equal parts. Shade ' +
          d / 2 +
          ' parts for Ama and one for Esi. Count shaded parts of the same size.',
        answer:
          '1/2 + 1/' +
          d +
          ' = ' +
          d / 2 +
          '/' +
          d +
          ' + 1/' +
          d +
          ' = ' +
          (d / 2 + 1) +
          '/' +
          d +
          ' m before simplifying.',
        practice:
          'Subtract Esi’s piece from the total. Check that ' +
          d / 2 +
          '/' +
          d +
          ' is one half. Explain why the denominator stays at ' +
          d +
          '.',
      },
    };
  }
  if (s.subject === 'Computing' && s.code === 'B4.1.1.1.4') {
    if (i === 1)
      return {
        chart: {
          type: 'Bar',
          title: 'Correct phrases in one minute',
          series: ['Phrases'],
          rows: [
            { name: 'Try 1', values: [2] },
            { name: 'Try 2', values: [3] },
            { name: 'Try 3', values: [5] },
          ],
        },
        example: {
          task: 'A learner types “Goodmorning” and “Good morning”. Which attempt should count?',
          method:
            'Compare the two words against the model. Place the cursor between d and m. Tap the Spacebar once, then reread the phrase.',
          answer: 'Good morning. Count only phrases with the correct letters, capital and spacing.',
          practice:
            'Use the example chart to compare attempts. Five correct phrases on try 3 is three more than on try 1.',
        },
        caption: 'Illustrative practice record. Ask how checking spaces could improve accuracy.',
      };
    const [first, last] = ['My school', 'Good morning', 'Red bag', 'Our class', 'I read'][i].split(
      ' ',
    );
    return {
      example: {
        task:
          'Type “' +
          first +
          ' ' +
          last +
          '” from a blank line. How can we show exactly where one word ends?',
        method:
          'Find F and J. Hold Shift while typing ' +
          first[0] +
          ', release it, finish “' +
          first +
          '”, then tap the Spacebar once before “' +
          last +
          '”.',
        answer: first + ' ' + last + ' — one capital, one space and two words.',
        practice:
          'Repair “' +
          first +
          last +
          '” by placing the cursor after “' +
          first +
          '” and inserting the missing space.',
      },
    };
  }
  if (
    s.subject === 'Computing' &&
    /\bram\b/i.test(s.objective || '') &&
    /\brom\b/i.test(s.objective || '')
  ) {
    const file = ['a drawing', 'a class timetable', 'a letter', 'a poem', 'a story'][i];
    return {
      example: {
        task:
          'Ama opens ' +
          file +
          ' and adds a line. The power fails before she saves. Why does the new line disappear while the computer can still start?',
        method:
          'Trace the open copy to RAM. It needs power. Startup instructions in ROM remain available without power. A saved file is kept separately on a storage drive.',
        answer:
          'The unsaved change was in RAM. ROM retains startup instructions. A saved copy on the drive survives.',
        practice:
          'Repeat the story with Save pressed before the power cut. Which copy can Ama reopen? The saved version on the drive.',
      },
    };
  }
  if (s.subject === 'English Language' && s.code === 'B4.4.14.1.1') {
    const [person, name, action] = [
      ['sister', 'Esi', 'draws boats'],
      ['uncle', 'Kojo', 'repairs bicycles'],
      ['cousin', 'Amina', 'plays football'],
      ['aunt', 'Adwoa', 'grows tomatoes'],
      ['brother', 'Kweku', 'reads stories'],
    ][i];
    return {
      map: [name, 'My ' + person, action].join(', '),
      example: {
        task:
          'Use a fictional family. Turn the notes “' +
          person +
          ' / ' +
          name +
          ' / ' +
          action +
          '” into two sentences.',
        method:
          'Start with the relationship. Use a capital for ' +
          name +
          ' and put a full stop after the name. Begin the next sentence with the name and add the action.',
        answer: 'My ' + person + ' is ' + name + '. ' + name + ' ' + action + '.',
        practice:
          'Cover “' +
          person +
          '”. Which word tells us how the writer and ' +
          name +
          ' are related? Restore it, then change only the action.',
      },
    };
  }
  if (s.subject === 'Science' && /water cycle/i.test(s.objective || '')) {
    const [task, method, answer, practice] = [
      [
        'Why can a puddle shrink on a sunny day even if nobody drains it?',
        'Mark the water level in two shallow dishes. Put one in sunshine and one in shade. Compare the marks after an hour.',
        'Liquid water can gain energy and become invisible water vapour. This is evaporation.',
        'Explain why wet washing can dry without boiling. Point to evaporation on the diagram.',
      ],
      [
        'How do drops appear outside a sealed cold bottle?',
        'Dry the outside, place it beside a room-temperature bottle and watch the two surfaces.',
        'Water vapour in the air cools into droplets on the cold surface. This is condensation.',
        'Connect the droplets to the way clouds form as moist air cools.',
      ],
      [
        'What happens when cloud droplets grow large enough to fall?',
        'Follow the path from the cloud to the ground. Collect rain in a container and compare the level before and after a shower.',
        'Water returns as precipitation. Rain replenishes water available to plants.',
        'Trace a raindrop from cloud to river and back into the air.',
      ],
      [
        'Why does rain collect on paving while some enters soil?',
        'Pour equal amounts onto two tilted trays, one bare and one with soil. Compare the runoff.',
        'Water can infiltrate soil. More of it flows over the paved surface.',
        'Explain how water entering the soil can help refill underground stores.',
      ],
      [
        'Why might a stream become smaller after weeks without rain?',
        'Compare incoming rainfall and runoff with evaporation and water flowing downstream.',
        'The stream shrinks when it loses water faster than it is replenished.',
        'Mark two paths on the diagram that return water to a river.',
      ],
    ][i];
    return { example: { task, method, answer, practice } };
  }
  return graphExample(s, i);
}

// Use the reserved demonstration items only. The assessment paper stays independent.
function fromBank(s: Skill, period: number): Example {
  const items = teachingExamples(s);
  const q = items[period % items.length];
  const answer = answerKey(q).replace(/^[A-F]\. /, '');
  const choices = q.options?.filter((x) => x !== answer) ?? [];
  const foil = choices.length ? choices[period % choices.length] : undefined;
  const clue = q.hints?.[0] || q.explanation || s.objective || s.sub_strand;
  const method = q.explanation || clue;
  const prompt =
    q.stem +
    (q.options?.length
      ? '\n' + q.options.map((v, i) => String.fromCharCode(65 + i) + '. ' + v).join('   ')
      : '');
  const tasks = [
    prompt,
    'Explain your choice to a partner.\n' + prompt,
    foil
      ? 'A learner chose “' + foil + '”. Test this choice.\n' + prompt
      : 'Check the reasoning behind “' + answer + '”.\n' + prompt,
    'Use this clue before looking at the choices. ' + clue + '\n' + prompt,
    'Reconstruct the solution without prompts.\n' + prompt,
  ];
  return {
    task: tasks[period],
    method,
    answer,
    practice: foil
      ? 'Compare “' +
        answer +
        '” with “' +
        foil +
        '”. Underline the detail in the question that rules out the second response.'
      : 'Cover “' + answer + '” and work backwards from this clue. ' + clue,
  };
}

export function generateAid(s: Skill, period: number, base: Visual): Required<TeachingAid> {
  const model = demonstration(s, period);
  const example = model?.example ?? fromBank(s, period);
  let visual: Visual;
  if (model?.map) {
    visual = {
      kind: 'Concept map',
      terms: model.map,
      caption:
        'Read outwards from the name. Use the two branches to write a relationship and an action.',
    };
  } else if (model?.chart)
    visual = {
      kind: 'Data chart',
      caption: model.caption,
      terms: base.terms,
      chart: model.chart,
    };
  else if (period === 0 && !['Concept map', 'Timeline', 'Story sequence'].includes(base.kind))
    visual = base;
  else
    visual = {
      kind: 'Worked steps',
      terms: base.terms,
      caption:
        'Cover the last step. Which detail explains the result? Check against the worked example.',
    };
  return { example, visual };
}
