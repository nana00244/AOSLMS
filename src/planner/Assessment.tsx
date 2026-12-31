import { readTopic } from './topicId';
import { useMemo, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { ArrowUp, ArrowDown, Plus, Printer, Trash2 } from 'lucide-react';
import { Button, Field } from '../components/ui';
import type { Skill } from '../recovery/content';
import type { Question } from './types';
import {
  editOption,
  itemBank,
  keyText,
  letter,
  marks,
  questionIssue,
  suggestQuestions,
} from './paper';
import './paper.css';
export { suggestQuestions };

function blank(mcq: boolean): Question {
  return {
    id: crypto.randomUUID(),
    prompt: '',
    options: mcq ? ['', '', '', ''] : [],
    answer: '',
    rubric: [{ description: mcq ? 'Selects the correct option.' : '', marks: 1 }],
  };
}
const points = (n: number) => n + (n === 1 ? ' mark' : ' marks');
const total = (qs: Question[]) => qs.reduce((sum, q) => sum + marks(q), 0);

export function Assessment({
  skill,
  questions,
  onChange,
}: {
  skill: Skill;
  questions: Question[];
  onChange: (qs: Question[]) => void;
}) {
  const bank = useMemo(() => itemBank(skill), [skill]);
  const [source, pick] = useState('');
  const [opened, expand] = useState<string>();
  const remaining = bank.filter(({ q }) => !questions.some((item) => item.id === q.id));
  const selected = remaining.find(({ q }) => q.id === source) ?? remaining[0];
  const full = questions.length >= 30;
  const add = (q: Question) => {
    if (full) return;
    onChange([...questions, q]);
    expand(q.id);
    pick('');
  };
  function move(index: number, to: number) {
    const next = questions.slice();
    next.splice(to, 0, ...next.splice(index, 1));
    onChange(next);
  }
  return (
    <section className="tp-paper tp-stack">
      <div className="tp-row">
        <h3>Assessment</h3>
        <strong aria-live="polite">
          {questions.length} / 30 questions · {points(total(questions))}
        </strong>
      </div>
      <p>Review the suggested questions and mark allocations. You can also write your own.</p>
      {selected && !full && (
        <div className="tp-pick">
          <Field label={'Question bank · ' + skill.code}>
            <select value={selected.q.id} onChange={(e) => pick(e.target.value)}>
              {remaining.map(({ q, difficulty, type }, i) => (
                <option key={q.id} value={q.id}>
                  {i + 1}. {type.replace('_', ' ')} · Level {difficulty} · {q.prompt.slice(0, 90)}
                </option>
              ))}
            </select>
          </Field>
          <p className="tp-copy">{selected.q.prompt}</p>
          <Button type="button" variant="secondary" onClick={() => add(selected.q)}>
            <Plus size={16} /> Add from bank
          </Button>
        </div>
      )}
      {!full && (
        <div className="tp-tools">
          {!questions.length && !readTopic(skill.id) && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => onChange(suggestQuestions(skill))}
            >
              Suggest questions
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={() => add(blank(false))}>
            Add written question
          </Button>
          <Button type="button" variant="secondary" onClick={() => add(blank(true))}>
            Add multiple choice
          </Button>
        </div>
      )}
      {questions.map((q, i) => {
        const issue = questionIssue(q);
        const update = (next: Question) => onChange(questions.map((o, n) => (n === i ? next : o)));
        return (
          <div className="tp-question" key={q.id}>
            <div className="tp-tools">
              <b>
                Q{i + 1} · {points(marks(q))}
              </b>
              <Button
                type="button"
                variant="ghost"
                aria-label={'Move question ' + (i + 1) + ' up'}
                disabled={!i}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp size={16} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                aria-label={'Move question ' + (i + 1) + ' down'}
                disabled={i === questions.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown size={16} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                aria-label={'Remove question ' + (i + 1)}
                onClick={() => onChange(questions.filter((_, n) => n !== i))}
              >
                <Trash2 size={16} />
              </Button>
            </div>
            <button
              type="button"
              className="tp-prompt"
              aria-expanded={opened === q.id}
              onClick={() => expand(opened === q.id ? undefined : q.id)}
            >
              <span className="tp-copy">{q.prompt || 'New question'}</span>
              <strong>{opened === q.id ? 'Close' : 'Edit'}</strong>
            </button>
            {issue ? (
              <p className="tp-issue" role="status">
                {issue}
              </p>
            ) : (
              <small>Key · {keyText(q)}</small>
            )}
            {opened === q.id && <Editor q={q} update={update} />}
          </div>
        );
      })}
    </section>
  );
}

function Editor({ q, update }: { q: Question; update: (q: Question) => void }) {
  return (
    <div className="tp-stack tp-edit">
      <Field label="Question">
        <textarea
          rows={3}
          maxLength={3000}
          value={q.prompt}
          onChange={(e) => update({ ...q, prompt: e.target.value })}
        />
      </Field>
      {q.options.length ? (
        <>
          <div className="tp-options">
            {q.options.map((option, i) => (
              <Field label={'Option ' + letter(i)} key={i}>
                <input
                  maxLength={1000}
                  value={option}
                  onChange={(e) => update(editOption(q, i, e.target.value))}
                />
              </Field>
            ))}
          </div>
          <Field label="Correct option">
            <select
              value={
                q.answer.trim() ? q.options.findIndex((o) => o.trim() === q.answer.trim()) : -1
              }
              onChange={(e) => update({ ...q, answer: q.options[Number(e.target.value)] ?? '' })}
            >
              <option value={-1}>Choose a key</option>
              {q.options.map((o, i) => (
                <option key={i} value={i} disabled={!o.trim()}>
                  {letter(i)}. {o}
                </option>
              ))}
            </select>
          </Field>
        </>
      ) : (
        <Field label="Expected response or marking guidance">
          <textarea
            rows={3}
            value={q.answer}
            maxLength={3000}
            onChange={(e) => update({ ...q, answer: e.target.value })}
          />
        </Field>
      )}
      <strong>Marking rubric</strong>
      {q.rubric.map((r, i) => {
        const change = (patch: Partial<typeof r>) =>
          update({ ...q, rubric: q.rubric.map((o, n) => (i === n ? { ...o, ...patch } : o)) });
        return (
          <div className="tp-criterion" key={i}>
            <Field label={'Criterion ' + (i + 1)}>
              <textarea
                rows={2}
                maxLength={500}
                value={r.description}
                onChange={(e) => change({ description: e.target.value })}
              />
            </Field>
            <Field label="Marks">
              <input
                type="number"
                min={1}
                max={100}
                step={1}
                value={r.marks || ''}
                onChange={(e) => change({ marks: Number(e.target.value) })}
              />
            </Field>
            <Button
              type="button"
              variant="ghost"
              aria-label={'Remove criterion ' + (i + 1)}
              disabled={q.rubric.length === 1}
              onClick={() => update({ ...q, rubric: q.rubric.filter((_, n) => i !== n) })}
            >
              <Trash2 size={16} />
            </Button>
          </div>
        );
      })}
      <div>
        <Button
          type="button"
          variant="secondary"
          disabled={q.rubric.length >= 8}
          onClick={() => update({ ...q, rubric: [...q.rubric, { description: '', marks: 1 }] })}
        >
          Add criterion
        </Button>
      </div>
    </div>
  );
}
export function PrintExam({
  questions,
  title,
  school,
}: {
  questions: Question[];
  title: string;
  school: string;
}) {
  const [minutes, change] = useState('45');
  const [instructions, edit] = useState(
    'Answer all questions. Circle one option where choices are given. Use extra paper if necessary.',
  );
  const [sheet, printSheet] = useState<'pupil' | 'teacher'>();
  const guide = sheet === 'teacher';
  const duration = Number(minutes);
  const invalid = questions.findIndex((q) => questionIssue(q));
  const ready =
    invalid === -1 &&
    Number.isInteger(duration) &&
    duration >= 1 &&
    duration <= 360 &&
    !!instructions.trim();
  function print(mode: 'teacher' | 'pupil') {
    if (!ready) return;
    flushSync(() => printSheet(mode));
    try {
      window.print();
    } finally {
      printSheet(undefined);
    }
  }
  if (!questions.length) return <p>Add at least one question to prepare an examination paper.</p>;
  return (
    <section className="tp-paper tp-stack">
      <div className="tp-row">
        <h3>Exam paper</h3>
        <strong>
          {questions.length} {questions.length === 1 ? 'question' : 'questions'} ·{' '}
          {points(total(questions))}
        </strong>
      </div>
      <div className="tp-exam-settings">
        <Field label="Time (minutes)">
          <input
            type="number"
            step={1}
            min={1}
            max={360}
            value={minutes}
            onChange={(e) => change(e.target.value)}
          />
        </Field>
        <Field label="Exam instructions">
          <textarea
            rows={2}
            maxLength={1500}
            value={instructions}
            onChange={(e) => edit(e.target.value)}
          />
        </Field>
      </div>
      <details className="tp-question">
        <summary>Review questions and marking guide</summary>
        <Items questions={questions} guide />
      </details>
      {!ready && (
        <p className="tp-issue" role="status">
          {invalid !== -1
            ? 'Q' + (invalid + 1) + ' · ' + questionIssue(questions[invalid])
            : 'Provide instructions and a duration of 1–360 whole minutes.'}
        </p>
      )}
      <div className="tp-tools">
        <Button disabled={!ready} type="button" onClick={() => print('pupil')}>
          <Printer size={16} /> Print exam paper
        </Button>
        <Button
          disabled={!ready}
          type="button"
          variant="secondary"
          onClick={() => print('teacher')}
        >
          <Printer size={16} /> Print marking guide
        </Button>
      </div>
      {sheet &&
        createPortal(
          <section className="tp-sheet">
            <header>
              <b>{school}</b>
              <h1>{title}</h1>
              <strong>
                {guide ? 'Teacher marking guide' : 'Examination paper'} · {minutes} minutes ·{' '}
                {points(total(questions))}
              </strong>
            </header>
            {!guide && <p>Name ______________________________ &nbsp; Date ______________</p>}
            <p className="tp-copy">{instructions}</p>
            <Items questions={questions} guide={guide} />
          </section>,
          document.body,
        )}
    </section>
  );
}

// The printable pupil portal contains only prompts, options, mark totals and working space.
function Items({ questions, guide }: { questions: Question[]; guide: boolean }) {
  return (
    <ol className="tp-items">
      {questions.map((q, index) => (
        <li key={index}>
          <span className="tp-copy" dir="auto">
            {q.prompt}
          </span>{' '}
          <b>({points(marks(q))})</b>
          {!!q.options.length && (
            <ol type="A">
              {q.options.map((option, i) => (
                <li key={i} dir="auto">
                  {option}
                </li>
              ))}
            </ol>
          )}
          {guide ? (
            <div className="tp-guide">
              <strong className="tp-copy">Key · {keyText(q)}</strong>
              <ul>
                {q.rubric.map((r, i) => (
                  <li key={i}>
                    {r.description} <b>({points(r.marks)})</b>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            !q.options.length &&
            Array.from({ length: Math.min(8, marks(q) + 1) }, (_, i) => (
              <div className="tp-answer-line" key={i} />
            ))
          )}
        </li>
      ))}
    </ol>
  );
}
