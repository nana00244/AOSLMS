import { evidenceSource, type Mapping } from './mapping.ts';
import { isWeekday } from '../schoolDays.ts';
import type { PlanRecord } from '../studyApi.ts';
import index from './skillIndex.json' with { type: 'json' };
// Share the validated evidence rules with the edge function and the staff home screen
// without loading the question packs or teacher marking guides.
export const skillLabels = new Map(
  index.map(([id, subject, code, sub_strand]) => [id, { id, subject, code, sub_strand }]),
);
export type Result = {
  feedback?: 'Helpful' | 'Needs adapting' | 'Try a different method';
  date: string;
  correct: number;
  total: number;
  recordedAt: string;
  missedIds?: string[];
  itemIds?: string[];
  formVersion?: number;
  mapping?: Mapping;
};
export type Evidence = Result & {
  studentId: string;
  skillId: string;
  source: Mapping['activity'] | 'Learning Hub' | 'Diagnostic' | 'Reassessment' | 'Retention';
};
export type Calendar = { vacation?: string; reopening?: string; schoolClosures?: string[] };
export const reasons = [
  'Learner absent',
  'School closure',
  'Lesson cancelled',
  'Teacher unavailable',
  'Other timetable change',
] as const;
export type Move = {
  stage: 'Teach' | 'Reassessment' | 'Retention';
  from: string;
  to: string;
  on: string;
  reason: (typeof reasons)[number];
  by: string;
};
export type Support = {
  review?: import('./review.ts').Review;
  moves?: Move[];
  teachOn?: string;
  ownerId?: string;
  kind: 'support';
  skillId: string;
  baseline: Evidence;
  reviewedOn: string;
  reviewedBy: string;
  lesson: string;
  reassessOn: string;
  retainOn: string;
  deliveredOn?: string;
  reassessment?: Result;
  retention?: Result;
};
export type Intervention = PlanRecord & { document: Support };

