import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { courseworkSubjectId, type Student } from '../data';
import { useStore } from '../store';
import { profileAccess } from './permissions';
import { skills } from '../recovery/content';
import {
  assessmentHistory,
  beceEvidence,
  courseworkItems,
  type AssessmentProps,
} from './assessmentModel';
import './assessments.css';

function Diagnostic({ student, subject }: { student: Student; subject: string }) {
  const { user } = useStore();
  const course = skills.find(
    (s) =>
      courseworkSubjectId(s.subject) === courseworkSubjectId(subject) &&
      user &&
      profileAccess(user, student.classId, s.subject),
  );
  if (!course || student.status !== 'Active') return null;
  return (
    <Link
      to={
        '/learning-recovery?' +
        new URLSearchParams({ student: student.id, subject: course.subject, tab: 'diagnostic' })
      }
    >
      Choose a {course.subject} diagnostic
    </Link>
  );
}

export function Assessments(props: AssessmentProps & { section: 'register' | 'bece' }) {
  return (
    <div className="lp-results" key={props.student.id}>
      {props.section === 'register' ? <Register {...props} /> : <Preparation {...props} />}
    </div>
  );
}

const periodId = (r: { year: string; term: number }) => r.year + ' · Term ' + r.term;
function Register({ student, state, subjects, years, currentTermOnly }: AssessmentProps) {
  const [period, choose] = useState('');
  const [subject, focus] = useState('');
  const rows = useMemo(
    () => assessmentHistory({ student, state, years, subjects, currentTermOnly }),
    [student, state, years, subjects, currentTermOnly],
  );
  const periods = [...new Set(rows.map(periodId))];
  const visible = periods.includes(period) ? period : periods[0];
  const grades = rows.filter((r) => periodId(r) === visible);
  const complete = grades.filter((g) => g.total !== null);
  const selected =
    grades.find((g) => g.subject === subject) ??
    complete[0] ??
    grades.find((g) => g.sba !== null || g.exam !== null) ??
    grades[0];
  const course = rows.filter((g) => g.subject === selected?.subject);
  const items =
    selected && selected.year === state.settings.year
      ? courseworkItems(state, student, selected.subject, selected.term)
      : [];
  const previous = (g: (typeof grades)[number]) =>
    rows.find(
      (r) =>
        r.subject === g.subject &&
        r.total !== null &&
        (r.year < g.year || (r.year === g.year && r.term < g.term)),
    );
  return (
    <section aria-label="Term assessments" className="lp-result-panel">
      <div className="lp-result-toolbar">
        <h2>Term assessments</h2>
        {periods.length > 0 && (
          <label>
            Reporting period
            <select value={visible} onChange={(e) => choose(e.target.value)}>
              {periods.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {!selected ? (
        <p>No subjects are available in this teaching assignment.</p>
      ) : (
        <>
          <p>
            <strong>
              {complete.length} of {grades.length} complete
            </strong>
            {complete.length > 0 &&
              ' · Mean ' +
                (complete.reduce((s, g) => s + g.total!, 0) / complete.length).toFixed(1) +
                ' / 100'}{' '}
            · {selected.classId}
          </p>
          <div role="region" aria-label="Subject marks" tabIndex={0} className="lp-result-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Subject</th>
                  <th scope="col">SBA /50</th>
                  <th scope="col">Exam /50</th>
                  <th scope="col">Total /100</th>
                  <th scope="col">Change</th>
                </tr>
              </thead>
              <tbody>
                {grades.map((g) => {
                  const prior = previous(g);
                  const change = prior && g.total !== null ? g.total - prior.total! : null;
                  return (
                    <tr key={g.subject} data-selected={g === selected}>
                      <th scope="row">
                        <button
                          type="button"
                          aria-pressed={g === selected}
                          onClick={() => focus(g.subject)}
                        >
                          {g.subject}
                        </button>
                      </th>
                      <td>{g.sba ?? '—'}</td>
                      <td>{g.exam ?? '—'}</td>
                      <td>
                        <b>{g.total ?? (g.sba !== null || g.exam !== null ? 'Incomplete' : '—')}</b>
                      </td>
                      <td>
                        {change === null ? (
                          '—'
                        ) : (
                          <>
                            {change > 0 ? '+' : ''}
                            {change} pts<small>{periodId(prior!)}</small>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="lp-result-note">
            Select a subject for details. A dash means unavailable. Changes compare complete marks
            with the previous available complete term for that subject. Subject totals alone cannot
            confirm mastery of a skill.
          </p>
          <div className="lp-result-detail">
            <h3>
              {selected.subject} · {visible}
            </h3>
            <Diagnostic student={student} subject={selected.subject} />
            {course.length > 1 && (
              <ol aria-label="Subject history" className="lp-result-trend">
                {course.map((g) => (
                  <li key={periodId(g)}>
                    <button
                      type="button"
                      aria-pressed={g === selected}
                      onClick={() => {
                        focus(g.subject);
                        choose(periodId(g));
                      }}
                    >
                      <span>{periodId(g)}</span>
                      <b>
                        {g.total !== null
                          ? g.total + ' / 100'
                          : g.sba !== null || g.exam !== null
                            ? 'Incomplete'
                            : 'No marks'}
                      </b>
                      <small>{g.classId}</small>
                    </button>
                  </li>
                ))}
              </ol>
            )}
            {selected.year === state.settings.year ? (
              <details open={items.length > 0} key={selected.subject + visible}>
                <summary>Coursework and assessment entries ({items.length})</summary>
                {!items.length && (
                  <p>
                    No individual marks or submissions recorded here. The gradebook can include a
                    manually entered result.
                  </p>
                )}
                {items.map((i) => (
                  <div key={i.id} className="lp-result-line">
                    <div>
                      <b>{i.title}</b>
                      <small>
                        {i.category}
                        {i.due && ' · Due ' + i.due}
                      </small>
                      {i.feedback && <p>{i.feedback}</p>}
                    </div>
                    <strong>{i.status}</strong>
                  </div>
                ))}
                <p className="lp-result-note">
                  Entries show original marking scales. The gradebook can count gaps in coursework
                  as zero when classmates have marks. Check attendance and submissions before
                  assigning support.
                </p>
              </details>
            ) : (
              <p>
                Archived term marks. Open a period in the active year to see individual coursework.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function Preparation({ student, attempts, subjects }: AssessmentProps) {
  const [subject, pick] = useState('');
  const [limit, expand] = useState(6);
  const { history, byTopic } = useMemo(
    () => beceEvidence(student, attempts, subjects),
    [student, attempts, subjects],
  );
  const options = [...new Set(history.map((a) => a.subject))];
  const selected = options.includes(subject) ? subject : '';
  const rows = history.filter((r) => !selected || r.subject === selected);
  const topics = byTopic.filter((r) => !selected || r.subject === selected);
  const pending = rows.filter((r) => r.pending).length;
  const base = '/bece-preparation?student=' + encodeURIComponent(student.id);
  return (
    <section className="lp-result-panel" aria-label="BECE evidence">
      <div className="lp-result-toolbar">
        <h2>BECE preparation</h2>
        {options.length > 0 && (
          <label>
            BECE subject
            <select
              value={selected}
              onChange={(e) => {
                pick(e.target.value);
                expand(6);
              }}
            >
              <option value="">All subjects</option>
              {options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {!history.length ? (
        <p>No BECE practice records available for this learner.</p>
      ) : (
        <>
          <p>
            <strong>{rows.filter((r) => r.mode === 'mock').length} timed mocks</strong> ·{' '}
            {rows.filter((r) => r.mode === 'drill').length} drills ·{' '}
            {rows.filter((r) => r.mode === 'written').length} written · {pending} awaiting marking
          </p>
          {topics.length > 0 && (
            <details open>
              <summary>Revision by topic ({topics.length})</summary>
              <Diagnostic student={student} subject={topics[0].subject} />
              <p className="lp-result-note">
                Lowest scores first. Each objective question counts once using its latest answer on
                the current paper version. Review missed items before choosing a skill check.
              </p>
              {topics.slice(0, 4).map((t) => (
                <Topic key={t.subject + t.topic} row={t} />
              ))}
              {topics.length > 4 && (
                <details>
                  <summary>Show remaining topics</summary>
                  {topics.slice(4).map((t) => (
                    <Topic key={t.subject + t.topic} row={t} />
                  ))}
                </details>
              )}
            </details>
          )}
          <h3>Practice history</h3>
          {rows.slice(0, limit).map((a) => (
            <div key={a.id} className="lp-result-line">
              <div>
                <b>
                  {a.subject}
                  {a.topic ? ' · ' + a.topic : ''}
                </b>
                <small>
                  {a.classId} · {new Date(a.submittedAt).toISOString().slice(0, 10)} ·{' '}
                  {a.mode === 'written'
                    ? 'Written response'
                    : a.mode === 'mock'
                      ? 'Timed mock'
                      : 'Topic drill'}
                </small>
                {a.feedback && <p>Feedback · {a.feedback}</p>}
              </div>
              <div>
                <strong>{a.score}</strong>
                {a.valid && a.classId === student.classId && (
                  <Link
                    to={
                      base +
                      '&subject=' +
                      encodeURIComponent(a.subject) +
                      '&attempt=' +
                      encodeURIComponent(a.id)
                    }
                  >
                    {a.pending ? 'Mark response' : 'Review attempt'}
                  </Link>
                )}
              </div>
            </div>
          ))}
          {limit < rows.length && (
            <button type="button" onClick={() => expand(limit + 10)}>
              Show older attempts
            </button>
          )}
        </>
      )}
      <Link to={base}>Open BECE results and marking</Link>
    </section>
  );
}

function Topic({ row }: { row: ReturnType<typeof beceEvidence>['byTopic'][number] }) {
  return (
    <div className="lp-result-line">
      <div>
        <b>{row.topic}</b>
        <small>{row.subject}</small>
      </div>
      <strong>
        {row.correct} / {row.total} · {Math.round((100 * row.correct) / row.total)}%
      </strong>
    </div>
  );
}
