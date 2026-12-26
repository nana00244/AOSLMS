import { unitFor, paperIndicators, paperQuestions, transfers } from './paper.ts';
import { indicatorLessonId } from '../learningHub/indicatorLessonId.ts';
import { naccaIndicators, naccaQuestions } from '../learningHub/naccaBank.ts';
import type { NaccaQuestion, NaccaIndicator } from '../nacca/types.ts';
import { supplementalChecks } from './supplement.ts';

export type Skill = NaccaIndicator & {
  id: string;
  items: NaccaQuestion[];
  formSize?: number;
  paperOnly?: boolean;
};
export type Stage = 'Diagnostic' | 'Reassessment' | 'Retention';

export function answerKey(item: NaccaQuestion) {
  const value = item.answer;
  if (item.type === 'mcq') {
    if (typeof value !== 'number' || !item.options?.[value]) return '';
    return String.fromCharCode(65 + value) + '. ' + item.options[value];
  }
  if (item.type === 'numeric' || item.type === 'short_answer')
    return Array.isArray(value) ? value.join(' / ') : String(value ?? '').trim();
  return '';
}

const bank = new Map<string, NaccaQuestion[]>();
for (const item of naccaQuestions) {
  if (!answerKey(item) || !item.stem.trim() || item.uncertain?.length) continue;
  const key = indicatorLessonId(item.subject, item.indicator_code);
  const list = bank.get(key) ?? [];
  if (!list.some((q) => q.stem === item.stem)) list.push(item);
  bank.set(key, list);
}

const fingerprint = (q: NaccaQuestion) =>
  q.stem
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[?.!]+$/, '');
// Keep the original teacher-only forms when the Hub also teaches the same indicator.
export const skills: Skill[] = [
  ...naccaIndicators.filter((i) => !unitFor.has(indicatorLessonId(i.subject, i.code))),
  ...paperIndicators,
].flatMap<Skill>((indicator) => {
  const id = indicatorLessonId(indicator.subject, indicator.code);
  const paper = paperQuestions(indicator);
  if (paper.length) return [{ ...indicator, id, items: paper, paperOnly: true, formSize: 3 }];
  const originals = [...(bank.get(id) ?? []), ...supplementalChecks(indicator)];
  if (!originals.length) return [];
  const formSize = Math.min(5, Math.max(3, Math.floor(originals.length / 3)));
  const used = new Set<string>(),
    ids = new Set<string>();
  const items = originals.filter((q) => {
    const k = fingerprint(q);
    if (used.has(k) || ids.has(q.id)) return false;
    used.add(k);
    ids.add(q.id);
    return true;
  });
  if (items.length < 4 * formSize)
    items.push(...transfers(indicator).slice(0, 4 * formSize - items.length));
  return [{ ...indicator, id, items, formSize, paperOnly: false }];
});
export const skillById = new Map(skills.map((s) => [s.id, s]));

export function worksheet(
  skill: Skill,
  stage: Stage,
  seen: ReadonlySet<string> = new Set(),
  alternate = false,
) {
  const count = skill.formSize ?? 3;
  const offset = ['Diagnostic', 'Reassessment', 'Retention'].indexOf(stage);
  const normal = skill.items
    .slice(0, count * 3)
    .filter((_, i) => (skill.paperOnly ? Math.floor(i / count) === offset : i % 3 === offset));
  const spare = skill.items.slice(count * 3);
  const candidates = alternate ? [...spare, ...normal] : [...normal, ...spare];
  const used = new Set(skill.items.filter((q) => seen.has(q.id)).map(fingerprint));
  const fresh = (q: NaccaQuestion) => !used.has(fingerprint(q));
  return [...candidates.filter(fresh), ...candidates.filter((q) => !fresh(q))].slice(0, count);
}
export function title(skill: Skill) {
  return skill.code + ' · ' + skill.sub_strand;
}

