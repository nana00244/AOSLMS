import { useState } from 'react';
import { Button, Field } from '../components/ui';
import { today, type Student } from '../data';
import { useStore } from '../store';
import { attemptsFor, type PlanRecord } from '../studyApi';
import { formNames, formOf } from '../bece/forms';
import type { Attempt } from '../bece/types';
import { paperFor, version } from '../bece/bank';
import { activities, beceSubject, type Mapping } from './mapping';
import { title, type Skill } from './content';
import { validResult } from './outcomes';

export function Criteria({
  student,
  skill,
  records,
  save,
}: {
  student: Student;
  skill: Skill;
  records: PlanRecord[];
  save: (p: PlanRecord) => Promise<void>;
}) {
  const { user } = useStore();
  const [activity, choose] = useState<Mapping['activity']>('Class exercise');
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [id, setId] = useState(''),
    [questions, setQuestions] = useState<number[]>([]);
  const [notice, say] = useState(''),
    [busy, lock] = useState(false);
  const mock = activity === 'BECE mock';
  const selected = attempts.find((a) => a.id === id);
  const paper = selected && paperFor(selected.subject);
  const used = new Set(
    records
      .filter((p) => p.studentId === student.id)
      .flatMap((p) => {
        const r = p.document.result;
        return validResult(r) && r.mapping?.attemptId === id ? (r.mapping?.questions ?? []) : [];
      }),
  );
  const mark = questions.filter(
    (i) => selected?.answers[selected.questions.indexOf(i)] === 0,
  ).length;
  async function load() {
    if (!user) return;
    lock(true);
    try {
      const matches = (await attemptsFor(user.id)).filter(
        (a) =>
          a.studentId === student.id &&
          a.classId === student.classId &&
          a.mode === 'mock' &&
          !a.reviewFlags?.includes('Form flagged by school') &&
          a.version === version &&
          beceSubject(a.subject) === skill.subject,
      );
      setAttempts(matches);
      setId(matches[0]?.id ?? '');
      setQuestions([]);
      say(matches.length ? '' : 'No current-version mock for this learner and subject.');
    } catch {
      say('Reconnect to load verified mock answers.');
    } finally {
      lock(false);
    }
  }
  return (
    <details className="lr-details">
      <summary>Link a question or marking criterion</summary>
      <form
        className="lr-stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget,
            values = new FormData(form);
          const get = (k: string) => String(values.get(k) ?? '').trim();
          if (mock && (!selected || !questions.length || questions.some((i) => used.has(i))))
            return say('Select unused answered questions from one mock.');
          const total = mock ? questions.length : Number(get('total')),
            correct = mock ? mark : Number(get('score'));
          if (!total || correct > total || (!mock && (!get('title') || !get('criterion'))))
            return say('Check the task, criterion and marks.');
          const mapping: Mapping = mock
            ? {
                activity,
                title: 'BECE mock · ' + skill.subject,
                criterion:
                  'Questions ' +
                  questions.map((i) => selected!.questions.indexOf(i) + 1).join(', '),
                attemptId: selected!.id,
                questions,
              }
            : { activity, title: get('title'), criterion: get('criterion') };
          const result = {
            correct,
            total,
            date: mock ? selected!.submittedAt.slice(0, 10) : get('date'),
            recordedAt: new Date().toISOString(),
            mapping,
          };
          lock(true);
          try {
            await save({
              id: crypto.randomUUID(),
              studentId: student.id,
              classId: student.classId,
              subject: skill.subject,
              document: { kind: 'check', skillId: skill.id, result },
            });
            setQuestions([]);
            form.reset();
            choose('Class exercise');
            say('Evidence recorded. Check sync status before leaving this device.');
          } catch (e) {
            say(e instanceof Error ? e.message : 'Could not save evidence.');
          } finally {
            lock(false);
          }
        }}
      >
        <p>
          {student.name} · {title(skill)}
        </p>
        <small>
          Use only marks for this indicator. Combine questions assessing the same skill on this
          task. Leave unanswered work out. These marks inform support and do not change report
          cards.
        </small>
        <Field label="Evidence source">
          <select
            value={activity}
            onChange={(e) => {
              choose(e.target.value as Mapping['activity']);
              say('');
            }}
          >
            {activities.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </Field>
        {mock ? (
          <>
            <Button type="button" disabled={busy} variant="secondary" onClick={load}>
              Load mock answers
            </Button>
            {selected && paper && (
              <>
                <Field label="Submitted mock">
                  <select
                    value={id}
                    onChange={(e) => {
                      setId(e.target.value);
                      setQuestions([]);
                    }}
                  >
                    {attempts.map((a) => (
                      <option value={a.id} key={a.id}>
                        {a.submittedAt.slice(0, 16)} · {a.correct}/40 · Form{' '}
                        {formNames[formOf(a.questions[0])]} {a.reviewFlags?.join(' · ')}
                      </option>
                    ))}
                  </select>
                </Field>
                <div style={{ maxHeight: 300, overflow: 'auto' }}>
                  {selected.questions.map((i, n) => {
                    const [topic, prompt] = paper.objective[i];
                    const disabled = used.has(i) || selected.answers[n] === null;
                    return (
                      <label className="lr-tick" key={i}>
                        <input
                          type="checkbox"
                          disabled={disabled}
                          checked={questions.includes(i)}
                          onChange={(e) =>
                            setQuestions(
                              e.target.checked
                                ? [...questions, i]
                                : questions.filter((k) => k !== i),
                            )
                          }
                        />
                        {n + 1}. {topic} · {prompt} ·{' '}
                        {used.has(i)
                          ? 'Already linked'
                          : disabled
                            ? 'Unanswered'
                            : selected.answers[n] === 0
                              ? 'Correct'
                              : 'Incorrect'}
                      </label>
                    );
                  })}
                </div>
                <strong>
                  Selected marks · {mark}/{questions.length}
                </strong>
              </>
            )}
          </>
        ) : (
          <>
            <Field label="Task title">
              <input required maxLength={200} name="title" />
            </Field>
            <Field label="Question or criterion">
              <input
                name="criterion"
                required
                maxLength={200}
                placeholder="Q4 · Compare unlike fractions"
              />
            </Field>
            <div className="lr-fields">
              <Field label="Marks earned">
                <input name="score" required type="number" min={0} max={1000} />
              </Field>
              <Field label="Marks available">
                <input name="total" type="number" required min={1} max={1000} />
              </Field>
            </div>
            <Field label="Assessment date">
              <input required name="date" type="date" max={today()} defaultValue={today()} />
            </Field>
          </>
        )}
        <label className="lr-tick">
          <input type="checkbox" required />I checked that this evidence measures {skill.code}.
        </label>
        <Button type="submit" disabled={busy}>
          Approve skill evidence
        </Button>
        {notice && <small role="status">{notice}</small>}
      </form>
    </details>
  );
}
