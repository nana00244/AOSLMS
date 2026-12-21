import { evidenceSource } from '../recovery/mapping.ts';
import { today, type Student } from '../data.ts';
import type { PlanRecord } from '../studyApi.ts';
import type { HubAttempt } from '../learningHub/types.ts';
import { skillLabels as skillById } from '../recovery/outcomes.ts';
import {
  band,
  effectivePlans,
  withdrawnBaseline,
  isIntervention,
  nextStep,
  percentage,
  validResult,
  type Evidence,
  type Intervention,
} from '../recovery/outcomes.ts';

export type SkillRecord = {
  skill: NonNullable<ReturnType<typeof skillById.get>>;
  latest: Evidence;
  timeline: Evidence[];
  support: Intervention[];
  due: number;
  correctedAt?: string;
};

const byEventDate = (a: Evidence, b: Evidence) =>
  b.date.localeCompare(a.date) || Date.parse(b.recordedAt) - Date.parse(a.recordedAt);

function includeCorrection(row: SkillRecord, p: PlanRecord) {
  const stamp = p.correctedAt ?? p.corrections?.at(-1)?.at;
  if (stamp && (!row.correctedAt || stamp > row.correctedAt)) row.correctedAt = stamp;
}

export function learnerSkills(
  student: Pick<Student, 'id'>,
  plans: PlanRecord[],
  attempts: HubAttempt[],
  asOf = today(),
): SkillRecord[] {
  const records = new Map<string, SkillRecord>();
  const seen = new Set<string>();
  function enter(event: Evidence) {
    const skill = skillById.get(event.skillId);
    if (!skill || event.studentId !== student.id || !validResult(event) || event.date > asOf)
      return;
    // The same result can appear as both an original assessment and a plan baseline.
    const key = JSON.stringify([
      skill.id,
      event.source,
      event.date,
      Date.parse(event.recordedAt),
      event.correct,
      event.total,
    ]);
    const row =
      records.get(skill.id) ??
      ({ skill, latest: event, timeline: [], support: [], due: 0 } as SkillRecord);
    if (!seen.has(key)) {
      seen.add(key);
      row.timeline.push(event);
      records.set(skill.id, row);
    }
    return row;
  }
  for (const a of attempts) {
    if (a.studentId !== student.id || !Number.isFinite(Date.parse(a.createdAt))) continue;
    enter({
      source: 'Learning Hub',
      skillId: a.lessonId,
      studentId: a.studentId,
      correct: a.correct,
      total: a.total,
      recordedAt: a.createdAt,
      date: new Date(a.createdAt).toISOString().slice(0, 10),
    });
  }
  const handled = new Set<string>();
  for (const p of effectivePlans(plans)) {
    if (p.studentId !== student.id || handled.has(p.id)) continue;
    const doc = p.document;
    if (typeof doc?.skillId !== 'string' || skillById.get(doc.skillId)?.subject !== p.subject)
      continue;
    const identity = { studentId: p.studentId, skillId: doc.skillId };
    if (doc.kind === 'check' && validResult(doc.result)) {
      const checked = enter({ ...doc.result, ...identity, source: evidenceSource(doc.result) });
      if (checked) includeCorrection(checked, p);
      handled.add(p.id);
      continue;
    }
    if (!isIntervention(p)) continue;
    const d = p.document;
    const { baseline: b, reassessment, retention } = d;
    if (
      b.studentId !== p.studentId ||
      b.skillId !== d.skillId ||
      !['Diagnostic', 'Learning Hub', 'Reassessment', 'Retention', evidenceSource(b)].includes(
        b.source,
      ) ||
      b.date > d.reviewedOn ||
      d.reviewedOn > asOf ||
      d.reassessOn <= d.reviewedOn ||
      d.retainOn <= d.reassessOn ||
      (d.deliveredOn &&
        (d.deliveredOn < d.reviewedOn || d.deliveredOn > asOf || d.deliveredOn >= d.reassessOn)) ||
      (reassessment &&
        (!d.deliveredOn ||
          reassessment.date < d.reassessOn ||
          reassessment.date > asOf ||
          reassessment.date >= d.retainOn)) ||
      (retention && (!reassessment || retention.date < d.retainOn || retention.date > asOf))
    )
      continue;
    const row = withdrawnBaseline(plans, b)
      ? (records.get(b.skillId) ??
        (reassessment
          ? enter({ ...reassessment, ...identity, source: 'Reassessment' })
          : undefined))
      : enter(b);
    if (!row) continue;
    handled.add(p.id);
    row.support.push(p);
    includeCorrection(row, p);
    const step = nextStep(d);
    if (step.stage !== 'Complete' && step.date <= asOf) row.due++;
    if (reassessment) enter({ ...reassessment, ...identity, source: 'Reassessment' });
    if (retention) enter({ ...retention, ...identity, source: 'Retention' });
  }
  for (const row of records.values()) {
    row.timeline.sort(byEventDate);
    row.latest = row.timeline[0];
    row.support.sort(
      (a, b) =>
        Number(!!a.document.retention) - Number(!!b.document.retention) ||
        b.document.reviewedOn.localeCompare(a.document.reviewedOn),
    );
  }
  // Put due teaching and follow-ups first, even after an improved reassessment.
  return [...records.values()].sort(
    (a, b) =>
      Number(!!b.due) - Number(!!a.due) ||
      percentage(a.latest) - percentage(b.latest) ||
      byEventDate(a.latest, b.latest) ||
      a.skill.id.localeCompare(b.skill.id),
  );
}

// The current gap begins after the most recent on-track result. A later low
// score adds evidence, but does not restart the clock.
export function openSince(row: SkillRecord) {
  let first: string | undefined;
  for (const result of row.timeline) {
    if (band(result) === 'On track') break;
    first = result.date;
  }
  return first;
}

export function skillSummary(
  student: Student,
  plans: PlanRecord[],
  attempts: HubAttempt[],
  asOf = today(),
) {
  const rows = learnerSkills(student, plans, attempts, asOf);
  const strong = rows.filter((row) => band(row.latest) === 'On track').length;
  return {
    gaps: rows.length - strong,
    strong,
    due: rows.reduce((sum, row) => sum + row.due, 0),
    firstSkillId: rows[0]?.skill.id ?? '',
  };
}

export function confidence(timeline: Evidence[]) {
  const latest = timeline[0];
  if (!latest?.itemIds?.length)
    return {
      label: 'Limited',
      detail: 'No item history for the latest result. Confirm with an independent check.',
    };
  const past = new Set(timeline.slice(1).flatMap((r) => r.itemIds ?? []));
  const repeated = latest.itemIds.filter((id) => past.has(id)).length;
  if (repeated)
    return {
      label: 'Repeated items',
      detail:
        repeated + ' previously marked question(s). Check transfer before confirming mastery.',
    };
  const independent = timeline.slice(1).some((r) => r.itemIds?.length && r.date !== latest.date);
  return independent
    ? {
        label: 'Independent checks',
        detail:
          'Different recorded items on separate days. Review accuracy, context and retention.',
      }
    : {
        label: 'Limited',
        detail: 'One recorded form or one day only. A later check gives better evidence.',
      };
}
