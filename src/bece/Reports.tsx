import { Link } from 'react-router-dom';
import { formNames, formOf } from './forms';
import { beceSubject } from '../recovery/mapping';
import { useState } from 'react';
import { Printer } from 'lucide-react';
import { Button } from '../components/ui';
import { today } from '../data';
import { markMock } from '../studyApi';
import { papers, paperFor, version } from './bank';
import { revision, topics } from './model';
import type { Attempt } from './types';
export function Print() {
  return (
    <Button variant="secondary" onClick={() => window.print()}>
      <Printer size={17} />
      Print
    </Button>
  );
}
export function Score({ a }: { a: Attempt }) {
  const item = a.written[0];
  const max = item && paperFor(a.subject)?.written[item.index]?.[2];
  return (
    <strong>
      {item
        ? a.marks
          ? a.marks[0] + ' / ' + max + ' written'
          : 'Awaiting marking'
        : a.correct +
          ' / ' +
          a.questions.length +
          ' · ' +
          Math.round((100 * a.correct) / a.questions.length) +
          '%'}
    </strong>
  );
}
function Breakdown({ attempts }: { attempts: Attempt[] }) {
  return (
    <div className="bc-stack">
      {topics(attempts).map((t) => (
        <div className="bc-meter" key={t.topic}>
          <span>{t.topic}</span>
          <progress aria-label={t.topic} value={t.correct} max={t.total} />
          <b>
            {t.correct}/{t.total}
          </b>
        </div>
      ))}
    </div>
  );
}
export function Review({
  a,
  name,
  staff,
  owner,
  update,
}: {
  a: Attempt;
  name: string;
  staff: boolean;
  owner: string;
  update: (a: Attempt) => void;
}) {
  const [moderate, second] = useState(false);
  const [marks, score] = useState(a.marks?.[0]?.toString() ?? '');
  const [feedback, comment] = useState(a.feedback ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const p = paperFor(a.subject);
  if (!p || a.version !== version) return <p>Review unavailable for this earlier paper version.</p>;
  const item = a.written[0];
  const task = item && p.written[item.index];
  return (
    <section className="bc-card bc-stack">
      <div className="bc-row">
        <h2>
          {name} · {a.subject}
        </h2>
        <Print />
      </div>
      <div className="bc-row">
        <Score a={a} />
        <span>{new Date(a.submittedAt).toLocaleString('en-GB')}</span>
      </div>
      {a.reviewFlags?.length ? (
        <p className="bc-hint">Conditions for teacher review · {a.reviewFlags.join(' · ')}</p>
      ) : null}
      {staff && a.studentId && a.mode === 'mock' && (
        <Link
          to={
            '/learning-recovery?student=' +
            encodeURIComponent(a.studentId) +
            '&subject=' +
            encodeURIComponent(beceSubject(a.subject))
          }
        >
          Link answered items to a recovery skill
        </Link>
      )}
      {task ? (
        <>
          <h3 dir="auto">{task[1]}</h3>
          <p dir="auto" className="bc-text">
            {item.response}
          </p>
          {(staff || a.marks) && (
            <div className="bc-hint">
              <b>Marking guide · {task[2]} marks</b>
              <p>{task[3]}</p>
            </div>
          )}
          {a.feedback && <p>Teacher feedback · {a.feedback}</p>}
          {a.moderation && (
            <p>
              Second marking complete · First mark {a.moderation.prior[0]} · {a.moderation.feedback}
            </p>
          )}
          {staff && a.studentId && !a.moderation && (
            <form
              className="bc-stack"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError('');
                try {
                  update(
                    await markMock(a.id, [Number(marks)], feedback, owner, a.markedAt, moderate),
                  );
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Mark could not be saved.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Marks out of {task[2]}
                <input
                  type="number"
                  min={0}
                  max={task[2]}
                  required
                  value={marks}
                  onChange={(e) => score(e.target.value)}
                />
              </label>
              {a.marks && (
                <label className="bc-check">
                  <input
                    type="checkbox"
                    checked={moderate}
                    onChange={(e) => {
                      second(e.target.checked);
                      comment(e.target.checked ? '' : (a.feedback ?? ''));
                    }}
                  />
                  Moderate as a different teacher and finalise the mark
                </label>
              )}
              <label>
                Feedback
                <textarea
                  maxLength={1500}
                  required={moderate}
                  value={feedback}
                  onChange={(e) => comment(e.target.value)}
                />
              </label>
              {error && <p role="alert">{error}</p>}
              <Button disabled={busy}>
                {moderate ? 'Finalise second mark' : a.marks ? 'Update mark' : 'Save mark'}
              </Button>
            </form>
          )}
        </>
      ) : (
        <>
          <Breakdown attempts={[a]} />
          <h3>Answer review</h3>
          {a.questions.map((n, i) => {
            const q = p.objective[n];
            const ans = a.answers[i];
            return (
              <details key={n}>
                <summary>
                  {i + 1} · {q[0]} · {ans === null ? 'Skipped' : ans === 0 ? 'Correct' : 'Review'}
                </summary>
                <p dir="auto" className="bc-text">
                  {q[1]}
                </p>
                <p>Your answer · {ans === null ? 'Unanswered' : q[ans + 2]}</p>
                <strong>Correct answer · {q[2]}</strong>
                <p dir="auto">{q[6]}</p>
              </details>
            );
          })}
        </>
      )}
    </section>
  );
}
export function Report({
  rows,
  practice,
  name,
}: {
  rows: Attempt[];
  practice: (subject: string, topic: string) => void;
  name: string;
}) {
  const [date, choose] = useState(today);
  const schedule = revision(rows, date);
  return (
    <div className="bc-stack">
      <section className="bc-card bc-stack">
        <div className="bc-row">
          <h2>{name} · Readiness report</h2>
          <Print />
        </div>
        <p>
          Latest full mock per subject. Topic details use the latest answer for each distinct
          question, including drills. Repeated papers measure familiarity too. These scores cannot
          predict BECE grades. School flags recorded at submission exclude a form from trends.
        </p>
        {papers.map((p) => {
          const records = rows.filter((r) => r.subject === p.subject);
          if (!records.length) return null;
          const mocks = records.filter(
            (r) => r.mode === 'mock' && !r.reviewFlags?.includes('Form flagged by school'),
          );
          const written = records.filter((r) => r.mode === 'written');
          const best = mocks[0];
          const difference = best && mocks[1] ? best.correct - mocks[1].correct : null;
          return (
            <details key={p.subject} open>
              <summary>
                {p.subject} · {best ? <Score a={best} /> : 'No full mock'}
              </summary>
              {best && (
                <p>
                  {best.submittedAt.slice(0, 10)} ·{' '}
                  {best.correct < 20
                    ? 'Revisit foundations'
                    : best.correct < 32
                      ? 'Practise weaker topics'
                      : 'Maintain with spaced practice'}
                  {difference !== null
                    ? ' · ' + (difference > 0 ? '+' : '') + difference + ' correct vs previous mock'
                    : ''}
                </p>
              )}
              {mocks.length > 0 && (
                <ol aria-label="Last five mocks, earliest first">
                  {mocks
                    .slice(0, 5)
                    .reverse()
                    .map((a) => (
                      <li key={a.id}>
                        {a.submittedAt.slice(0, 10)} · Form {formNames[formOf(a.questions[0])]} ·{' '}
                        {a.correct}/40 {a.reviewFlags?.join(' · ')}
                      </li>
                    ))}
                </ol>
              )}
              <Breakdown attempts={records} />
              {written.map((a) => (
                <div key={a.id} className="bc-row">
                  <span>
                    {a.submittedAt.slice(0, 10)} · {p.written[a.written[0].index]?.[0]}
                  </span>
                  <Score a={a} />
                </div>
              ))}
            </details>
          );
        })}
        {!rows.length && <p>Complete a paper to see the first report.</p>}
        <small>
          Practice targets only · below 50%, 50–79% and 80% or higher. Subjects without evidence are
          omitted.
        </small>
      </section>
      <section className="bc-card bc-stack">
        <div className="bc-row">
          <h2>Seven-day revision timetable</h2>
          <label>
            Start date
            <input type="date" value={date} onChange={(e) => choose(e.target.value)} />
          </label>
        </div>
        <p>
          20 minutes each day, starting with up to four topics with the lowest accuracy. Use a fresh
          example before repeating familiar questions.
        </p>
        {schedule.length ? (
          schedule.map((s) => (
            <div className="bc-row bc-line" key={s.date}>
              <div>
                <b>
                  {s.date} · {s.subject} · {s.topic}
                </b>
                <p>
                  {s.action} · {s.correct}/{s.total} correct
                </p>
              </div>
              <Button variant="secondary" onClick={() => practice(s.subject, s.topic)}>
                Practise
              </Button>
            </div>
          ))
        ) : (
          <p>Choose a date and complete an objective paper to generate a timetable.</p>
        )}
      </section>
    </div>
  );
}
