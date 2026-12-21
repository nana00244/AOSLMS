import { Mastery } from './Mastery';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { today, type Student } from '../data';
import type { PlanRecord } from '../studyApi';
import type { HubAttempt } from '../learningHub/types';
import { skillById, prerequisite, title, lessonDraft, type Skill } from '../recovery/content';
import { band, nextStep, percentage, type Result, type Support } from '../recovery/model';
import { learnerSkills } from './skillsModel';
import './skills.css';

type Props = {
  student: Student;
  plans: PlanRecord[];
  attempts: HubAttempt[];
  focus: string;
  onFocus: (skillId: string) => void;
};
const score = (r: Result) => r.correct + '/' + r.total + ' · ' + percentage(r) + '%';
const dayLabel = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
function day(value: string) {
  return <time dateTime={value}>{dayLabel.format(new Date(value))}</time>;
}
function followUp(result: Result | undefined, due: string, baseline: Result) {
  if (!result) return <>Scheduled for {day(due)}</>;
  const change = percentage(result) - percentage(baseline);
  return (
    <>
      {day(result.date)} · {score(result)} ·{' '}
      {change === 0
        ? 'No change'
        : (change > 0 ? '+' : '') +
          change +
          ' percentage ' +
          (Math.abs(change) === 1 ? 'point' : 'points')}{' '}
      from baseline
    </>
  );
}

function Plan({ d, asOf }: { d: Support; asOf: string }) {
  const step = nextStep(d);
  const open = step.stage !== 'Complete';
  return (
    <section className="uls-plan">
      <h4>
        {open
          ? step.stage === 'Teach'
            ? 'Ready to teach'
            : step.stage + ' check'
          : 'Completed intervention'}
        {open && (
          <span data-due={step.date <= asOf}>
            {step.stage === 'Teach'
              ? 'Approved'
              : step.date === asOf
                ? 'Due today'
                : step.date < asOf
                  ? 'Overdue'
                  : 'Due'}{' '}
            · {day(step.date)}
          </span>
        )}
      </h4>
      <p>
        Reviewed by {d.reviewedBy} on {day(d.reviewedOn)}
      </p>
      <details>
        <summary>Approved lesson</summary>
        <p className="uls-text">{d.lesson}</p>
      </details>
      <dl>
        <div>
          <dt>Baseline</dt>
          <dd>
            {day(d.baseline.date)} · {score(d.baseline)}
          </dd>
        </div>
        <div>
          <dt>Lesson</dt>
          <dd>{d.deliveredOn ? <>Taught {day(d.deliveredOn)}</> : 'Delivery pending'}</dd>
        </div>
        <div>
          <dt>Reassessment</dt>
          <dd>{followUp(d.reassessment, d.reassessOn, d.baseline)}</dd>
        </div>
        <div>
          <dt>Retention</dt>
          <dd>{followUp(d.retention, d.retainOn, d.baseline)}</dd>
        </div>
      </dl>
    </section>
  );
}

export function Skills({ student, plans, attempts, focus, onFocus }: Props) {
  const asOf = today();
  const rows = useMemo(
    () => learnerSkills(student, plans, attempts, asOf),
    [student, plans, attempts, asOf],
  );
  const selected = rows.find((r) => r.skill.id === focus) ?? rows[0];
  function link(tab: 'diagnostic' | 'groups' | 'follow-up', label: string, skill: Skill) {
    const params = new URLSearchParams({
      student: student.id,
      subject: skill.subject,
      skill: skill.id,
      tab,
    });
    return (
      <Link to={'/learning-recovery?' + params}>
        {label}
        <ArrowUpRight size={15} aria-hidden />
      </Link>
    );
  }
  if (!selected)
    return (
      <section className="uls">
        <h2>Skills and interventions</h2>
        <p>
          No linked skill checks are available for this learner. An unchecked skill has no score.
          Start with a short diagnostic.
        </p>
        <Link
          to={
            '/learning-recovery?' + new URLSearchParams({ student: student.id, tab: 'diagnostic' })
          }
        >
          Choose a diagnostic
        </Link>
      </section>
    );
  const { latest, support, timeline } = selected;
  const skill = skillById.get(selected.skill.id)!;
  const hasGap = band(latest) !== 'On track';
  const open = support.some((p) => !p.document.retention);
  const prior = hasGap ? prerequisite(skill) : undefined;
  const priorScore = rows.find((r) => r.skill.id === prior?.skill.id)?.latest;
  return (
    <section className="uls">
      <h2>Skills and interventions</h2>
      <p>
        Choose a NaCCA indicator to review its evidence and plan support. Below 50% suggests
        reteaching, 50–79% guided practice and 80% or higher is on track.
      </p>
      <div className="uls-grid">
        <div className="uls-list" role="group" aria-label="Assessed skills">
          {rows.map((r) => (
            <button
              type="button"
              key={r.skill.id}
              aria-pressed={r.skill.id === skill.id}
              onClick={() => onFocus(r.skill.id)}
            >
              <small>
                {r.skill.subject} · {r.skill.code}
              </small>
              <b>{r.skill.sub_strand}</b>
              <span>
                <span data-level={band(r.latest)}>
                  {band(r.latest)} · {percentage(r.latest)}%
                </span>
                {r.due > 0 && <strong>{r.due} due</strong>}
              </span>
            </button>
          ))}
        </div>
        <div className="uls-main" key={skill.id}>
          <div>
            <small>
              {skill.subject} · {skill.strand}
            </small>
            <h3>{title(skill)}</h3>
            {skill.objective && <p>{skill.objective}</p>}
          </div>
          <div className="uls-result">
            <strong data-level={band(latest)}>{band(latest)}</strong>
            <b>{score(latest)}</b>
            <small>
              {latest.source} · {day(latest.date)}
            </small>
          </div>
          <Mastery student={student} row={selected} plans={plans} />
          {hasGap && (
            <div>
              <h4>What to try next</h4>
              {prior && (
                <p>
                  {prior.linked ? 'Suggested prerequisite' : 'Related earlier skill'} ·{' '}
                  {title(prior.skill)} · {priorScore ? score(priorScore) : 'Unchecked'}.{' '}
                  {priorScore && band(priorScore) === 'On track'
                    ? 'Build on this result.'
                    : 'Check understanding before assuming a gap.'}
                </p>
              )}
              {prior && <div>{link('diagnostic', 'Check earlier skill', prior.skill)}</div>}
              {!open && (
                <details>
                  <summary>Suggested teaching activity</summary>
                  <p className="uls-text">{lessonDraft(skill, latest.missedIds)}</p>
                </details>
              )}
            </div>
          )}
          {support.map((p) => (
            <Plan key={p.id} d={p.document} asOf={asOf} />
          ))}
          <div className="uls-links">
            {open
              ? link('follow-up', 'Open follow-up', skill)
              : hasGap && link('groups', 'Review teaching group', skill)}
            {link('diagnostic', 'Check this skill', skill)}
          </div>
          <section>
            <h4>Evidence over time</h4>
            <small>
              Latest result first. A Learning Hub summary may omit earlier attempts. Teachers should
              check the evidence before deciding on support.
            </small>
            <ol>
              {timeline.map((r, i) => (
                <li key={i}>
                  <span>
                    {day(r.date)} · {r.source}{' '}
                    {r.mapping && ' · ' + r.mapping.title + ' · ' + r.mapping.criterion}
                    {r.itemIds && ' · ' + r.itemIds.length + ' worksheet items'}
                  </span>
                  <b>{score(r)}</b>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </section>
  );
}