export function lessonDraft(skill: Skill, missedIds: string[] = []) {
  const frequency = new Map<string, number>();
  for (const id of missedIds) frequency.set(id, (frequency.get(id) ?? 0) + 1);
  const mostMissed = [...frequency.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const sample = skill.items.find((q) => q.id === mostMissed) ?? skill.items[0];
  const unit = unitFor.get(skill.id);
  if (unit)
    return [
      'Goal · ' + unit.topic + ' — ' + skill.objective,
      'Prerequisite · ' + unit.prior + '. Ask for an example before moving on.',
      '3 min · Check for this misconception — ' + unit.error + '.',
      '5 min · ' + unit.method + '. Model a new example aloud.',
      '7 min · Support — use a worked example and guide one step at a time. Independent — ' +
        unit.tasks[0][0] +
        '. Extension — ' +
        unit.tasks[2][0] +
        '.',
      '5 min · Ask for a fresh demonstration without prompts. Save the independent follow-up form for later.',
    ].join('\n\n');
  const cue = sample.misconception || skill.spec?.misconceptions?.[0];
  return [
    'Goal · ' + (skill.objective || skill.sub_strand),
    '3 min · Ask learners to explain how they approached a missed question. ' +
      (cue
        ? 'Check for this misconception: ' + cue
        : 'Note the first step where their reasoning differs.'),
    '5 min · Model this example aloud: ' +
      sample.stem +
      ' ' +
      (sample.options?.join(' / ') ?? '') +
      '\nExpected response: ' +
      answerKey(sample) +
      '. ' +
      (sample.explanation || 'Explain why the response fits.'),
    '7 min · Change one detail in the example. In pairs, take turns solving it and explaining the change. Ask each learner to correct their earlier error.',
    '5 min · Give a fresh example without hints. Ask for a reason and record who still needs a prompt before independent practice.',
  ].join('\n\n');
}

// Teacher-facing sequencing suggestions, scoped by subject because several
// subjects reuse the same indicator codes. They are not official dependencies.
export const progressions: Record<string, string[][]> = {
  Mathematics: [
    [
      'B1.1.3.1.1',
      'B2.1.3.1.1',
      'B3.1.3.1.1',
      'B3.1.3.1.3',
      'B4.1.3.2.1',
      'B5.1.3.1.1',
      'B5.1.3.1.3',
      'B6.1.3.1.2',
      'B7.1.3.2',
      'B8.1.3.1',
    ],
    ['B5.1.3.1.1', 'B6.1.3.1.1', 'B7.1.3.1', 'B9.1.4.1'],
    ['B4.1.1.1.1', 'B5.1.1.1.1', 'B6.1.1.1.1'],
    ['B5.1.1.1.2', 'B6.1.1.1.2'],
    ['B4.1.1.1.5', 'B5.1.1.1.5'],
    ['B5.1.1.1.6', 'B6.1.1.1.6'],
    ['B5.1.1.2.1', 'B5.1.1.2.2'],
    ['B4.1.1.3.4', 'B5.1.1.3.1', 'B5.1.1.3.2', 'B5.1.1.3.4'],
    ['B4.1.1.4.1', 'B4.1.1.4.2', 'B5.1.1.2.6.1', 'B6.1.2.6.2'],
    ['B4.1.2.1.1', 'B5.1.2.1.1', 'B6.1.2.1.1', 'B6.1.2.1.2', 'B6.1.2.2.1'],
    ['B4.1.2.1.1', 'B4.1.2.5.1', 'B5.1.2.4.1'],
    ['B6.1.4.1.1', 'B6.1.4.2.3'],
    ['B4.2.1.1.1', 'B5.2.1.1.1', 'B5.2.1.1.5', 'B5.2.1.1.7', 'B6.2.1.1.8'],
    ['B4.2.2.1.1', 'B5.2.2.1.1', 'B6.2.2.1.1', 'B6.2.3.1.2', 'B7.2.3.1', 'B8.2.3.1', 'B9.2.3.1'],
    ['B4.2.2.1.1', 'B5.2.3.1.3', 'B6.2.3.1.3'],
    ['B5.3.1.1.1', 'B5.3.1.1.2'],
    ['B4.3.3.1.3', 'B5.3.2.1.1'],
    ['B5.3.3.3.1', 'B5.3.3.3.2'],
    ['B5.3.4.1.1', 'B6.3.3.5.1'],
    ['B4.4.1.2.1', 'B5.4.1.2.1', 'B6.4.1.1.1', 'B6.4.1.1.2'],
    ['B5.4.1.1.1', 'B6.4.1.2.1', 'B6.4.1.2.3'],
    ['B5.4.2.1.1', 'B5.4.2.1.2', 'B6.4.2.2.1', 'B6.4.2.2.2', 'B8.4.2.1'],
  ],
  Science: [
    ['B1.1.2.1.1', 'B2.1.2.1.1', 'B3.1.2.1.1', 'B5.1.2.1.1', 'B6.1.2.1.1', 'B6.1.2.1.2'],
    ['B1.1.2.3.1', 'B3.1.2.2.1', 'B5.1.2.3.1', 'B8.1.1.1', 'B8.1.1.1.2'],
    ['B5.1.2.1.1', 'B7.1.1.1'],
    ['B6.1.2.1.1', 'B7.1.1.2', 'B8.1.1.2', 'B9.1.1.1.2', 'B9.1.1.2'],
    ['B5.1.1.1.1', 'B5.1.1.2.1'],
    ['B5.1.1.1.1', 'B6.2.2.1.1', 'B6.2.2.1.2'],
    ['B5.3.2.1.1', 'B6.3.2.1.1'],
    ['B5.4.1.2.1', 'B5.4.1.2.2', 'B6.4.1.2.1'],
    ['B5.4.2.1.1', 'B6.4.2.1.1', 'B6.4.2.1.2'],
    ['B5.5.3.1.1', 'B6.5.3.1.1'],
    ['B5.5.4.1.1', 'B6.5.4.1.1'],
  ],
  'English Language': [
    ['B1.2.2.1.2', 'B1.2.2.1.3', 'B1.2.2.1.4', 'B1.2.2.1.6', 'B2.2.2.1.2', 'B2.2.2.1.3'],
    ['B1.1.7.1.1', 'B1.1.7.1.2', 'B2.1.7.1.2'],
  ],
  Computing: [
    ['B4.1.1.1.1', 'B4.1.1.1.2'],
    ['B5.1.1.1.1', 'B5.1.1.1.2'],
    ['B6.1.2.1.5', 'B6.1.2.1.8', 'B6.1.2.1.9'],
    ['B6.1.3.1.2', 'B6.1.3.1.6', 'B6.1.3.1.7'],
    ['B6.1.3.1.4', 'B6.1.3.1.8', 'B6.1.3.1.9'],
    ['B6.1.4.1.1', 'B6.1.4.1.2', 'B6.1.4.1.3'],
    ['B6.2.1.1.1', 'B6.2.1.1.2', 'B6.2.1.1.3'],
    ['B6.3.1.1.1', 'B6.3.1.1.2', 'B6.3.1.1.3'],
    ['B6.5.1.1.1', 'B6.5.1.1.2', 'B6.5.1.1.3', 'B6.5.1.1.5', 'B6.5.1.1.6'],
    ['B6.5.3.1.1', 'B6.5.3.1.2', 'B6.5.3.1.3'],
    ['B6.5.3.1.2', 'B6.5.3.1.4', 'B6.5.3.1.5'],
    ['B6.6.2.1.5', 'B6.6.2.1.6'],
    ['B6.6.4.1.1', 'B6.6.4.1.2'],
    ['B6.6.5.1.1', 'B6.6.5.1.2'],
    ['B6.6.7.1.1', 'B6.6.7.1.2'],
    ['B6.6.7.1.1', 'B6.6.7.1.6'],
    ['B6.6.9.1.1', 'B6.6.9.1.2'],
    ['B6.7.1.1.1', 'B6.7.1.1.2'],
  ],
  History: [
    ['B4.2.1.1.1', 'B4.2.1.1.2'],
    ['B4.4.1.1.1', 'B4.4.1.2.1'],
    ['B4.6.1.1.1', 'B4.6.1.1.1.2'],
  ],
  'Creative Arts': [['B4.1.1.1.1', 'B5.1.1.1.1', 'B6.1.1.1.1']],
  'Religious and Moral Education': [['B4.1.1.1.1', 'B6.1.1.1.1']],
};

export function prerequisite(skill: Skill) {
  const path = progressions[skill.subject]?.find((p) => p.indexOf(skill.code) > 0);
  if (path) {
    const previous = path[path.indexOf(skill.code) - 1];
    const match = skillById.get(indicatorLessonId(skill.subject, previous));
    if (match) return { skill: match, linked: true };
  }
  const normalize = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/^sub[- ]strand\s*\d+\s*[:.]\s*/, '');
  const grade = (s: Skill) => Number(s.level.match(/\d+/)?.[0]);
  const match = skills
    .filter(
      (s) =>
        s.subject === skill.subject &&
        grade(s) < grade(skill) &&
        normalize(s.sub_strand) === normalize(skill.sub_strand),
    )
    .sort((a, b) => grade(b) - grade(a))[0];
  if (match) return { skill: match, linked: false };
}
