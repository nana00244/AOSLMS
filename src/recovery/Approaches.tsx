import { useState } from 'react';
import { Button, Field } from '../components/ui';
import { skills, title, type Skill } from './content';
import { effectiveness, pathway, strategies } from './pathways';
import type { Intervention } from './model';
import type { Review } from './review';

export function Approaches({
  skill,
  plans,
  use,
}: {
  skill: Skill;
  plans: Intervention[];
  use: (review: Review, activity: string) => void;
}) {
  const steps = pathway(skill);
  const [index, pick] = useState(0),
    [materials, setMaterials] = useState('All'),
    [note, edit] = useState(''),
    [custom, choose] = useState('');
  const [finding, record] = useState<Review['finding']>('Check again');
  const candidates = skills.filter(
    (s) => s.subject === skill.subject && Number(s.level.slice(1)) < Number(skill.level.slice(1)),
  );
  const prior = candidates.find((s) => s.id === custom);
  const step = steps[index];
  const label = prior ? title(prior) : (step?.label ?? 'Foundation');
  return (
    <details className="lr-details">
      <summary>Prerequisite checks and practical activities</summary>
      <div className="lr-stack">
        <p>
          Check each selected learner before applying a group recommendation. Split the group if
          their needs differ. These teaching suggestions are for your review.
        </p>
        {steps.length > 0 && (
          <Field label="Quick prerequisite check">
            <select
              value={index}
              onChange={(e) => {
                pick(+e.target.value);
                choose('');
                edit('');
                record('Check again');
              }}
            >
              {steps.map((p, i) => (
                <option key={i} value={i}>
                  {i + 1}. {p.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        {candidates.length > 0 && (
          <Field label="Choose a different earlier skill">
            <select
              value={custom}
              onChange={(e) => {
                choose(e.target.value);
                edit('');
                record('Check again');
              }}
            >
              <option value="">Use suggested check</option>
              {candidates.map((s) => (
                <option key={s.id} value={s.id}>
                  {title(s)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {prior ? (
          <p>
            Ask for a fresh example of {prior.objective || prior.sub_strand}. Check that the learner
            can explain the steps unaided.
          </p>
        ) : step ? (
          <div className="lr-prior">
            <p>{step.prompt}</p>
            <small>Listen for · {step.key}</small>
          </div>
        ) : (
          <p>Start with an oral example. A foundational skill may have no earlier requirement.</p>
        )}
        <Field label="Teacher finding">
          <select value={finding} onChange={(e) => record(e.target.value as Review['finding'])}>
            {['Check again', 'Needs practice', 'Demonstrated', 'No prerequisite needed'].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
        </Field>
        <Field label="What did learners show?">
          <input
            maxLength={400}
            value={note}
            onChange={(e) => edit(e.target.value)}
            placeholder="Add an observation before choosing a method"
          />
        </Field>
        <Field label="Available materials">
          <select value={materials} onChange={(e) => setMaterials(e.target.value)}>
            {['All', 'Voice only', 'Household objects', 'Paper'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        {strategies(skill)
          .filter((s) => materials === 'All' || s.material === materials)
          .map((s) => {
            const history = effectiveness(plans, skill.id, s.method);
            const describe = (r: typeof history.retest) =>
              r.count ? r.count + ' checks, mean change ' + r.meanChange + ' pp' : 'No checks yet';
            return (
              <div key={s.method} className="lr-stack lr-prior">
                <b>
                  {s.method} · {s.material} · {s.cost}
                </b>
                <p>{s.demo}</p>
                <small>
                  This class and skill · Reassessment {describe(history.retest)} · Retention{' '}
                  {describe(history.later)}. {history.feedback.slice(0, 3).join(' · ')}
                </small>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={note.trim().length < 3}
                  onClick={() => {
                    const foundation = finding === 'No prerequisite needed';
                    const earlier = prior ?? step?.skill;
                    use(
                      {
                        method: s.method,
                        finding,
                        probe: foundation ? 'Foundation' : label.slice(0, 500),
                        note: note.trim(),
                        ...(!foundation && earlier ? { priorId: earlier.id } : {}),
                      },
                      s.method + ' · ' + s.material + ' · ' + s.cost + '\n' + s.demo,
                    );
                  }}
                >
                  Use {s.method.toLowerCase()}
                </Button>
              </div>
            );
          })}
      </div>
    </details>
  );
}
