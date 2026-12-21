import { choices, coverageFor, type Decision, type Coverage, type Taught } from './decisions';
import type { Student, User } from '../data';
import type { EvidenceSet } from '../learnerProfile/api';
import { validReply, type FamilyLink } from '../learnerProfile/familyModel';
import { profileAccess } from '../learnerProfile/permissions';
import { learnerSkills, type SkillRecord } from '../learnerProfile/skillsModel';
import {
  skillLabels as skillById,
  band,
  nextStep,
  percentage,
  type Intervention,
} from '../recovery/outcomes';
const title = (skill: SkillRecord['skill']) => skill.code + ' · ' + skill.sub_strand;

export type Snapshot = Pick<EvidenceSet, 'plans' | 'attempts' | 'asOf'> & {
  pupils: Pick<Student, 'id' | 'classId'>[];
  family: FamilyLink[];
  taught?: Taught[];
  gapStarts?: { studentId: string; skillId: string; since: string }[];
};
export const labels = {
  all: 'All actions',
  immediate: 'Immediate support',
  gap: 'Unresolved gaps',
  overdue: 'Overdue checks',
  family: 'Awaiting family',
  review: 'Review approach',
};
export type Category = keyof typeof labels;
export type Action = {
  key: string;
  student: Student;
  subject: string;
  topic: string;
  categories: Category[];
  evidence: string;
  detail?: string;
  due?: string;
  stage: string;
  action: string;
  href: string;
  profile: string;
  gapSince?: string;
  event?: string;
  evidenceAt?: string;
  skillId?: string;
  decision?: Decision;
  history?: Decision[];
  ownerId?: string;
  missedStart?: boolean;
  needsDecision?: boolean;
};
function byStudent<T extends { studentId: string }>(rows: T[]) {
  const result = new Map<string, T[]>();
  for (const row of rows) {
    const list = result.get(row.studentId) ?? [];
    list.push(row);
    result.set(row.studentId, list);
  }
  return result;
}
function skillActions(student: Student, row: SkillRecord, day: string, since?: string): Action[] {
  const { skill, latest, support } = row;
  const gap = band(latest) !== 'On track';
  const current = [...support].sort(
    (a, b) =>
      b.document.reviewedOn.localeCompare(a.document.reviewedOn) ||
      (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
  )[0];
  const open: (Intervention | undefined)[] = support.filter((p) => !p.document.retention);
  if (gap && !open.length) open.push(undefined);
  return open.map((plan) => {
    const categories: Category[] = ['all'];
    const d = plan?.document;
    const step = d && nextStep(d);
    const stage = step?.stage ?? 'Plan support';
    const params = new URLSearchParams({
      student: student.id,
      subject: skill.subject,
      skill: skill.id,
    });
    const profile = '/learner-profile?' + params;
    let detail;
    if (gap && (!plan || open[0] === plan)) {
      categories.push('gap');
      if (band(latest) === 'Reteach') categories.push('immediate');
      const intervention = current?.document;
      const outcome = intervention?.retention ?? intervention?.reassessment;
      if (intervention && outcome && (!plan || current === plan)) {
        const before = percentage(intervention.baseline),
          after = percentage(outcome);
        const check = intervention.retention ? 'Retention' : 'Reassessment';
        const prior = intervention.reassessment && percentage(intervention.reassessment);
        const regression = !!intervention.retention && prior !== undefined && after < prior;
        if (after < 80 && percentage(latest) <= after && (after <= before || regression)) {
          categories.push('review');
          detail = regression
            ? 'Retention fell from ' + prior + '% to ' + after + '%'
            : check + ' ' + after + '% vs ' + before + '% before support';
        }
      }
    }
    if (step && stage !== 'Teach' && step.date < day) categories.push('overdue');
    params.set('tab', plan ? 'follow-up' : 'groups');
    if (plan) params.set('plan', plan.id);
    return {
      evidenceAt: latest.recordedAt,
      skillId: skill.id,
      ownerId: d?.ownerId,
      key: JSON.stringify([student.id, skill.id, plan?.id]),
      gapSince: categories.includes('gap') && since && since <= latest.date ? since : undefined,
      event: row.correctedAt ? latest.recordedAt + '|' + row.correctedAt : latest.recordedAt,
      student,
      subject: skill.subject,
      topic: title(skill),
      categories,
      stage,
      due: step?.date,
      detail,
      evidence: latest.source + ' · ' + percentage(latest) + '% · ' + latest.date,
      action: !plan
        ? 'Review group'
        : stage === 'Teach'
          ? 'Record lesson'
          : step && step.date > day
            ? 'View plan'
            : stage === 'Retention'
              ? 'Check retention'
              : 'Reassess',
      href: '/learning-recovery?' + params,
      profile,
    };
  });
}

function priority(a: Action, day: string) {
  if (a.categories.includes('overdue')) return 0;
  if (a.categories.includes('review')) return 1;
  if (a.categories.includes('immediate')) return 2;
  if (a.due && a.due <= day) return 3;
  return a.categories.includes('gap') ? 4 : 5;
}

export function dashboard(
  user: User,
  students: Student[],
  snapshot: Snapshot,
  local: FamilyLink[],
  day: string,
  year: string,
  term?: number,
  termStart?: string,
) {
  const rooms = new Map(snapshot.pupils.map((s) => [s.id, s.classId]));
  const roster = students.filter((s) => s.status === 'Active' && profileAccess(user, s.classId));
  const visible = roster.filter((s) => rooms.get(s.id) === s.classId);
  const plans = byStudent(snapshot.plans);
  const attempts = byStudent(snapshot.attempts);
  const starts = byStudent(snapshot.gapStarts ?? []);
  const links = new Map(snapshot.family.map((e) => [e.id, e]));
  for (const e of local)
    if (!links.has(e.id) && e.year === year) links.set(e.id, { ...e, pending: true });
  const family = byStudent([...links.values()]);
  const actions: Action[] = [];
  const coverage: Coverage[] = [];
  let checked = 0,
    pending = 0;
  for (const student of visible) {
    const { id, classId } = student;
    const allowed = (e: { classId: string; subject: string }) =>
      e.classId === classId && profileAccess(user, classId, e.subject);
    const records = learnerSkills(
      student,
      (plans.get(id) ?? []).filter(allowed),
      (attempts.get(id) ?? []).filter((a) => {
        const skill = skillById.get(a.lessonId);
        return skill && profileAccess(user, classId, skill.subject);
      }),
      day,
    );
    if (records.length) checked++;
    const ages = new Map(starts.get(id)?.map((e) => [e.skillId, e.since]));
    const scopedPlans = (plans.get(id) ?? []).filter(allowed);
    const targets = coverageFor(
      user,
      student,
      records,
      scopedPlans,
      snapshot.taught ?? [],
      year,
      day,
      term,
      termStart,
    );
    coverage.push(...targets);
    for (const c of targets) {
      const d = c.decision?.document;
      if (!d || !['Stale', 'Unassessed'].includes(c.state)) continue;
      const url = new URLSearchParams({ student: id, skill: c.skillId, subject: c.subject });
      actions.push({
        key: 'baseline:' + c.decision!.id,
        student,
        subject: c.subject,
        topic: skillById.get(c.skillId)!.code,
        stage: 'Baseline',
        due: d.start,
        categories: ['all'],
        evidence: c.state + ' · ' + c.source,
        action: 'Run diagnostic',
        profile: '/learner-profile?' + url,
        href: '/learning-recovery?' + url,
        ownerId: d.ownerId,
        decision: c.decision,
      });
    }
    for (const row of records) {
      const history = choices(scopedPlans, row.skill.id, year, 'Gap');
      for (const a of skillActions(student, row, day, ages.get(row.skill.id))) {
        const choice = history[0];
        a.history = history;
        if (
          a.categories.includes('gap') &&
          choice &&
          choice.document.evidenceAt === row.latest.recordedAt
        ) {
          a.decision = choice;
          a.ownerId = choice.document.ownerId;
          a.event += '|' + choice.id;
          if (a.stage === 'Plan support') {
            a.due = choice.document.start;
            if (choice.document.route === 'Further diagnostic') {
              a.href = a.profile.replace('learner-profile', 'learning-recovery');
              a.action = 'Run diagnostic';
            }
          }
          if (a.stage === 'Plan support') {
            a.missedStart = choice.document.start < day;
          }
        }
        const handover = choices(scopedPlans, row.skill.id, year, 'Handover', term)[0];
        if (
          handover &&
          (!choice || !a.decision || (handover.updatedAt ?? '') > (choice.updatedAt ?? ''))
        ) {
          a.ownerId = handover.document.ownerId;
          a.event = (a.event ?? '') + '|' + handover.id;
          a.evidence += ' · Handover approved';
        }
        if (a.stage === 'Teach' && a.due && a.due < day) a.missedStart = true;
        a.needsDecision =
          a.categories.includes('gap') &&
          !a.decision &&
          (!a.ownerId || a.categories.includes('review'));
        actions.push(a);
      }
    }
    const entries = (family.get(id) ?? []).filter(allowed);
    const answered = new Set<string>();
    for (const e of entries) {
      if (e.pending && e.kind !== 'Conversation') pending++;
      if (e.kind === 'Response' && e.replyTo && validReply(e, links.get(e.replyTo)))
        answered.add(e.replyTo);
    }
    for (const e of entries) {
      if (e.kind !== 'Activity' || answered.has(e.id)) continue;
      const call =
        e.callOn &&
        e.year === year &&
        !entries.some(
          (row) =>
            row.delivery?.activity === e.id && row.channel === 'Phone' && row.date >= e.callOn!,
        );
      const skill = e.skillId && skillById.get(e.skillId);
      const params = new URLSearchParams({ student: id, tab: 'family', activity: e.id });
      if (skill && skill.subject === e.subject) params.set('skill', skill.id);
      actions.push({
        key: 'activity:' + e.id,
        student,
        subject: e.subject,
        topic: skill && skill.subject === e.subject ? title(skill) : 'Home activity',
        categories: ['all', 'family'],
        stage: call ? 'Telephone follow-up' : 'Family reply',
        due: call ? e.callOn : e.due,
        evidence: [
          'Home activity',
          e.date,
          entries
            .filter((x) => x.delivery?.activity === e.id)
            .sort((a, b) => b.delivery!.at.localeCompare(a.delivery!.at))[0]?.delivery?.status,
          e.pending ? 'On device' : '',
        ]
          .filter(Boolean)
          .join(' · '),
        action: call ? 'Check consent and log call' : 'Record reply',
        href: '/learner-profile?' + params,
        profile: '/learner-profile?' + new URLSearchParams({ student: id }),
      });
    }
  }
  actions.sort(
    (a, b) =>
      priority(a, day) - priority(b, day) ||
      (a.due ?? '9999').localeCompare(b.due ?? '9999') ||
      a.student.name.localeCompare(b.student.name) ||
      a.key.localeCompare(b.key),
  );
  return {
    actions,
    coverage,
    checked,
    pending,
    covered: visible.length,
    missing: roster.length - visible.length,
  };
}
export function learnerCount(rows: Action[], category: Category = 'all') {
  return new Set(rows.filter((a) => a.categories.includes(category)).map((a) => a.student.id)).size;
}
