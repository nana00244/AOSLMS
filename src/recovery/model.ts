import type { PlanRecord } from '../studyApi';
import type { HubAttempt, HubAssignment } from '../learningHub/types';
import type { Student } from '../data';
import { skillById, type Skill } from './content';

export type Result = {
  date: string;
  correct: number;
  total: number;
  recordedAt: string;
  missedIds?: string[];
};
export type Evidence = Result & {
  studentId: string;
  skillId: string;
  source: 'Learning Hub' | 'Diagnostic' | 'Reassessment' | 'Retention';
};
export type Support = {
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
    (r.missedIds === undefined ||
      (Array.isArray(r.missedIds) &&
        r.missedIds.length === r.total - r.correct &&
        r.missedIds.every((id) => typeof id === 'string') &&
        new Set(r.missedIds).size === r.missedIds.length))
  );
}
export function isIntervention(plan: PlanRecord): plan is Intervention {
  const d = plan.document;
  return (
    d.kind === 'support' &&
    typeof d.skillId === 'string' &&
    skillById.get(d.skillId)?.subject === plan.subject &&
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
export function band(r?: Result) {
  if (!r) return 'Unchecked';
  if (percentage(r) < 50) return 'Reteach';
  if (percentage(r) < 80) return 'Guided practice';
  return 'On track';
}

export const evidenceKey = (studentId: string, skillId: string) =>
  JSON.stringify([studentId, skillId]);
export function latestEvidence(
  students: Student[],
  subject: string,
  attempts: HubAttempt[],
  plans: PlanRecord[],
) {
  const latest = new Map<string, Evidence>();
  const roster = new Set(students.map((s) => s.id));
  function add(r: Evidence) {
    if (
      !roster.has(r.studentId) ||
      !validResult(r) ||
      skillById.get(r.skillId)?.subject !== subject
    )
      return;
    const key = evidenceKey(r.studentId, r.skillId);
    const previous = latest.get(key);
    if (
      !previous ||
      r.date > previous.date ||
      (r.date === previous.date && Date.parse(r.recordedAt) > Date.parse(previous.recordedAt))
    )
      latest.set(key, r);
  }
  for (const a of attempts) {
    if (!Number.isFinite(Date.parse(a.createdAt))) continue;
    add({
      studentId: a.studentId,
      skillId: a.lessonId,
      date: new Date(a.createdAt).toISOString().slice(0, 10),
      recordedAt: a.createdAt,
      correct: a.correct,
      total: a.total,
      source: 'Learning Hub',
    });
  }
  for (const plan of plans) {
    const d = plan.document;
    if (plan.subject !== subject || typeof d.skillId !== 'string') continue;
    const key = { studentId: plan.studentId, skillId: d.skillId };
    if (d.kind === 'check' && validResult(d.result))
      add({ ...d.result, ...key, source: 'Diagnostic' });
    if (isIntervention(plan)) {
      const { baseline, reassessment, retention } = plan.document;
      // Preserve the reviewed baseline even if it drops out of the Hub summary.
      add({ ...baseline, ...key });
      if (reassessment) add({ ...reassessment, ...key, source: 'Reassessment' });
      if (retention) add({ ...retention, ...key, source: 'Retention' });
    }
  }
  return latest;
}

export type Group = { skill: Skill; level: string; students: Evidence[] };
export function suggestGroups(latest: Map<string, Evidence>, plans: Intervention[]) {
  const active = new Set(
    plans
      .filter((p) => !p.document.retention)
      .map((p) => evidenceKey(p.studentId, p.document.skillId)),
  );
  const groups: Group[] = [];
  const current = new Map<string, Group>();
  for (const result of [...latest.values()].sort((a, b) => percentage(a) - percentage(b))) {
    const skill = skillById.get(result.skillId);
    if (
      !skill ||
      percentage(result) >= 80 ||
      active.has(evidenceKey(result.studentId, result.skillId))
    )
      continue;
    const level = band(result);
    const key = skill.id + ':' + level;
    let group = current.get(key);
    if (!group || group.students.length >= 6) {
      group = { skill, level, students: [] };
      groups.push(group);
      current.set(key, group);
    }
    group.students.push(result);
  }
  return groups;
}

export function pendingPractice(
  assignments: HubAssignment[],
  attempts: HubAttempt[],
  studentId: string,
  lessonId: string,
  today: string,
) {
  return assignments.find(
    (a) =>
      a.lessonId === lessonId &&
      a.dueDate >= today &&
      (!a.studentIds.length || a.studentIds.includes(studentId)) &&
      !attempts.some((t) => t.studentId === studentId && t.assignmentId === a.id),
  );
}

export function nextStep(d: Support) {
  if (!d.deliveredOn) return { stage: 'Teach', date: d.reviewedOn } as const;
  if (!d.reassessment) return { stage: 'Reassessment', date: d.reassessOn } as const;
  if (!d.retention) return { stage: 'Retention', date: d.retainOn } as const;
  return { stage: 'Complete', date: d.retention.date } as const;
}

export function recordDelivery(d: Support, date: string, today: string) {
  if (d.deliveredOn || !validDay(date) || date < d.reviewedOn || date > today)
    throw new Error('Enter the date the lesson was taught, from review to today.');
  const reassessOn = date >= d.reassessOn ? addDays(date, 7) : d.reassessOn;
  const earliest = addDays(reassessOn, 14);
  return {
    ...d,
    deliveredOn: date,
    reassessOn,
    retainOn: d.retainOn < earliest ? earliest : d.retainOn,
  };
}

export function recordFollowUp(d: Support, result: Result, today: string): Support {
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
    return { ...d, reassessment: result, retainOn: d.retainOn < earliest ? earliest : d.retainOn };
  }
  return { ...d, retention: result };
}
export function impact(plans: Intervention[], stage: 'reassessment' | 'retention') {
  let count = 0,
    change = 0,
    onTrack = 0;
  for (const { document: d } of plans) {
    const result = d[stage];
    if (!result) continue;
    count++;
    change += percentage(result) - percentage(d.baseline);
    if (percentage(result) >= 80) onTrack++;
  }
  return { count, onTrack, meanChange: count ? Math.round(change / count) : null };
}
