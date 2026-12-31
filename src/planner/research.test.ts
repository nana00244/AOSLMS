import { expect, it } from 'vitest';
import { readTopic, topicId } from './topicId';
import { planSkill } from './topic';
import { createWeek } from './weeklyPlan';
import { lessonSchema, ready, type Reading } from './validation';
import { skills } from '../recovery/content';
import { coverage } from './model';
import { enhancements } from './enhance';
import type { Plan } from './types';
import { withResearch, missingSources } from './research';

const topic = planSkill(topicId('Basic 4', 'Water cycle'), 'Science')!;
const official = skills.find((s) => s.subject === 'Science')!;
const ctx = { classId: 'B4', subject: 'Science', term: 1, year: '2026' };
const notes = {
  explanation: 'Water evaporates and forms vapour.',
  example: 'A puddle shrinks as it warms.',
  activity: 'Label the stages in a drawing.',
  question: 'How does water get into the air?',
  answer: 'Evaporation.',
  keywords: ['vapour', 'rain'],
};
const source = { title: 'A teaching page', url: 'https://example.org/water' };
const reading: Reading = { ...notes, sources: [source] };

it('validates teacher topics while retaining official curriculum coverage', () => {
  expect(readTopic(topic.id)?.level).toBe('B4');
  for (const input of ['', 'https://example.com', 'name@example.com', '<a>', '*'.repeat(122)])
    expect(topicId('B4', input)).toBe('');
  expect(readTopic('topic:B4: Water')).toBeUndefined();
  const l = createWeek(ctx, [topic, official, topic], 3, '2026-02-03');
  const researched = withResearch(l, new Map([[topic.id, reading]]), true);
  expect(ready(lessonSchema.parse(researched))).toBe(true);
  expect(coverage([{ ...researched, status: 'taught' } as Plan]).planned).toBe(1);
  expect(missingSources(researched).map((s) => s.id)).toEqual([official.id]);
  if (!('days' in researched.notes)) throw Error();
  expect(researched.notes.days[0].teaching).toContain(notes.example);
  expect(researched.notes.days[2].reading).toBeUndefined();
  expect(researched.questions[0].answer).toBe(notes.answer);
  researched.notes.days[1].board = 'Original edit';
  const refreshed = withResearch(researched, new Map([[official.id, reading]]), false);
  expect(JSON.stringify(refreshed)).toContain('Original edit');
  expect(enhancements(refreshed)).toBeDefined();
});
it('validates topic-only weeks up to five days and keeps teacher additions', () => {
  const plan = createWeek(ctx, Array(5).fill(topic), 1, '2026-02-03');
  if (!('days' in plan.notes)) throw Error();
  plan.notes.days[0].additions = [{ title: 'Revision', body: 'Read from the class diary.' }];
  const full = withResearch(plan, new Map([[topic.id, reading]]), true);
  expect(ready(lessonSchema.parse(full))).toBe(true);
  expect(JSON.stringify(full.notes)).toContain('class diary');
  expect(coverage([full as Plan]).planned).toBe(0);
});
