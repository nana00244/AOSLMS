import type { Student } from '../data';
import type { EvidenceSet } from './api';
import type { FamilyEntry } from './familyModel';
import { useStore } from '../store';
import { Schedule } from '../interventions/Coordination';
import { choices } from '../interventions/decisions';
import { band, nextStep, percentage } from '../recovery/outcomes';
import { learnerSkills } from './skillsModel';
import { skillById } from '../recovery/content';
import { strategies } from '../recovery/pathways';
import { Link } from 'react-router-dom';

export function Handover({
  student,
  plans,
  attempts,
  recommendations,
  waiting,
}: { student: Student; waiting: FamilyEntry[] } & Pick<
  EvidenceSet,
  'plans' | 'attempts' | 'recommendations'
>) {
  const {
    user,
    data: { settings },
  } = useStore();
  const rows = learnerSkills(student, plans, attempts).filter(
    (r) => band(r.latest) !== 'On track' || r.support.some((p) => !p.document.retention),
  );
  const previous = [...new Set(plans.map((p) => p.originClass).filter(Boolean))];
  return (
    <details className="coord-history lp-handover">
      <summary>
        Start-of-year handover · {rows.length} skills to follow up · {waiting.length} family replies
        pending
      </summary>
      <p>
        {settings.year} · {student.classId}{' '}
        {previous.length > 0 && ' · Continued from ' + previous.join(', ')}
      </p>
      <small>
        Only work in your assigned subjects is shown. A change of teacher does not start a new
        assessment or change the original dates.
      </small>
      {waiting.map((e) => (
        <p key={e.id}>
          {e.subject} · {e.channel} · Return by {e.due} ·{' '}
          <Link
            to={
              '/learner-profile?' +
              new URLSearchParams({ student: student.id, tab: 'family', activity: e.id })
            }
          >
            Follow up with family
          </Link>
        </p>
      ))}
      {rows.map((row) => {
        const { skill, latest, support } = row,
          prior = choices(plans, skill.id, settings.year, 'Handover', settings.term)[0];
        const open = support.filter((p) => !p.document.retention);
        const full = skillById.get(skill.id)!;
        const prev = recommendations?.find(
          (p) => p.skillId === skill.id && p.subject === skill.subject,
        );
        const local = plans.find(
          (p) =>
            p.document.kind === 'decision' &&
            p.document.skillId === skill.id &&
            p.document.purpose === 'Gap',
        );
        const url = new URLSearchParams({
          student: student.id,
          skill: skill.id,
          subject: skill.subject,
          tab: open.length ? 'follow-up' : 'groups',
        });
        return (
          <article key={skill.id}>
            <b>
              {skill.subject} · {skill.code} · {skill.sub_strand}
            </b>
            <p>
              {band(latest)} · {percentage(latest)}% · {latest.source} · {latest.date}
            </p>
            {support.map((p) => {
              const d = p.document,
                step = nextStep(d),
                result = d.retention ?? d.reassessment;
              return (
                <p key={p.id}>
                  {p.originClass ?? p.classId} · {d.reviewedBy} ·{' '}
                  {d.review?.method ?? d.lesson.slice(0, 130)}{' '}
                  {result && ' · ' + percentage(d.baseline) + '% → ' + percentage(result) + '%'}{' '}
                  {result?.feedback} ·{' '}
                  <b>
                    {step.stage}
                    {step.stage !== 'Complete' && ' by ' + step.date}
                  </b>
                </p>
              );
            })}
            {prev && (
              <p>
                {prev.from} · {prev.year} · {prev.route} · {prev.reason}
              </p>
            )}
            {local && <p>Last decision · {String(local.document.reason)}</p>}
            <p>Start here · {strategies(full)[0].demo}</p>
            <Link to={'/learning-recovery?' + url}>
              {open.length ? 'Continue planned support' : 'Review teaching group'}
            </Link>
            {user?.role === 'Administrator' && student.status === 'Active' ? (
              <Schedule
                purpose="Handover"
                student={student}
                subject={skill.subject}
                skillId={skill.id}
                current={prior}
                previous={prior}
                evidenceAt={latest.recordedAt}
              />
            ) : (
              prior && (
                <p>
                  {prior.document.ownerId === user?.id
                    ? 'Assigned to you'
                    : 'Assigned to a colleague'}{' '}
                  · {prior.document.reason} · Review {prior.document.review}
                </p>
              )
            )}
          </article>
        );
      })}
      {!rows.length && !waiting.length && <p>No outstanding work in the available records.</p>}
    </details>
  );
}
