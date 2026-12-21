import { useState } from 'react';
import { Button, Field } from '../components/ui';
import { today, type Student } from '../data';
import { useStore } from '../store';
import { choices, type Decision } from '../interventions/decisions';
import { queueDecision } from '../recovery/offline';
import { addDays, nextSchoolDay } from '../recovery/outcomes';
import { confidence, type SkillRecord } from './skillsModel';
import type { PlanRecord } from '../studyApi';

export function Mastery({
  student,
  row,
  plans,
}: {
  student: Student;
  row: SkillRecord;
  plans: PlanRecord[];
}) {
  const {
    user,
    data: { settings },
  } = useStore();
  const [notice, say] = useState(''),
    [busy, lock] = useState(false);
  const { skill, latest, timeline, correctedAt } = row;
  const prior = choices(
    plans.filter((p) => p.studentId === student.id && p.classId === student.classId),
    skill.id,
    settings.year,
    'Mastery',
    settings.term,
  )[0];
  const current =
    prior?.document.evidenceAt === latest.recordedAt &&
    (!correctedAt || Date.parse(correctedAt) < Date.parse(prior.updatedAt ?? ''));
  const c = confidence(timeline);
  if (!user || student.status !== 'Active') return null;
  return (
    <section className="lr-stack">
      <h4>Evidence confidence · {c.label}</h4>
      <small>
        {c.detail} Checks describe recorded worksheets only. A high mark alone does not confirm
        mastery.
      </small>
      {current ? (
        <p>
          <b>{prior.document.route}</b> · {prior.document.reason}
        </p>
      ) : (
        <p>{prior ? 'Evidence changed. Review again.' : 'Awaiting teacher review.'}</p>
      )}
      <details>
        <summary>Review mastery</summary>
        <form
          className="lr-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const values = new FormData(e.currentTarget);
            const reason = String(values.get('reason')).trim();
            if (reason.length < 3) return say('Give a reason for your judgement.');
            if (!latest.recordedAt) return;
            const start = nextSchoolDay(today(), settings);
            const p: Decision = {
              id: crypto.randomUUID(),
              studentId: student.id,
              classId: student.classId,
              subject: skill.subject,
              document: {
                kind: 'decision',
                purpose: 'Mastery',
                year: settings.year,
                term: settings.term,
                ownerId: user.id,
                skillId: skill.id,
                route:
                  values.get('decision') === 'yes' ? 'Mastery confirmed' : 'More evidence needed',
                start,
                review: nextSchoolDay(addDays(start, 14), settings),
                previousId: prior?.id,
                evidenceAt: latest.recordedAt,
                reason,
              },
            };
            lock(true);
            try {
              await queueDecision(user, p);
              say('Review recorded on this device. The school history updates after sync.');
            } catch (e) {
              say(e instanceof Error ? e.message : 'Could not record the decision.');
            } finally {
              lock(false);
            }
          }}
        >
          <Field label="Teacher judgement">
            <select name="decision">
              <option value="wait">More evidence needed</option>
              <option value="yes">Mastery confirmed</option>
            </select>
          </Field>
          <Field label="Evidence for your judgement">
            <textarea name="reason" required minLength={3} maxLength={500} />
          </Field>
          <small>
            This records your professional judgement separately from marks. Existing follow-up
            checks stay scheduled.
          </small>
          <Button type="submit" disabled={busy}>
            Save mastery review
          </Button>
        </form>
      </details>
      {notice && <small role="status">{notice}</small>}
    </section>
  );
}
