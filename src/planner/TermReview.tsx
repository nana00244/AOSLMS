import { useState } from 'react';
import { Button } from '../components/ui';
import { stages, fixed } from './model';
import { PrintNotes } from './PrintNotes';
import { Template } from './Template';
import { termRows } from './term';
import type { Plan } from './types';
import { ready, type ReviewRequest, type SavedScheme } from './validation';
import { titleFor } from './weeklyPlan';

export type Decision = (
  transition: ReviewRequest['transition'],
  groups: { scheme: SavedScheme; plans: Plan[] }[],
  feedback?: string,
) => void;

export function History({ scheme }: { scheme: SavedScheme }) {
  return (
    <>
      <div className="tp-row">
        <strong>
          {scheme.author} · {scheme.classId} · {scheme.subject} · Term {scheme.term}
        </strong>
        <span className="tp-status" data-stage={scheme.status}>
          {stages[scheme.status]}
        </span>
      </div>
      {scheme.reviewedAt && (
        <p>
          Reviewed by {scheme.reviewer} on {scheme.reviewedAt.slice(0, 10)}
        </p>
      )}
      {scheme.comments.length > 0 && (
        <div className="tp-stack tp-callout">
          <strong>Private headteacher comments</strong>
          {scheme.comments.map((c, i) => (
            <div key={i}>
              <small>
                {c.author} · {c.at.slice(0, 10)}
              </small>
              <p className="tp-prose">{c.body}</p>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function SubmitTerm({
  scheme,
  plans,
  decide,
}: {
  scheme: SavedScheme;
  plans: Plan[];
  decide: Decision;
}) {
  const [checked, setChecked] = useState(false);
  const pending = plans.filter((p) => !fixed(p));
  const incomplete = pending.filter((p) => !ready(p));
  return (
    <div className="tp-stack tp-callout">
      <h3>Submit the complete term</h3>
      <p>
        One scheme and {plans.length} weekly {plans.length === 1 ? 'plan' : 'plans'} will go to the
        headteacher. Approved and taught lessons keep their status.
      </p>
      {incomplete.length ? (
        <p role="alert">
          Complete the notes and assessment for weeks {incomplete.map((p) => p.week).join(', ')}{' '}
          before submitting.
        </p>
      ) : (
        <>
          <label className="tp-tick">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
            />
            I have checked the scheme, all weekly lessons and assessments.
          </label>
          <Button disabled={!checked} onClick={() => decide('submit', [{ scheme, plans }])}>
            Submit scheme and all lessons
          </Button>
        </>
      )}
    </div>
  );
}

function ReviewLesson({ plan, school }: { plan: Plan; school: string }) {
  const [expanded, set] = useState(false);
  const { notes } = plan;
  return (
    <div className="tp-stack">
      <Button variant="secondary" aria-expanded={expanded} onClick={() => set(!expanded)}>
        {expanded ? 'Close' : 'Review'} week {plan.week} lesson
      </Button>
      {expanded && (
        <>
          <div className="tp-row">
            <PrintNotes school={school} lesson={plan} />
          </div>
          {'topic' in notes ? (
            <Template lesson={plan} school={school} notes={notes} />
          ) : (
            Object.entries(notes).map(([key, val]) => (
              <p key={key}>
                <b>{key}</b> · {val}
              </p>
            ))
          )}
          {!('topic' in notes) &&
            plan.resources.map((r, i) => (
              <a key={i} href={r.url} target="_blank" rel="noreferrer">
                {r.title}
              </a>
            ))}
          <h3>Assessment and marking guide</h3>
          {plan.questions.map((q, i) => (
            <div key={q.id}>
              <strong>
                {i + 1}. {q.prompt}
              </strong>
              <p>{q.options.join(' / ')}</p>
              <p>Answer · {q.answer}</p>
              {q.rubric.map((r, j) => (
                <p key={j}>
                  {r.description} · {r.marks} marks
                </p>
              ))}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function Packet({
  scheme,
  plans,
  school,
  open,
}: {
  scheme: SavedScheme;
  plans: Plan[];
  school: string;
  open?: (plan: Plan) => void;
}) {
  if (plans.length !== scheme.planIds.length)
    return <p role="alert">Refresh the planner to load all the submitted lessons.</p>;
  const rows = termRows(scheme, scheme.scheme, plans);
  return (
    <>
      <div className="tp-row term-actions">
        <PrintNotes school={school} outline={{ ctx: scheme, teacher: scheme.author, rows }} />
      </div>
      <details>
        <summary>Download all detailed lesson plans</summary>
        <div className="tp-row term-actions">
          <PrintNotes school={school} bundle={plans} />
        </div>
      </details>
      {rows.map(({ week, kind, date, remarks, plan }, i) => (
        <div key={i} className="tp-stack tp-line">
          <div>
            <strong>
              Week {week} · {date} · {kind}
            </strong>
            {plan && (
              <>
                <p>
                  {titleFor(plan)} · {stages[plan.status]}
                </p>
                <p className="tp-prose">{plan.notes.objective}</p>
              </>
            )}
            {remarks && <p>{remarks}</p>}
          </div>
          {plan &&
            (open ? (
              <Button variant="secondary" onClick={() => open(plan)}>
                Open week {week} lesson
              </Button>
            ) : (
              <ReviewLesson school={school} plan={plan} />
            ))}
        </div>
      ))}
    </>
  );
}
const members = (s: SavedScheme, plans: Plan[]) =>
  plans
    .filter((p) => s.planIds.includes(p.id))
    .sort((a, b) => a.week - b.week || a.date.localeCompare(b.date));

export function SubmittedTerm({
  scheme,
  rows,
  school,
  open,
  back,
  decide,
}: {
  scheme: SavedScheme;
  rows: Plan[];
  school: string;
  open: (p: Plan) => void;
  back: () => void;
  decide: Decision;
}) {
  const plans = members(scheme, rows);
  return (
    <section className="tp-stack tp-panel">
      <div>
        <Button variant="ghost" onClick={back}>
          Back to planner
        </Button>
      </div>
      <h2>Term scheme of learning</h2>
      <History scheme={scheme} />
      {scheme.status === 'submitted' && (
        <Button
          variant="secondary"
          disabled={plans.length !== scheme.planIds.length}
          onClick={() => {
            if (confirm('Withdraw the scheme and pending lessons for editing?'))
              decide('withdraw', [{ scheme, plans }]);
          }}
        >
          Withdraw term for editing
        </Button>
      )}
      <Packet scheme={scheme} plans={plans} school={school} open={open} />
    </section>
  );
}

export function ReviewQueue({
  highlight,
  schemes,
  rows,
  school,
  decide,
}: {
  highlight?: string | null;
  schemes: SavedScheme[];
  rows: Plan[];
  school: string;
  decide: Decision;
}) {
  const [picked, set] = useState<string[]>([]);
  const [feedback, write] = useState('');
  const selected = schemes
    .filter((s) => picked.includes(s.id))
    .map((s) => ({ scheme: s, plans: members(s, rows) }));
  const count = selected.reduce((n, g) => n + g.plans.filter((p) => !fixed(p)).length, 0);
  const disabled =
    !selected.length || selected.some((g) => g.plans.length !== g.scheme.planIds.length);
  function act(action: 'comment' | 'approve' | 'return') {
    const verb = action === 'approve' ? 'Approve' : 'Request revisions for';
    if (
      action !== 'comment' &&
      !confirm(verb + ' ' + selected.length + ' scheme(s) and ' + count + ' pending lesson(s)?')
    )
      return;
    decide(action, selected, feedback.trim());
  }
  return (
    <section className="tp-panel tp-stack">
      <h2>Term submissions</h2>
      <p>
        Open each scheme to inspect the weekly plans. Select one or more submissions to send the
        same private feedback or decision.
      </p>
      <label className="tp-tick">
        <input
          type="checkbox"
          checked={selected.length === schemes.length}
          onChange={(e) => set(e.target.checked ? schemes.map((s) => s.id) : [])}
        />
        Select all term submissions
      </label>
      {[...schemes]
        .sort((a, b) => Number(b.id === highlight) - Number(a.id === highlight))
        .map((s) => (
          <div key={s.id} className="tp-stack tp-line">
            <History scheme={s} />
            <label className="tp-tick">
              <input
                type="checkbox"
                checked={picked.includes(s.id)}
                onChange={(e) =>
                  set(e.target.checked ? [...picked, s.id] : picked.filter((id) => id !== s.id))
                }
              />
              Select {s.author} · {s.classId} · {s.subject} ({s.planIds.length} lessons)
            </label>
            <details open={s.id === highlight}>
              <summary>Review scheme and weekly lessons</summary>
              <div className="tp-stack">
                <Packet scheme={s} plans={members(s, rows)} school={school} />
              </div>
            </details>
          </div>
        ))}
      <div className="tp-stack tp-callout">
        <strong>
          {selected.length} schemes selected · {count} pending lessons
        </strong>
        <label>
          Private term feedback
          <textarea
            rows={3}
            value={feedback}
            maxLength={1500}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <div className="tp-row term-actions">
          <Button
            variant="secondary"
            disabled={disabled || !feedback.trim()}
            onClick={() => act('comment')}
          >
            Send comment
          </Button>
          <Button
            variant="secondary"
            disabled={disabled || !feedback.trim()}
            onClick={() => act('return')}
          >
            Request revisions
          </Button>
          <Button disabled={disabled} onClick={() => act('approve')}>
            Approve selected terms
          </Button>
        </div>
      </div>
    </section>
  );
}
