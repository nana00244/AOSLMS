import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store';
import { profileAccess } from '../learnerProfile/permissions';
import { localRecovery, type Local } from './offline';
import { skillLabels, validResult } from './outcomes';
import type { User, Student } from '../data';

export function visibleEvidence(local: Local, user: User, year: string, students: Student[]) {
  const scope = JSON.stringify([user.id, user.role, user.classes, user.classAllowedSubjects, year]);
  const current = local.copy?.scope === scope;
  const roster = new Map(students.filter((s) => s.status === 'Active').map((s) => [s.id, s]));
  const items = new Map<
    string,
    { student: Student; subject: string; description: string; blocked: boolean }
  >();
  for (const c of local.queue) {
    const plan = c.plan;
    if (!plan || (plan.document.kind === 'decision' ? plan.document.year !== year : !current))
      continue;
    const student = roster.get(plan.studentId);
    if (
      !student ||
      student.classId !== plan.classId ||
      !profileAccess(user, plan.classId, plan.subject)
    )
      continue;
    const d = plan.document,
      skill = skillLabels.get(String(d.skillId));
    if (!skill || skill.subject !== plan.subject) continue;
    const score = d.retention ?? d.reassessment ?? d.result;
    const stage =
      d.kind === 'decision'
        ? String(d.route) + ' · ' + String(d.start)
        : d.retention
          ? 'Retention'
          : d.reassessment
            ? 'Reassessment'
            : d.result
              ? ((validResult(d.result) ? d.result.mapping?.activity : undefined) ?? 'Diagnostic')
              : d.deliveredOn
                ? 'Lesson delivered'
                : 'Support plan';
    const description =
      skill.code +
      ' · ' +
      skill.sub_strand +
      ' · ' +
      stage +
      (validResult(score) ? ' ' + score.correct + '/' + score.total + ' · ' + score.date : '');
    items.set(plan.id, {
      student,
      subject: plan.subject,
      description,
      blocked: !!c.blocked || !!items.get(plan.id)?.blocked,
    });
  }
  return [...items.values()];
}
// Keep provisional results visible beside the confirmed action list. A local
// success must not remove a due check or close an official intervention.
export function PendingEvidence({
  learner,
  room,
  subject,
  compact,
}: {
  learner?: string;
  room?: string;
  subject?: string;
  compact?: boolean;
}) {
  const { user, data } = useStore();
  const [state, set] = useState<{ key: string; local: Local }>();
  const key =
    user &&
    JSON.stringify([
      user.id,
      user.role,
      user.classes,
      user.classAllowedSubjects,
      data.settings.year,
    ]);
  useEffect(() => {
    if (!user || !key) return;
    let active = true,
      version = 0;
    const read = () => {
      const request = ++version;
      void localRecovery(user).then(
        (local) => {
          if (active && request === version) set({ key, local });
        },
        () => {
          if (active) set(undefined);
        },
      );
    };
    read();
    const events = ['aos-recovery-changed', 'aos-recovery-synced', 'focus'];
    events.forEach((e) => window.addEventListener(e, read));
    return () => {
      active = false;
      events.forEach((e) => window.removeEventListener(e, read));
    };
  }, [key]);
  if (!state || state.key !== key || !user) return null;
  const rows = visibleEvidence(state.local, user, data.settings.year, data.students).filter(
    (r) =>
      (!learner || r.student.id === learner) &&
      (!room || room === r.student.classId) &&
      (!subject || subject === r.subject),
  );
  if (!rows.length) return null;
  return (
    <section aria-label="Pending learning evidence" className="pending-evidence">
      <strong>
        {rows.length} {rows.length === 1 ? 'record' : 'records'} on this device
      </strong>
      <p>School results and follow-up dates stay in effect until confirmation.</p>
      {rows.slice(0, compact ? 3 : 20).map((r, i) => (
        <p key={i}>
          <b>{r.blocked ? 'Review conflict' : 'Awaiting sync'}</b> · {r.student.name} ·{' '}
          {r.student.classId} · {r.description}
        </p>
      ))}
      <Link to="/learning-recovery">Review in Learning recovery</Link>
    </section>
  );
}
