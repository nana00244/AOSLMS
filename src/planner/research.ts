import { invokeBackend } from '../backend';
import { type Skill } from '../recovery/content';
import { lessonPhoto } from './diagram';
import { planSkill } from './topic';
import { createWeek, planSkills } from './weeklyPlan';
import { readingSchema, type Reading } from './validation';
import type { Lesson } from './types';

async function find(skill: Skill, classId: string, userId: string) {
  const result = await invokeBackend(
    'learning-hub',
    {
      action: 'lesson-research',
      classId,
      subject: skill.subject,
      id: skill.id,
      level: skill.level,
      topic: (skill.sub_strand || skill.strand).slice(0, 200),
      goal: skill.objective?.slice(0, 900) || '',
      standard: skill.content_standard?.slice(0, 900) || '',
    },
    userId,
  );
  const parsed = readingSchema.safeParse(result?.reading);
  if (!parsed.success) return;
  const image = result.image;
  if (
    typeof image?.photo === 'string' &&
    image.photo.length < 1100000 &&
    /^data:image\/(jpeg|webp|png);base64,/.test(image.photo)
  ) {
    try {
      const [header, body] = image.photo.split(',');
      const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
      const photo = await lessonPhoto(
        new File([bytes], 'illustration', { type: header.slice(5, -7) }),
      );
      const full = readingSchema.safeParse({ ...parsed.data, image: { ...image, photo } });
      if (full.success) return full.data;
    } catch {
      /* An unsupported image must not discard a useful source. */
    }
  }
  return parsed.data;
}

export function withResearch(l: Lesson, results: Map<string, Reading>, fresh: boolean): Lesson {
  if (!('days' in l.notes) || !results.size) return l;
  const original = l.notes.days;
  const slots = original.map((d) => planSkill(d.skillId || l.skillId, l.subject)!);
  let next = l;
  if (fresh) {
    const generated = createWeek(l, slots, l.week, l.date, results);
    if ('days' in generated.notes) {
      const days = generated.notes.days.map((day, i) => ({
        ...day,
        additions: original[i].additions,
        reading: undefined,
      }));
      next = { ...l, notes: { ...generated.notes, days }, questions: generated.questions };
    }
  }
  if (!('days' in next.notes)) return l;
  const used = new Set(original.filter((d) => d.reading).map((d) => d.skillId || l.skillId));
  let room = 480000 - JSON.stringify(next).length;
  if (room < 0) return l;
  const days = next.notes.days.map((day, i) => {
    const id = slots[i].id;
    let reading = results.get(id);
    if (used.has(id) || !reading) return day;
    used.add(id);
    if (JSON.stringify(reading).length + 16 > room) reading = { ...reading, image: undefined };
    const size = JSON.stringify(reading).length + 16;
    if (size > room) return day;
    room -= size;
    return { ...day, reading };
  });
  return { ...next, notes: { ...next.notes, days } };
}
export function missingSources(l: Lesson) {
  const notes = l.notes;
  if (!('days' in notes)) return [];
  return planSkills(l).filter(
    (s) => !notes.days.some((d) => (d.skillId || l.skillId) === s.id && d.reading),
  );
}
export async function researchLessons(
  lessons: Lesson[],
  userId: string,
  progress: (text: string) => void,
  fresh = true,
) {
  const queue = [
    ...new Map(
      lessons.flatMap((l) =>
        missingSources(l).map((s) => [s.id, { s, classId: l.classId }] as const),
      ),
    ).values(),
  ];
  const total = queue.length;
  if (!total) return lessons;
  const results = new Map<string, Reading>();
  let done = 0;
  const report = () =>
    progress('Searching for teaching materials · ' + done + ' of ' + total + ' topics complete');
  report();
  async function worker() {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const reading = await find(item.s, item.classId, userId).catch(() => undefined);
      if (reading) results.set(item.s.id, reading);
      done++;
      report();
    }
  }
  await Promise.all(Array.from({ length: Math.min(total, 3) }, worker));
  progress('');
  return lessons.map((l) => withResearch(l, results, fresh));
}
