import { chartLesson, chartOverview } from './chartLesson';
import { generateAid } from './teachingAids';
import { curriculumSources } from '../learningHub/sources';
import { planSkill, topicNotes, topicQuestions } from './topic';
import { readTopic } from './topicId';
import type { Reading } from './validation';
import { type Skill } from '../recovery/content';
import { suggestQuestions } from './paper';
import { scheduleNotes } from './schedule';
import { draftNotes } from './suggestions';
import { indicatorIds, type Lesson } from './types';
import type { Day, Visual, WeeklyNotes } from './validation';
import type { Context } from './model';

export function planSkills(lesson: Lesson) {
  return indicatorIds(lesson)
    .map((id) => planSkill(id, lesson.subject))
    .filter((s): s is Skill => !!s);
}

export function titleFor(lesson: Lesson) {
  return (
    planSkills(lesson)
      .map((s) => s.code + ' · ' + s.sub_strand)
      .join(' / ') || lesson.skillId
  );
}

export function diagramFor(skill: Skill, terms: string): Visual {
  const text = (skill.objective || skill.sub_strand).toLowerCase();
  const match = (pattern: RegExp) => pattern.test(text);
  let kind: Visual['kind'] = 'Concept map';
  if (skill.subject === 'Computing') {
    if (match(/\bram\b|\brom\b/)) kind = 'Computer memory';
    else if (match(/keyboard|typing|type short/)) kind = 'Keyboard';
    else if (match(/parts of a computer|computer system|input devices|output devices|hardware/))
      kind = 'Computer';
  } else if (skill.subject === 'Mathematics') {
    if (match(/fraction|percent|decimal|equivalent parts/)) kind = 'Fraction strips';
    else if (match(/clock|tell time|measure time|telling time/)) kind = 'Clock';
    else if (match(/number line|integers|whole number|addit|subtract/)) kind = 'Number line';
    else if (match(/2d shapes|2-d shapes|triangle|rectangle|plane shape/)) kind = 'Shapes';
  } else if (skill.subject === 'Science') {
    if (match(/plant|leaf|roots|seedling/)) kind = 'Plant';
    else if (match(/water cycle|rainfall|evaporation|condensation/)) kind = 'Water cycle';
  } else if (skill.subject === 'History') kind = 'Timeline';
  else if (match(/colours|primary colour|colour wheel/)) kind = 'Colour wheel';
  else if (match(/story|stories|narrative|retell/)) kind = 'Story sequence';
  const captions: Record<Visual['kind'], string> = {
    'Worked steps': 'Explain the link between the question, the reasoning and the result.',
    'Data chart': 'Compare the categories using the scale shown.',
    'Concept map': 'Connect these key words to the lesson. Give an example for each branch.',
    Keyboard: 'Place your fingers on the highlighted home row. Find F and J, then try a word.',
    'Computer memory':
      'Which memory loses its contents when power is switched off? Explain why saving your work matters.',
    Computer:
      'Identify the monitor, system unit, mouse and keyboard. Which devices enter information?',
    'Fraction strips':
      'Compare the shaded lengths. How many quarters cover the same length as one half?',
    'Number line': 'Start at zero. Show a move of three steps right, then two steps left.',
    Clock: 'Read the time. Which hand shows the minutes?',
    Shapes: 'Count the straight sides and corners of each shape. Which shapes have four sides?',
    Plant: 'Trace a path from the roots through the stem to the leaves. Describe each part.',
    'Water cycle': 'Follow the arrows and describe what happens to water at each stage.',
    'Story sequence': 'Put three moments from the story in order. What changes between them?',
    Timeline: 'Place the events in time order. Explain what changed between them.',
    'Colour wheel': 'Name the primary colours. Which colours lie between them?',
  };
  return { kind, terms, caption: captions[kind] };
}

