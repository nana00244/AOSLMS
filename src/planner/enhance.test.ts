import { it, expect } from 'vitest';
import { applyEnhancements, enhancements } from './enhance';
import { createWeek } from './weeklyPlan';
import { skills } from '../recovery/content';
import { draftNotes } from './suggestions';
import { lessonSchema, ready } from './validation';
import type { Lesson } from './types';

const typing = skills.find((s) => s.subject === 'Computing' && s.code === 'B4.1.1.1.4')!;
const memory = skills.find((s) => s.subject === 'Computing' && s.code === 'B4.1.1.1.3')!;
const graph = skills.find((s) => s.subject === 'Mathematics' && s.code === 'B5.4.1.2.1')!;
function make(slots = [typing]) {
  const lesson = createWeek(
    { term: 2, classId: 'B4', subject: slots[0].subject, year: '2026/2027' },
    slots,
    8,
    '2027-01-04',
  );
  if (!('days' in lesson.notes)) throw Error('Expected a weekly plan');
  return { ...lesson, notes: lesson.notes };
}
function accept(lesson: Lesson) {
  const changes = enhancements(lesson)!;
  const selected = new Set(changes.days.flatMap((d, i) => (d.aid ? [i] : [])));
  const result = applyEnhancements(
    lesson,
    changes,
    selected,
    new Set(changes.links.map((r) => r.url)),
  );
  expect(lessonSchema.safeParse(result).success).toBe(true);
  if (!('days' in result.notes)) throw Error('Expected weekly notes');
  return { ...result, notes: result.notes };
}
it('preserves teacher content in one-period and two-day documents', () => {
  const l = make();
  const old = {
    objective: 'Local objective',
    starter: 'My starter',
    teaching: 'Local demo',
    materials: 'Old keyboard',
    support: 'Pair up',
    core: 'Work in pairs',
    extension: 'Draw the keys',
    plenary: 'Close with a song',
  };
  const single = accept({ ...l, notes: old, resources: [], minutes: 35 });
  expect(single.minutes).toEqual(35);
  expect(single.notes).toMatchObject({ objective: old.objective, materials: old.materials });
  const { objective, materials, ...day } = old;
  expect(single.notes.days).toHaveLength(1);
  expect(single.notes.days[0]).toMatchObject({ ...day, visual: { kind: 'Keyboard' } });
  const two = accept({
    ...l,
    notes: {
      ...draftNotes(typing),
      ...old,
      secondBoard: 'Keep this board',
      secondTeaching: 'My second period',
    },
  });
  expect(two.notes.days).toHaveLength(2);
  expect(two.notes.days[0]).toMatchObject(day);
  expect(two.notes.days[1]).toMatchObject({
    board: 'Keep this board',
    teaching: 'My second period',
    visual: { kind: 'Data chart' },
  });
  expect(ready(two)).toBe(true);
});

it('retains notes, questions, ordered indicators, photos and captions and never duplicates accepted additions', () => {
  const l = make([typing, memory, typing, memory, typing]);
  l.notes.objectives = 'Assigned by the teacher';
  l.notes.days[0].visual!.caption = 'My caption';
  l.notes.days[1].example!.practice = 'Try my activity';
  const third = l.notes.days[2];
  third.visual = {
    kind: 'Keyboard',
    terms: '',
    caption: 'Teacher photo',
    photo: 'data:image/jpeg;base64,/9j/abcd',
  };
  delete third.example;
  third.additions = [{ title: 'Partner task', body: 'Use the laminated handout' }];
  l.questions[0].prompt = 'Teacher assessment';
  l.resources = [
    { title: 'My link', url: 'https://example.org/test' },
    { ...l.resources[0], title: 'My title' },
  ];
  const original = structuredClone(l);
  const enhanced = accept(l);
  expect(l).toEqual(original);
  expect(enhanced.notes.objectives).toBe(l.notes.objectives);
  expect(enhanced.notes.days.map((d) => d.skillId)).toEqual(l.notes.days.map((d) => d.skillId));
  expect(enhanced.notes.days[0]).toEqual(l.notes.days[0]);
  expect(enhanced.notes.days[1]).toEqual(l.notes.days[1]);
  expect(enhanced.notes.days[2]).toMatchObject(third);
  expect(enhanced.notes.days[2].supplements?.[0]).toMatchObject({
    visual: { kind: 'Data chart' },
    example: { task: expect.stringContaining('Good morning') },
  });
  expect(enhanced.questions).toEqual(original.questions);
  expect(enhanced.resources.slice(0, 2)).toEqual(original.resources);
  expect(enhanced.resources.filter((r) => r.url === original.resources[1].url)).toHaveLength(1);
  expect(accept(enhanced)).toEqual(enhanced);
  expect(ready(enhanced)).toBe(true);
});
it('lets a teacher select individual periods and links and respects the resource limit', () => {
  const l = make([typing, memory]);
  for (const day of l.notes.days) {
    delete day.example;
    delete day.visual;
  }
  l.resources = Array.from({ length: 11 }, (_, i) => ({
    title: 'My resource ' + i,
    url: 'https://example.org/' + i,
  }));
  const changes = enhancements(l)!;
  expect(applyEnhancements(l, changes, new Set(), new Set())).toBe(l);
  const enhanced = applyEnhancements(l, changes, new Set([1]), new Set([changes.links[1].url]));
  if (!('days' in enhanced.notes)) throw Error('Expected a weekly plan');
  expect(enhanced.notes.days[0]).toEqual(l.notes.days[0]);
  expect(enhanced.notes.days[1].visual?.kind).toBe('Computer memory');
  expect(enhanced.resources).toEqual([...l.resources, changes.links[1]]);
  expect(enhancements(enhanced)?.capacity).toBe(0);
  expect(accept(enhanced).resources).toEqual(enhanced.resources);
  expect(
    enhancements({
      ...l,
      skillId: 'missing',
      notes: { ...l.notes, days: [{ ...l.notes.days[0], skillId: 'missing' }] },
    }),
  ).toBeUndefined();
});
it('keeps additional practice optional, editable and subject to submission checks', () => {
  const l = make();
  l.notes.days[0].example!.answer = 'Teacher response';
  const changes = enhancements(l)!;
  expect(changes.days[0].aid).toBeUndefined();
  expect(changes.days[0].practice?.visual?.kind).toBe('Data chart');
  const updated = applyEnhancements(l, changes, new Set([0]), new Set());
  if (!('days' in updated.notes)) throw Error('Expected a weekly plan');
  const day = updated.notes.days[0];
  expect(day.example!.answer).toBe('Teacher response');
  expect(ready(updated)).toBe(true);
  day.supplements![0].example!.task = ' ';
  expect(ready(updated)).toBe(false);
  day.supplements = [{}];
  expect(lessonSchema.safeParse(updated).success).toBe(false);
});
it('offers the graph alongside an existing teacher diagram without changing board notes', () => {
  const l = make([graph]);
  const d = l.notes.days[0];
  d.visual = { kind: 'Concept map', terms: 'Library,Science,Maths', caption: 'My diagram' };
  d.board = 'My table';
  const merged = accept(l);
  expect(merged.notes.days[0]).toMatchObject({
    ...d,
    supplements: [{ visual: { kind: 'Data chart' } }],
  });
  expect(accept(merged)).toEqual(merged);
});
