import { evidenceSource } from './mapping';
import type { PlanRecord } from '../studyApi';
import type { HubAttempt, HubAssignment } from '../learningHub/types';
import type { Student } from '../data';
import { skillById, type Skill } from './content';

import {
  band,
  effectivePlans,
  withdrawnBaseline,
  percentage,
  isIntervention,
  validResult,
  type Evidence,
  type Intervention,
} from './outcomes';
export * from './outcomes';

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
  for (const plan of effectivePlans(plans)) {
    const d = plan.document;
    if (plan.subject !== subject || typeof d.skillId !== 'string') continue;
    const key = { studentId: plan.studentId, skillId: d.skillId };
    if (d.kind === 'check' && validResult(d.result))
      add({ ...d.result, ...key, source: evidenceSource(d.result) });
    if (isIntervention(plan)) {
      const { baseline, reassessment, retention } = plan.document;
      // Preserve the reviewed baseline even if it drops out of the Hub summary.
      if (!withdrawnBaseline(plans, baseline)) add({ ...baseline, ...key });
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