export function addDays(date: string, days: number) {
  const day = new Date(date + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}
function validDay(day: unknown): day is string {
  return (
    typeof day === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    addDays(day, 0) === day
  );
}
export function validResult(value: unknown): value is Result {
  const r = value as Result;
  return (
    !!r &&
    validDay(r.date) &&
    typeof r.recordedAt === 'string' &&
    Number.isFinite(Date.parse(r.recordedAt)) &&
    Number.isInteger(r.correct) &&
    Number.isInteger(r.total) &&
    r.correct >= 0 &&
    r.total > 0 &&
    r.correct <= r.total &&
    ((r.itemIds === undefined && r.formVersion === undefined) ||
      (r.formVersion === 1 &&
        Array.isArray(r.itemIds) &&
        r.itemIds.length === r.total &&
        new Set(r.itemIds).size === r.total &&
        r.itemIds.every((id) => typeof id === 'string' && id.length > 0))) &&
    (r.missedIds === undefined ||
      (Array.isArray(r.missedIds) &&
        r.missedIds.length === r.total - r.correct &&
        r.missedIds.every(
          (id) => typeof id === 'string' && (!r.itemIds || r.itemIds.includes(id)),
        ) &&
        new Set(r.missedIds).size === r.missedIds.length))
  );
}
export function isIntervention(plan: PlanRecord): plan is Intervention {
  const d = plan.document;
  return (
    d.kind === 'support' &&
    typeof d.skillId === 'string' &&
    skillLabels.get(d.skillId)?.subject === plan.subject &&
    typeof d.lesson === 'string' &&
    typeof d.reviewedBy === 'string' &&
    validResult(d.baseline) &&
    validDay(d.reviewedOn) &&
    validDay(d.reassessOn) &&
    validDay(d.retainOn) &&
    (!d.deliveredOn || validDay(d.deliveredOn)) &&
    (!d.reassessment || validResult(d.reassessment)) &&
    (!d.retention || validResult(d.retention))
  );
}

export const percentage = (r: Result) => Math.round((r.correct * 100) / r.total);
// Resolve a frozen approval snapshot against its original assessment for display
// and calculations only. The recorded approval itself is immutable.
export function effectivePlans(plans: PlanRecord[]) {
  const key = (p: PlanRecord, source: string, r: Result) =>
    JSON.stringify([
      p.classId,
      p.studentId,
      p.subject,
      p.document.skillId,
      source,
      r.date,
      r.recordedAt,
    ]);
  const results = new Map<string, Result>();
  for (const p of plans) {
    for (const [field, source] of [
      ['result', 'Diagnostic'],
      ['reassessment', 'Reassessment'],
      ['retention', 'Retention'],
    ]) {
      const r = p.document[field];
      if (validResult(r))
        results.set(key(p, field === 'result' ? evidenceSource(r) : source, r), r);
    }
  }
  return plans.map((p) => {
    if (!isIntervention(p)) return p;
    const b = p.document.baseline;
    if (b.studentId !== p.studentId || b.skillId !== p.document.skillId) return p;
    const current = results.get(key(p, b.source, b));
    if (!current || (current.correct === b.correct && current.total === b.total)) return p;
    return {
      ...p,
      document: {
        ...p.document,
        baseline: { ...current, studentId: p.studentId, skillId: b.skillId, source: b.source },
      },
    };
  });
}
export function withdrawnBaseline(plans: PlanRecord[], baseline: Evidence) {
  return (
    !!baseline.mapping?.assignmentId &&
    plans.some(
      (p) =>
        p.studentId === baseline.studentId &&
        p.document.kind === 'withdrawn' &&
        p.document.skillId === baseline.skillId &&
        validResult(p.document.previous) &&
        p.document.previous.recordedAt === baseline.recordedAt,
    )
  );
}
export function band(r?: Result) {
  if (!r) return 'Unchecked';
  if (percentage(r) < 50) return 'Reteach';
  if (percentage(r) < 80) return 'Guided practice';
  return 'On track';
}

export function nextStep(d: Support) {
  if (!d.deliveredOn) return { stage: 'Teach', date: d.teachOn ?? d.reviewedOn } as const;
  if (!d.reassessment) return { stage: 'Reassessment', date: d.reassessOn } as const;
  if (!d.retention) return { stage: 'Retention', date: d.retainOn } as const;
  return { stage: 'Complete', date: d.retention.date } as const;
}

export function schoolDay(day: string, calendar: Calendar = {}) {
  return (
    isWeekday(day) &&
    !calendar.schoolClosures?.includes(day) &&
    !(
      calendar.vacation &&
      calendar.reopening &&
      day >= calendar.vacation &&
      day < calendar.reopening
    )
  );
}
export function nextSchoolDay(day: string, calendar: Calendar = {}) {
  for (let i = 0; i < 740; i++) {
    if (schoolDay(day, calendar)) return day;
    day = addDays(day, 1);
  }
  throw Error('Review school calendar dates.');
}
export function reschedule(
  d: Support,
  on: string,
  to: string,
  reason: Move['reason'],
  by: string,
  calendar: Calendar = {},
): Support {
  const { stage, date } = nextStep(d);
  if (
    stage === 'Complete' ||
    (reason === 'Learner absent' && date > on) ||
    !validDay(to) ||
    to <= date ||
    to <= on ||
    !schoolDay(to, calendar) ||
    !reasons.includes(reason) ||
    !by.trim()
  )
    throw Error('Choose a later teaching day and provide a reason.');
  const moves = [...(d.moves ?? []), { stage, from: date, to, on, reason, by }];
  if (stage === 'Retention') return { ...d, moves, retainOn: to };
  const reassessOn = stage === 'Teach' ? nextSchoolDay(addDays(to, 7), calendar) : to;
  const earliest = addDays(reassessOn, 14);
  return {
    ...d,
    moves,
    ...(stage === 'Teach' ? { teachOn: to } : {}),
    reassessOn,
    retainOn: nextSchoolDay(d.retainOn < earliest ? earliest : d.retainOn, calendar),
  };
}
export function recordDelivery(d: Support, date: string, today: string, calendar: Calendar = {}) {
  if (d.deliveredOn || !validDay(date) || date < d.reviewedOn || date > today)
    throw new Error('Enter the date the lesson was taught, from review to today.');
  const reassessOn = nextSchoolDay(
    date >= d.reassessOn ? addDays(date, 7) : d.reassessOn,
    calendar,
  );
  const earliest = addDays(reassessOn, 14);
  return {
    ...d,
    deliveredOn: date,
    reassessOn,
    retainOn: nextSchoolDay(d.retainOn < earliest ? earliest : d.retainOn, calendar),
  };
}

export function recordFollowUp(
  d: Support,
  result: Result,
  today: string,
  calendar: Calendar = {},
): Support {
  const { stage, date } = nextStep(d);
  if (
    (stage !== 'Reassessment' && stage !== 'Retention') ||
    !validResult(result) ||
    result.date < date ||
    result.date > today
  )
    throw new Error('Check the score and date. Record the result on or after its due date.');
  if (stage === 'Reassessment') {
    const earliest = addDays(result.date, 14);
    return {
      ...d,
      reassessment: result,
      retainOn: nextSchoolDay(d.retainOn < earliest ? earliest : d.retainOn, calendar),
    };
  }
  return { ...d, retention: result };
}

export function exposures(plans: PlanRecord[], studentId: string, skillId: string) {
  const seen = new Set<string>();
  for (const p of plans) {
    if (p.studentId !== studentId || p.document.skillId !== skillId) continue;
    for (const r of [
      p.document.result,
      p.document.baseline,
      p.document.reassessment,
      p.document.retention,
    ]) {
      if (validResult(r)) for (const id of r.itemIds ?? []) seen.add(id);
    }
  }
  return seen;
}
