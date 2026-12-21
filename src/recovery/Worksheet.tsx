import { useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Printer } from 'lucide-react';
import { Button, Field } from '../components/ui';
import { today } from '../data';
import { answerKey, worksheet, title, skillById, type Skill, type Stage } from './content';
import { percentage, band, type Result, type Evidence } from './model';

export function Score({ result }: { result?: Evidence }) {
  const missed = result?.missedIds?.length
    ? skillById.get(result.skillId)?.items.filter((i) => result.missedIds?.includes(i.id))
    : [];
  return (
    <div className="lr-score">
      <strong data-band={band(result)}>
        {result ? percentage(result) + '% · ' : ''}
        {band(result)}
      </strong>
      {result && (
        <small>
          {result.correct}/{result.total} · {result.source} · {result.date}
        </small>
      )}
      {!!missed?.length && (
        <details className="lr-details">
          <summary>Review missed items ({missed.length})</summary>
          <ol>
            {missed.map((q) => (
              <li key={q.id}>
                {q.stem}
                <p>
                  {q.misconception
                    ? 'Check for: ' + q.misconception
                    : q.explanation || answerKey(q)}
                </p>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

export function Worksheet({
  skill,
  stage,
  classId,
  seen,
  alternate,
  changeForm,
}: {
  seen: Set<string>;
  alternate: boolean;
  changeForm: (next: boolean) => void;
  skill: Skill;
  stage: Stage;
  classId: string;
}) {
  const [printing, setPrinting] = useState(false);
  const questions = worksheet(skill, stage, seen, alternate);
  function print() {
    // Only mount the pupil sheet during printing. The review key and roster
    // remain outside the print portal even when the teacher expands the key.
    flushSync(() => setPrinting(true));
    try {
      window.print();
    } finally {
      setPrinting(false);
    }
  }
  return (
    <div className="lr-stack">
      <div className="lr-between">
        <strong>
          {stage} · {questions.length} marks
        </strong>
        <Button variant="secondary" type="button" onClick={print}>
          <Printer size={16} /> Print worksheet
        </Button>
      </div>
      <div className="lr-between">
        <small>
          {seen.size} distinct items marked for this learner ·{' '}
          {alternate ? 'Alternative' : 'Standard'} form
        </small>
        <Button type="button" variant="secondary" onClick={() => changeForm(!alternate)}>
          Use {alternate ? 'standard' : 'alternative'} form
        </Button>
      </div>
      {questions.some((q) => seen.has(q.id)) && (
        <small>
          Previously marked items on this sheet. Try the other form or a fresh example to confirm
          understanding.
        </small>
      )}
      <details className="lr-details">
        <summary>Preview questions and teacher key</summary>
        <ol>
          {questions.map((q) => (
            <li key={q.id}>
              {q.stem}
              {q.type === 'mcq' && (
                <div>
                  {q.options
                    ?.map((option, i) => String.fromCharCode(65 + i) + '. ' + option)
                    .join(' · ')}
                </div>
              )}
              <p>
                <strong>{answerKey(q)}</strong> {q.explanation}
              </p>
            </li>
          ))}
        </ol>
      </details>
      {printing &&
        createPortal(
          <section className="lr-sheet">
            <p>
              {classId} · {skill.subject} · {stage} · {alternate ? 'Alternative' : 'Standard'} ·{' '}
              {questions.map((q) => skill.items.indexOf(q) + 1).join('–')}
            </p>
            <h1>{title(skill)}</h1>
            <p>Name ______________________________________ &nbsp; Date ________________</p>
            <p>
              Answer every question independently. Circle one option where given. Each question
              carries one mark.
            </p>
            <ol>
              {questions.map((q) => (
                <li key={q.id}>
                  {q.stem}
                  {q.type === 'mcq' && (
                    <div>
                      {q.options?.map((option, i) => (
                        <span key={i}>
                          {String.fromCharCode(65 + i)}. {option}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="lr-lines" />
                </li>
              ))}
            </ol>
            <p>Explain how you found one answer.</p>
            <div className="lr-lines" />
            <div className="lr-lines" />
          </section>,
          document.body,
        )}
    </div>
  );
}

export function ScoreForm({
  skill,
  stage,
  onSave,
  seen,
  alternate,
  min,
}: {
  skill: Skill;
  stage: Stage;
  min?: string;
  seen: Set<string>;
  alternate: boolean;
  onSave: (r: Result) => void;
}) {
  const [count, setCount] = useState('');
  const [missed, setMissed] = useState<string[]>([]);
  const questions = worksheet(skill, stage, seen, alternate);
  const total = questions.length;
  return (
    <form
      className="lr-fields"
      onSubmit={(e) => {
        e.preventDefault();
        if (count === '') return;
        const form = new FormData(e.currentTarget);
        const date = String(form.get('date'));
        const feedback = form.get('feedback') as Result['feedback'];
        onSave({
          correct: Number(count),
          ...(feedback ? { feedback } : {}),
          total,
          date,
          recordedAt: new Date().toISOString(),
          itemIds: questions.map((q) => q.id),
          formVersion: 1,
          ...(missed.length ? { missedIds: missed } : {}),
        });
      }}
    >
      <Field label="Date checked">
        <input name="date" type="date" required defaultValue={today()} min={min} max={today()} />
      </Field>
      <Field label={'Correct out of ' + total}>
        <input
          required
          type="number"
          inputMode="numeric"
          min={0}
          max={total}
          value={count}
          onChange={(e) => {
            setMissed([]);
            setCount(e.target.value);
          }}
        />
      </Field>
      {stage !== 'Diagnostic' && (
        <Field label="How well did the method work?">
          <select name="feedback">
            <option value="">No feedback</option>
            <option>Helpful</option>
            <option>Needs adapting</option>
            <option>Try a different method</option>
          </select>
        </Field>
      )}
      <details className="lr-details lr-missed">
        <summary>Mark missed questions (optional)</summary>
        <div className="lr-stack">
          <small>
            Tick every missed question to calculate the score and guide the next lesson. Editing the
            total clears these selections.
          </small>
          {questions.map((q, i) => (
            <label key={q.id} className="lr-tick">
              <input
                type="checkbox"
                checked={missed.includes(q.id)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? [...missed, q.id]
                    : missed.filter((id) => id !== q.id);
                  setMissed(next);
                  setCount(String(total - next.length));
                }}
              />
              {i + 1}. {q.stem}
            </label>
          ))}
        </div>
      </details>
      <small>
        By saving, you confirm you reviewed the questions and marking guide for {skill.code} ·{' '}
        {skill.subject}.
      </small>
      <Button type="submit">Save {stage.toLowerCase()}</Button>
    </form>
  );
}
