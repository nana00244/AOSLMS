import { planSkill } from './topic';
import { readTopic } from './topicId';
import { type Skill } from '../recovery/content';
import type { Lesson } from './types';
import { weekly } from './schedule';
import { generateAid } from './teachingAids';
import { createWeek, diagramFor } from './weeklyPlan';
import {
  maxSupplements,
  type Day,
  type TeachingAid,
  type WeeklyNotes,
  type Visual,
} from './validation';

type Suggestion = { skill: Skill; aid?: TeachingAid; practice?: TeachingAid };

// Documents saved before the weekly planner have either one set of phases or
// two explicit sets. Upgrade their structure only when the teacher accepts.
function periods(lesson: Lesson, generated: WeeklyNotes): WeeklyNotes {
  const old = lesson.notes;
  if ('topic' in old) return weekly(old);
  const { objective, materials, ...phases } = old;
  const { focus, board } = generated.days[0];
  return {
    ...generated,
    objective,
    materials,
    days: [{ ...phases, focus, board, skillId: lesson.skillId }],
  };
}

function samePicture(a: Visual, b: Visual) {
  if (a.photo || a.kind !== b.kind) return false;
  // A changed caption or a relabelled map is still the teacher's version.
  if (b.kind !== 'Data chart') return true;
  const x = a.chart,
    y = b.chart;
  return (
    !!x &&
    !!y &&
    x.type === y.type &&
    x.title === y.title &&
    JSON.stringify(x.rows.map((r) => r.values)) === JSON.stringify(y.rows.map((r) => r.values))
  );
}
function hasExample(saved: TeachingAid[], model: NonNullable<TeachingAid['example']>) {
  return saved.some(
    ({ example: e }) =>
      e &&
      (e.task.trim() === model.task.trim() ||
        (e.answer.trim() === model.answer.trim() && e.method.trim() === model.method.trim())),
  );
}

function missing(day: Day, fresh: Required<TeachingAid>): TeachingAid | undefined {
  const saved = [day, ...(day.supplements ?? [])];
  const example = hasExample(saved, fresh.example) ? undefined : fresh.example;
  const visual = saved.some((a) => a.visual && samePicture(a.visual, fresh.visual))
    ? undefined
    : fresh.visual;
  // Worked steps are drawn directly from the accompanying example.
  if (!example && visual?.kind === 'Worked steps' && (day.visual || !day.example)) return;
  if (example || visual) return { ...(example && { example }), ...(visual && { visual }) };
}

function linkKey(value: string) {
  try {
    return new URL(value.trim()).href;
  } catch {
    return value.trim();
  }
}

export function enhancements(lesson: Lesson) {
  const old = lesson.notes;
  const ids =
    'days' in old
      ? old.days.map((d) => d.skillId ?? lesson.skillId)
      : Array<string>('topic' in old ? 2 : 1).fill(lesson.skillId);
  const slots = ids.map((id) => planSkill(id, lesson.subject));
  if (!slots.every((s): s is Skill => !!s && s.subject === lesson.subject)) return;
  const fresh = createWeek(
    lesson,
    slots,
    lesson.week,
    lesson.date,
    new Map(
      'days' in old
        ? old.days.flatMap((d) =>
            d.reading ? [[d.skillId ?? lesson.skillId, d.reading] as const] : [],
          )
        : [],
    ),
  );
  if (!('days' in fresh.notes)) return;
  const notes = periods(lesson, fresh.notes);
  const existing = new Set(lesson.resources.map((r) => linkKey(r.url)));
  const links = fresh.resources.filter((r) => !existing.has(linkKey(r.url)));
  const used: TeachingAid[] = [
    ...fresh.notes.days,
    ...notes.days.flatMap((d) => [d, ...(d.supplements ?? [])]),
  ];
  const days: Suggestion[] = fresh.notes.days.map((d, i) => {
    const skill = slots[i],
      day = notes.days[i];
    if ((day.supplements?.length ?? 0) >= maxSupplements) return { skill };
    const aid = missing(day, { example: d.example!, visual: d.visual! });
    if (aid || readTopic(skill.id)) return { skill, aid };
    // A plan already using the latest aids can still take another demonstration.
    // Skip examples in other periods, even when indicators are interleaved.
    const base = diagramFor(skill, notes.keywords);
    for (let n = 0; n < 5; n++) {
      const next = generateAid(skill, n, base);
      if (next.visual.kind === 'Data chart') {
        if (used.some((a) => a.visual && samePicture(a.visual, next.visual))) continue;
        // A different data set can reuse the same question wording.
        used.push(next);
        return { skill, practice: next };
      }
      if (hasExample(used, next.example)) continue;
      const practice = missing(day, next);
      used.push(next);
      return { skill, practice };
    }
    return { skill };
  });
  return { notes, days, links, capacity: Math.max(0, 12 - lesson.resources.length) };
}

export type Enhancements = NonNullable<ReturnType<typeof enhancements>>;

function addAid(day: Day, aid: TeachingAid): Day {
  if ((day.example && aid.example) || (day.visual && aid.visual)) {
    return { ...day, supplements: [...(day.supplements ?? []), aid] };
  }
  return { ...day, ...aid };
}

export function applyEnhancements(
  lesson: Lesson,
  changes: Enhancements,
  selectedDays: Set<number>,
  selectedLinks: Set<string>,
): Lesson {
  const links = changes.links.filter((r) => selectedLinks.has(r.url)).slice(0, changes.capacity);
  let updated = false;
  const days = changes.notes.days.map((day, i) => {
    const { aid, practice } = changes.days[i];
    const selected = aid ?? practice;
    if (!selectedDays.has(i) || !selected) return day;
    updated = true;
    return addAid(day, selected);
  });
  if (!updated && !links.length) return lesson;
  return {
    ...lesson,
    notes: updated ? { ...changes.notes, days } : lesson.notes,
    resources: links.length ? [...lesson.resources, ...links] : lesson.resources,
  };
}
