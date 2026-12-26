import type { Snapshot } from './model.ts';
import { learnerSkills } from '../learnerProfile/skillsModel.ts';
import {
  band,
  percentage,
  skillLabels,
  addDays,
  effectivePlans,
  isIntervention,
  validResult,
  withdrawnBaseline,
} from '../recovery/outcomes.ts';
import { validReply } from '../learnerProfile/familyModel.ts';

export type Impact = ReturnType<typeof schoolImpact>;
export type TermImpact = {
  school: string;
  year: string;
  term: number;
  published_at: string;
  metrics: Impact;
  shared: boolean;
};
export const rate = (a: number, b: number) => (b ? Math.round((100 * a) / b) + '%' : '—');
export function schoolImpact(s: Snapshot, room = '', subject = '') {
  const date = s.asOf.slice(0, 10),
    since = addDays(date, -42);
  const pupils = s.pupils.filter((p) => !room || p.classId === room);
  const roster = new Map(pupils.map((p) => [p.id, p.classId]));
  const eligible = (r: { studentId: string; classId: string; subject: string }) =>
    roster.get(r.studentId) === r.classId && (!subject || r.subject === subject);
  const plans = s.plans.filter(eligible);
  const checks = s.attempts.filter(
    (a) =>
      roster.has(a.studentId) && (!subject || skillLabels.get(a.lessonId)?.subject === subject),
  );
  const indexed = <T extends { studentId: string }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) {
      const a = m.get(r.studentId) ?? [];
      a.push(r);
      m.set(r.studentId, a);
    }
    return m;
  };
  const byPlan = indexed(plans),
    byCheck = indexed(checks);
  const m = {
    learners: pupils.length,
    missing: 0,
    stale: 0,
    recent: 0,
    immediate: 0,
    gaps: 0,
    affected: 0,
    awaiting: 0,
    planned: 0,
    delivered: 0,
    due: 0,
    checked: 0,
    onTime: 0,
    improved: 0,
    recovered: 0,
    failed: 0,
    overdue: 0,
    retentionDue: 0,
    retentionChecked: 0,
    retained: 0,
    home: 0,
    replied: 0,
    taught: 0,
    assessed: 0,
    insufficient: 0,
    excluded: 0,
  };
  const assessed = new Set<string>();
  for (const pupil of pupils) {
    const rows = learnerSkills(
      pupil,
      byPlan.get(pupil.id) ?? [],
      byCheck.get(pupil.id) ?? [],
      date,
    );
    if (!rows.length) m.missing++;
    else if (!rows.some((r) => r.latest.date >= since)) m.stale++;
    else m.recent++;
    const gaps = rows.filter((r) => band(r.latest) !== 'On track');
    if (gaps.length) m.affected++;
    m.gaps += gaps.length;
    if (gaps.some((r) => band(r.latest) === 'Reteach')) m.immediate++;
    if (gaps.some((r) => !r.support.some((p) => !p.document.retention))) m.awaiting++;
    if (rows.length && rows.every((r) => r.timeline.length < 2)) m.insufficient++;
    for (const r of rows) assessed.add(JSON.stringify([pupil.classId, r.skill.id]));
  }
  for (const plan of effectivePlans(plans).filter(isIntervention)) {
    const d = plan.document;
    if (d.reviewedOn > date) continue;
    if (withdrawnBaseline(plans, d.baseline)) {
      m.excluded++;
      continue;
    }
    m.planned++;
    if (d.deliveredOn && d.deliveredOn <= date) m.delivered++;
    if (d.reassessOn > date) continue;
    m.due++;
    const r = d.reassessment;
    if (!d.deliveredOn || !validResult(r) || r.date < d.reassessOn || r.date > date) {
      if (d.reassessOn < date) m.overdue++;
      continue;
    }
    m.checked++;
    if (r.date === d.reassessOn) m.onTime++;
    if (percentage(r) > percentage(d.baseline)) m.improved++;
    else m.failed++;
    if (percentage(r) >= 80) m.recovered++;
    if (d.retainOn > date) continue;
    m.retentionDue++;
    if (validResult(d.retention) && d.retention.date >= d.retainOn && d.retention.date <= date) {
      m.retentionChecked++;
      if (percentage(r) >= 80 && percentage(d.retention) >= 80) m.retained++;
    }
  }
  const entries = s.family.filter((e) => eligible(e) && !e.pending && e.date <= date);
  const home = new Map(entries.filter((e) => e.kind === 'Activity').map((e) => [e.id, e]));
  m.home = home.size;
  m.replied = new Set(
    entries
      .filter((e) => e.kind === 'Response' && e.replyTo && validReply(e, home.get(e.replyTo)))
      .map((e) => e.replyTo),
  ).size;
  const taught = new Set(
    (s.taught ?? [])
      .filter(
        (t) =>
          (!room || room === t.classId) && (!subject || subject === t.subject) && t.date <= date,
      )
      .map((t) => JSON.stringify([t.classId, t.skillId])),
  );
  m.taught = taught.size;
  m.assessed = [...taught].filter((t) => assessed.has(t)).length;
  return m;
}
