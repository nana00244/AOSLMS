import { readTopic } from './topicId';
import { createWeek } from './weeklyPlan';
import { indicatorIds } from './types';
import { skillById, type Skill } from '../recovery/content';
import type { Lesson, Plan, Question, Notes } from './types';
import { addDays } from '../recovery/model';
export const stages: Record<Plan['status'], string> = {
  draft: 'Draft',
  submitted: 'In review',
  returned: 'Changes requested',
  approved: 'Approved',
  taught: 'Taught',
};
export const labels: Record<keyof Notes, string> = {
  objective: 'Learning objective',
  materials: 'Teaching and learning materials',
  starter: 'Starter and prior knowledge',
  teaching: 'Modelling and guided practice',
  support: 'Extra support',
  core: 'Independent practice',
  extension: 'Extension challenge',
  plenary: 'Exit check and reflection',
};
export const keys = Object.keys(labels) as (keyof Notes)[];
export const fixed = (p: Plan) => p.status === 'approved' || p.status === 'taught';
export const skillTitle = (id: string) => {
  const topic = readTopic(id);
  if (topic) return 'Teacher topic · ' + topic.topic;
  const s = skillById.get(id);
  return s ? s.code + ' · ' + s.sub_strand : id;
};
export type Context = Pick<Lesson, 'year' | 'term' | 'classId' | 'subject'>;
export function createLesson(
  ctx: Context,
  skill: Skill,
  week: number,
  date: string,
  days = 2,
): Lesson {
  return createWeek(
    ctx,
    Array.from({ length: days }, () => skill),
    week,
    date,
  );
}
export function copyLesson(p: Plan, ctx: Context, week = p.week, date = p.date): Lesson {
  const { minutes, skillId, notes, questions, resources } = p;
  const { classId, subject, year, term } = ctx;
  return {
    classId,
    subject,
    year,
    term,
    week,
    date,
    minutes,
    skillId,
    notes,
    questions,
    resources,
  };
}
export function nextSlot(plans: Plan[]) {
  const last = plans.at(-1);
  return {
    week: last ? Math.min(last.week + 1, 52) : 1,
    date: last ? addDays(last.date, 7) : new Date().toISOString().slice(0, 10),
  };
}
export function coverage(plans: Plan[]) {
  const planned = new Set(plans.flatMap(indicatorIds).filter((id) => !readTopic(id))).size;
  const taught = new Set(
    plans
      .filter((p) => p.status === 'taught')
      .flatMap(indicatorIds)
      .filter((id) => !readTopic(id)),
  ).size;
  return { planned, taught, percent: planned ? Math.round((100 * taught) / planned) : 0 };
}
export function combine(plans: Plan[]) {
  const prompts = new Set<string>();
  const questions: Question[] = [];
  for (const p of plans.filter(fixed)) {
    for (const q of p.questions) {
      const key = JSON.stringify([q.prompt.trim(), q.options]);
      if (prompts.has(key)) continue;
      prompts.add(key);
      questions.push({ ...q, id: p.id + ':' + q.id });
    }
  }
  return questions;
}
export function defaultLevel(room: string, levels: string[]) {
  const match = room.match(/(?:basic|primary|jhs|b)\s*([1-9])/i);
  const number = match && Number(match[1]) + (/^jhs/i.test(match[0]) ? 6 : 0);
  return levels.find((l) => l.match(/\d+/)?.[0] === String(number)) ?? levels[0];
}