// Match a teaching activity to the indicator before falling back to its supporting texts.
const activities: Record<string, [RegExp, string, string][]> = {
  Computing: [
    [
      /keyboard|typing|type short/i,
      'TypingClub · Practise keyboard skills',
      'https://www.typingclub.com/',
    ],
    [
      /safety|online risks|cyber|password/i,
      'LearnFree · Internet safety',
      'https://www.learnfree.org/series/internet-safety',
    ],
    [
      /\bram\b|\brom\b|computer system|hardware|devices|parts of a computer/i,
      'LearnFree · Computer parts and memory',
      'https://www.learnfree.org/series/computer-basics',
    ],
  ],
  'English Language': [
    [
      /family/i,
      'British Council · Family vocabulary game',
      'https://learnenglishkids.britishcouncil.org/grammar-vocabulary/word-games/family',
    ],
    [
      /grammar|nouns?|verbs?|adjectives?|adverbs?|prepositions?|tense|pronouns?/i,
      'British Council · Grammar exercises',
      'https://learnenglishkids.britishcouncil.org/grammar-vocabulary/grammar-practice',
    ],
  ],
  Science: [
    [
      /water cycle|evaporation|condensation/i,
      'USGS · Explore the water cycle',
      'https://www.usgs.gov/special-topics/water-science-school/science/water-cycle',
    ],
    [
      /plants?|leaves|roots|seedling/i,
      'Science Learning Hub · What is a plant?',
      'https://www.sciencelearn.org.nz/resources/1102-what-is-a-plant',
    ],
  ],
  Mathematics: [
    [
      /bar (graph|chart)|many-to-one correspondence/i,
      'Math is Fun · Reading bar graphs',
      'https://www.mathsisfun.com/data/bar-graphs.html',
    ],
    [
      /line (graph|chart)/i,
      'Math is Fun · Line graphs',
      'https://www.mathsisfun.com/data/line-graphs.html',
    ],
    [
      /pie (graph|chart)/i,
      'Math is Fun · Pie charts',
      'https://www.mathsisfun.com/data/pie-charts.html',
    ],
    [/\bmean\b|average/i, 'Math is Fun · Finding the mean', 'https://www.mathsisfun.com/mean.html'],
    [/percent/i, 'Math is Fun · Percentages', 'https://www.mathsisfun.com/percentage.html'],
    [/fraction/i, 'Math is Fun · Explore fractions', 'https://www.mathsisfun.com/fractions.html'],
    [
      /number line|integers/i,
      'Math is Fun · Number lines',
      'https://www.mathsisfun.com/number-line.html',
    ],
    [
      /clock|tell time|measure time/i,
      'Math is Fun · Read a clock',
      'https://www.mathsisfun.com/time-clocks.html',
    ],
    [
      /algebra|linear equation/i,
      'Math is Fun · Introduction to algebra',
      'https://www.mathsisfun.com/algebra/introduction.html',
    ],
  ],
};

function curriculum(skill: Skill) {
  const level = /^B[1-9]$/.test(skill.level) ? skill.level : 'B' + skill.code.match(/\d+/)?.[0];
  const source =
    curriculumSources.find(
      (r) =>
        r.subjects.includes(skill.subject) &&
        r.levels.includes(level) &&
        r.url.startsWith('https://nacca.gov.gh/') &&
        r.url.endsWith('.pdf'),
    ) ?? curriculumSources[0];
  return {
    title:
      source.title +
      (skill.source_page && source.url.endsWith('.pdf') ? ' · p. ' + skill.source_page : ''),
    url:
      source.url +
      (source.url.endsWith('.pdf') && skill.source_page ? '#page=' + skill.source_page : ''),
  };
}
export function suggestedLinks(skills: Skill[]): Lesson['resources'] {
  const site =
    globalThis.location?.protocol === 'https:'
      ? location.origin
      : 'https://aoslms-liard.vercel.app';
  const lessons = skills
    .filter((s) => !readTopic(s.id))
    .map((s) => ({
      title: 'Learning Hub · ' + s.code + ' · ' + (s.objective || s.sub_strand).slice(0, 132),
      url: site + '/#/learning-hub?lesson=' + encodeURIComponent(s.id),
    }));
  const topics = skills.map((s) =>
    (activities[s.subject] ?? [])
      .filter(([pattern]) => pattern.test(s.objective || s.sub_strand))
      .map(([, title, url]) => ({ title, url })),
  );
  const all = [
    ...topics.flatMap((t) => t.slice(0, 1)),
    ...lessons,
    ...skills.map(curriculum),
    ...topics.flatMap((t) => t.slice(1)),
  ];
  return [...new Map(all.map((r) => [r.url, r])).values()].slice(0, 12);
}
export function restoreLinks(lesson: Lesson) {
  const saved = lesson.resources.filter((r) => r.title.trim() || r.url.trim());
  const needed = suggestedLinks(planSkills(lesson)).filter(
    (r) => !saved.some((old) => old.url.trim() === r.url),
  );
  return [...saved, ...needed].slice(0, 12);
}

