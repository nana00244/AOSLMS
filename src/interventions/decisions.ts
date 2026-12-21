import { z } from 'zod';
import type { PlanRecord } from '../studyApi.ts';
import type { Student, User } from '../data.ts';
import { profileAccess } from '../learnerProfile/permissions.ts';
import { band, skillLabels, addDays } from '../recovery/outcomes.ts';
import type { SkillRecord } from '../learnerProfile/skillsModel.ts';

export const routes = [
  'Individual lesson',
  'Small group',
  'Further diagnostic',
  'Monitor',
  'Alternative strategy',
  'Refer to headteacher',
  'Baseline check',
] as const;
export const decisionSchema = z.strictObject({
  kind: z.literal('decision'),
  purpose: z.enum(['Gap', 'Baseline', 'Mastery', 'Handover']),
  year: z.string().min(1).max(30),
  term: z.number().int().min(1).max(3),
  skillId: z.string().min(1).max(200),
  ownerId: z.string().min(1).max(200),
  route: z.enum([...routes, 'Mastery confirmed', 'More evidence needed', 'Transfer support']),
  start: z.iso.date(),
  review: z.iso.date(),
  reason: z.string().trim().min(3).max(500),
  evidenceAt: z.iso.datetime({ offset: true }).optional(),
  previousId: z.uuid().optional(),
});
export type Decision = PlanRecord & { document: z.infer<typeof decisionSchema> };
export function choices(
  plans: PlanRecord[],
  skillId: string,
  year: string,
  purpose: 'Baseline' | 'Gap' | 'Mastery' | 'Handover',
  term?: number,
) {
  return plans
    .filter(
      (p): p is Decision =>
        p.document.kind === 'decision' &&
        p.document.purpose === purpose &&
        p.document.skillId === skillId &&
        p.document.year === year &&
        (purpose === 'Gap' || purpose === 'Handover' || !term || p.document.term === term),
    )
    .sort((a, b) => (b.updatedAt ?? 'z').localeCompare(a.updatedAt ?? 'z'));
}
export type Taught = {
  year: string;
  term: number;
  classId: string;
  skillId: string;
  subject: string;
  date: string;
};
export type Coverage = {
  student: Student;
  subject: string;
  skillId: string;
  state: 'Unassessed' | 'Stale' | 'Needs support' | 'On track';
  last?: string;
  recordedAt?: string;
  previous?: Decision;
  taught?: string;
  decision?: Decision;
  source: string;
};
export const ageLimit = 42;
const catalogue = new Map<string, Map<string, string>>();
for (const skill of skillLabels.values()) {
  const grade = skill.code.match(/^B([1-9])\./)?.[1];
  if (!grade) continue;
  const subjects = catalogue.get(grade) ?? new Map<string, string>();
  if (!subjects.has(skill.subject)) subjects.set(skill.subject, skill.id);
  catalogue.set(grade, subjects);
}
export function coverageFor(
  user: User,
  student: Student,
  records: SkillRecord[],
  plans: PlanRecord[],
  taught: Taught[],
  year: string,
  day: string,
  term?: number,
  termStart?: string,
) {
  const targets = new Map<string, string>(),
    room = student.classId;
  for (const t of taught) {
    if (
      t.classId !== room ||
      t.year !== year ||
      (term && t.term !== term) ||
      t.date > day ||
      skillLabels.get(t.skillId)?.subject !== t.subject ||
      !profileAccess(user, room, t.subject)
    )
      continue;
    if ((targets.get(t.skillId) ?? '') < t.date) targets.set(t.skillId, t.date);
  }
  const level = Number(room.match(/\d+/)?.[0]);
  const grade = /nursery|kindergarten|^kg|^shs|pre-school/i.test(room)
    ? ''
    : String(level + (/JHS|junior high/i.test(room) && level <= 3 ? 6 : 0));
  const recorded = new Map(records.map((r) => [r.skill.id, r]));
  const subjects = new Set([...targets.keys()].map((id) => skillLabels.get(id)?.subject));
  for (const [subject, id] of catalogue.get(grade) ?? []) {
    if (subjects.has(subject) || !profileAccess(user, room, subject)) continue;
    const newest = records
      .filter((r) => r.skill.subject === subject)
      .sort((a, b) => b.latest.date.localeCompare(a.latest.date))[0];
    targets.set(newest?.skill.id ?? id, '');
  }
  for (const p of plans)
    if (
      p.document.kind === 'decision' &&
      p.document.year === year &&
      p.document.purpose === 'Baseline' &&
      (!term || p.document.term === term) &&
      !targets.has(String(p.document.skillId))
    )
      targets.set(String(p.document.skillId), '');
  const rows: Coverage[] = [];
  for (const [skillId, taughtOn] of targets) {
    const skill = skillLabels.get(skillId);
    if (!skill || !profileAccess(user, room, skill.subject)) continue;
    const latest = recorded.get(skillId)?.latest;
    const decision = choices(plans, skillId, year, 'Baseline', term)[0];
    const beforeEntry = !!latest && !!student.enrolled && latest.date < student.enrolled;
    const stale =
      latest &&
      (beforeEntry ||
        (termStart && latest.date < termStart) ||
        latest.date < taughtOn ||
        latest.date < addDays(day, -ageLimit));
    const state = !latest
      ? 'Unassessed'
      : stale
        ? 'Stale'
        : band(latest) === 'On track'
          ? 'On track'
          : 'Needs support';
    rows.push({
      student,
      subject: skill.subject,
      skillId,
      state,
      previous: decision,
      recordedAt: latest?.recordedAt,
      last: latest?.date,
      taught: taughtOn || undefined,
      source: taughtOn
        ? 'Taught indicator'
        : student.enrolled && student.enrolled >= addDays(day, -28)
          ? 'New enrolment'
          : 'Subject baseline',
      decision:
        decision && (!latest || decision.document.evidenceAt === latest.recordedAt)
          ? decision
          : undefined,
    });
  }
  return rows;
}
export function approach(subject: string, topic: string) {
  if (/fraction/i.test(topic))
    return 'Fold two paper strips into halves and quarters. Ask the learner to show equal lengths and explain the match before trying new fractions.';
  if (subject === 'Mathematics')
    return 'Model the problem using counters, then draw it and ask the learner to explain a different example.';
  if (/English|Language/i.test(subject))
    return 'Read a short passage together, ask for an oral retelling, then try a new passage independently.';
  return 'Check the earlier concept with two oral questions, demonstrate with a familiar local example and ask the learner to explain a new example.';
}
