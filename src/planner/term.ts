import { planSkill } from './topic';
import { type Skill } from '../recovery/content';
import { addDays } from '../recovery/model';
import { createWeek } from './weeklyPlan';
import type { Context } from './model';
import type { Lesson, Plan } from './types';
import type { TermScheme } from './validation';

export type SchemeWeek = TermScheme['weeks'][number];
export type SchemeRow = {
  week: number;
  date: string;
  kind: SchemeWeek['kind'];
  remarks: string;
  lesson?: Lesson;
  plan?: Plan;
};

export function emptyWeek(periods: number): SchemeWeek {
  return { kind: 'Teaching', slots: Array(periods).fill(''), remarks: '' };
}
export function resizeSlots(slots: string[], count: number) {
  return Array.from({ length: count }, (_, i) => slots[i] ?? slots.at(-1) ?? '');
}
export function teaches(w: SchemeWeek) {
  return w.kind === 'Teaching' || w.kind === 'Revision';
}

// Fill empty periods only. Suggest successive curriculum codes, repeating one
// indicator within each week for guided practice unless the teacher changes it.
export function fillScheme(
  s: TermScheme,
  options: Skill[],
  first: number,
  plans: Plan[],
): TermScheme {
  let next = first;
  const occupied = new Set(plans.map((p) => p.week));
  return {
    ...s,
    weeks: s.weeks.map((w, i) => {
      if (!teaches(w) || occupied.has(i + 1) || !w.slots.includes('') || !options.length) return w;
      const id = w.slots.find(Boolean) || options[next++ % options.length].id;
      return { ...w, slots: w.slots.map((k) => k || id) };
    }),
  };
}

export function termRows(ctx: Context, s: TermScheme, plans: Plan[]): SchemeRow[] {
  return s.weeks.flatMap<SchemeRow>((w, i) => {
    const week = i + 1,
      date = s.start && s.start <= '9998-12-31' ? addDays(s.start, i * 7) : '';
    const base = { week, date, kind: w.kind, remarks: w.remarks };
    const existing = plans.filter((p) => p.week === week);
    if (existing.length)
      return existing.map((plan) => ({ ...base, date: plan.date, plan, lesson: plan }));
    if (
      !teaches(w) ||
      !date ||
      w.slots.some((id) => planSkill(id, ctx.subject)?.subject !== ctx.subject)
    )
      return [base];
    const lesson = createWeek(
      ctx,
      w.slots.map((k) => planSkill(k, ctx.subject)!),
      week,
      date,
    );
    lesson.minutes = s.minutes;
    if ('days' in lesson.notes && (w.kind === 'Revision' || w.remarks.trim())) {
      const first = lesson.notes.days[0];
      first.additions = [
        {
          title: w.kind === 'Revision' ? 'Revision' : 'Teacher notes',
          body: [
            w.kind === 'Revision'
              ? 'Ask learners to recall a previous example, compare solutions and correct a common mistake.'
              : '',
            w.remarks.trim(),
          ]
            .filter(Boolean)
            .join('\n'),
        },
      ];
    }
    return [{ ...base, lesson }];
  });
}
