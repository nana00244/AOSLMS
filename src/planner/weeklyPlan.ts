import { curriculumSources } from '../learningHub/sources';
import { skillById, type Skill } from '../recovery/content';
import { suggestQuestions } from './paper';
import { scheduleNotes } from './schedule';
import { draftNotes } from './suggestions';
import { indicatorIds, type Lesson } from './types';
import type { Day, Visual, WeeklyNotes } from './validation';
import type { Context } from './model';

export function planSkills(lesson: Lesson) {
  return indicatorIds(lesson)
    .map((id) => skillById.get(id))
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
  const text = (skill.objective + ' ' + skill.sub_strand).toLowerCase();
  const match = (pattern: RegExp) => pattern.test(text);
  let kind: Visual['kind'] = 'Concept map';
  if (skill.subject === 'Computing') {
    if (match(/\bram\b|\brom\b/)) kind = 'Computer memory';
    else if (match(/keyboard|typing|type short|word processing/)) kind = 'Keyboard';
    else if (match(/parts of a computer|computer system|input devices|output devices|hardware/))
      kind = 'Computer';
  } else if (skill.subject === 'Mathematics') {
    if (match(/fraction|percent|decimal|equivalent parts/)) kind = 'Fraction strips';
    else if (match(/clock|tell time|measure time|telling time/)) kind = 'Clock';
    else if (match(/number line|count|integers|whole number|addit|subtract/)) kind = 'Number line';
    else if (match(/2d shapes|2-d shapes|triangle|rectangle|plane shape/)) kind = 'Shapes';
  } else if (skill.subject === 'Science') {
    if (match(/plant|leaf|roots|seedling/)) kind = 'Plant';
    else if (match(/water cycle|rainfall|evaporation|condensation/)) kind = 'Water cycle';
  } else if (skill.subject === 'History') kind = 'Timeline';
  else if (match(/colours|primary colour|colour wheel/)) kind = 'Colour wheel';
  else if (match(/story|stories|narrative|retell/)) kind = 'Story sequence';
  const captions: Record<Visual['kind'], string> = {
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

function links(skill: Skill): Lesson['resources'] {
  const level = 'B' + skill.code.match(/\d+/)?.[0];
  const source =
    curriculumSources.find(
      (r) =>
        r.subjects.includes(skill.subject) &&
        r.levels.includes(level) &&
        r.url.startsWith('https://nacca.gov.gh/') &&
        r.url.endsWith('.pdf'),
    ) ?? curriculumSources[0];
  const resources = [
    {
      title: source.title,
      url:
        source.url +
        (source.url.endsWith('.pdf') && skill.source_page ? '#page=' + skill.source_page : ''),
    },
  ];
  if (!skill.paperOnly) {
    const site =
      globalThis.location?.protocol === 'https:'
        ? location.origin
        : 'https://aoslms-liard.vercel.app';
    resources.push({
      title: 'Learning Hub · ' + skill.code + ' · ' + skill.sub_strand.slice(0, 135),
      url: site + '/#/learning-hub?lesson=' + encodeURIComponent(skill.id),
    });
  } else resources.push({ title: curriculumSources[1].title, url: curriculumSources[1].url });
  return resources;
}

export function createWeek(ctx: Context, slots: Skill[], week: number, date: string): Lesson {
  if (!slots.length || slots.length > 5 || slots.some((s) => s.subject !== ctx.subject))
    throw Error('Choose one to five periods for the selected subject.');
  const skills = [...new Map(slots.map((s) => [s.id, s])).values()];
  const plans = skills.map((skill) => {
    const count = slots.filter((s) => s.id === skill.id).length;
    const notes = scheduleNotes(skill, draftNotes(skill), count);
    notes.days[0].visual = diagramFor(skill, notes.keywords);
    return { skill, notes };
  });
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
    resources: [...new Map(skills.flatMap(links).map((r) => [r.url, r])).values()],
    questions: [...new Map(skills.flatMap(suggestQuestions).map((q) => [q.id, q])).values()],
  };
}