export function createWeek(
  ctx: Context,
  slots: Skill[],
  week: number,
  date: string,
  readings: Map<string, Reading> = new Map(),
): Lesson {
  if (!slots.length || slots.length > 5 || slots.some((s) => s.subject !== ctx.subject))
    throw Error('Choose one to five periods for the selected subject.');
  const skills = [...new Map(slots.map((s) => [s.id, s])).values()];
  const plans = skills.map((skill) => {
    const count = slots.filter((s) => s.id === skill.id).length;
    if (readTopic(skill.id))
      return {
        skill,
        notes: topicNotes(
          skill,
          count,
          diagramFor(skill, skill.sub_strand),
          readings.get(skill.id),
        ),
      };
    const notes = scheduleNotes(skill, draftNotes(skill), count);
    const base = diagramFor(skill, notes.keywords);
    notes.days = notes.days.map((day, i) => ({ ...day, ...generateAid(skill, i, base) }));
    if (skill.subject === 'Mathematics' && !/\bmean\b/i.test(skill.objective || '')) {
      for (const day of notes.days) if (day.visual?.chart) chartLesson(day, day.visual.chart);
      chartOverview(notes);
    }
    return { skill, notes };
  });
  for (const { skill, notes } of plans) {
    const reading = readings.get(skill.id);
    if (reading) notes.days[0].reading = reading;
  }
  const queue = new Map(plans.map(({ skill, notes }) => [skill.id, [...notes.days]]));
  const days: Day[] = slots.map((s) => ({ ...queue.get(s.id)!.shift()!, skillId: s.id }));
  const join = (key: Exclude<keyof WeeklyNotes, 'days'>, delimiter = '\n') =>
    [...new Set(plans.map((p) => p.notes[key]))].join(delimiter);
  const coded = (key: 'objective' | 'performance') =>
    plans.map((p) => p.skill.code + ' · ' + p.notes[key]).join('\n');
  const notes: WeeklyNotes =
    skills.length === 1
      ? { ...plans[0].notes, days }
      : {
          topic: join('topic', ' / '),
          focus: join('focus'),
          objective: coded('objective'),
          performance: coded('performance'),
          materials: join('materials'),
          objectives: [...new Set(join('objectives').split('\n'))].join('\n'),
          keywords: [...new Set(join('keywords', ', ').split(', '))].join(', '),
          competencies: [...new Set(join('competencies', ', ').split(', '))].join(', '),
          days,
        };
  return {
    ...ctx,
    week,
    date,
    minutes: 60,
    skillId: slots[0].id,
    notes,
    resources: suggestedLinks(skills),
    questions: [
      ...new Map(
        skills
          .flatMap((s) =>
            readTopic(s.id) ? topicQuestions(s, readings.get(s.id)) : suggestQuestions(s),
          )
          .map((q) => [q.id, q]),
      ).values(),
    ],
  };
}
