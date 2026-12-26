import { useEffect, useRef, useState } from 'react';
import { Flag, Volume2, Clock3 } from 'lucide-react';
import { Button } from '../components/ui';
import { paperFor, grade } from './bank';
import { retainMock, sendMock } from './offline';
import { level, formNames, formOf } from './forms';
import type { Attempt } from './types';
import type { Draft } from './model';

function Listening({ text }: { text: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  return (
    <div className="bc-stack">
      <Button
        variant="secondary"
        onClick={() => {
          if (!window.speechSynthesis) {
            setFailed(true);
            return;
          }
          window.speechSynthesis.cancel();
          const audio = new SpeechSynthesisUtterance(text);
          audio.lang = 'fr-FR';
          audio.rate = 0.9;
          audio.onerror = () => setFailed(true);
          window.speechSynthesis.speak(audio);
        }}
      >
        <Volume2 size={17} />
        Listen in French
      </Button>
      {failed && <span role="status">Audio unavailable. Use the transcript below.</span>}
      <details>
        <summary>Read transcript</summary>
        <p lang="fr">{text}</p>
      </details>
    </div>
  );
}
export function Runner({
  initial,
  storageKey,
  owner,
  studentId,
  preview,
  onClose,
}: {
  initial: Draft;
  storageKey: string;
  owner: string;
  studentId: string;
  preview: boolean;
  onClose: (result?: Attempt) => void;
}) {
  const [d, set] = useState(initial);
  const [now, tick] = useState(Date.now);
  const [busy, saving] = useState(false);
  const [error, fail] = useState('');
  const [storageError, warn] = useState(false);
  const [queued, stored] = useState(false);
  const seen = useRef(Date.now());
  const changed = useRef(!!initial.clockChanged);
  const attempted = useRef(false);
  const a = d.attempt;
  const p = paperFor(a.subject)!;
  const pos = d.position;
  const q = p.objective[a.questions[pos]];
  const written = a.written[0];
  const task = written && p.written[written.index];
  const remaining = d.deadline ? Math.max(0, Math.ceil((d.deadline - now) / 1000)) : null;
  const locked = busy || d.locked || remaining === 0;
  const missing = a.answers.filter((x) => x === null).length;
  const listening = q?.[0] === 'Compréhension orale';
  useEffect(() => {
    if (!d.deadline) return;
    const timer = setInterval(() => {
      const time = Date.now();
      if (time < seen.current - 2000) changed.current = true;
      seen.current = Math.max(time, seen.current);
      tick(time);
    }, 500);
    return () => clearInterval(timer);
  }, [d.deadline]);
  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ ...d, lastSeen: seen.current, clockChanged: changed.current }),
      );
    } catch {
      warn(true);
    }
  }, [d, storageKey]);
  function change(patch: Partial<Draft>) {
    if (locked || (d.deadline && Date.now() >= d.deadline)) return;
    set({ ...d, ...patch });
  }
  function answer(value: number) {
    change({ attempt: { ...a, answers: a.answers.map((v, i) => (i === pos ? value : v)) } });
  }
  function clear() {
    try {
      if (JSON.parse(localStorage.getItem(storageKey) ?? 'null')?.attempt.id === a.id)
        localStorage.removeItem(storageKey);
    } catch {
      /* Storage disabled. */
    }
  }
  async function finish() {
    if (attempted.current) return;
    attempted.current = true;
    const completed = Date.now();
    const attempt = {
      ...a,
      conditions: a.conditions ?? {
        started: d.started ?? completed,
        completed,
        deadline: d.deadline,
        resumed: !!d.resumed,
        offline: !navigator.onLine,
        extra: !!d.extra,
        clockChanged: changed.current || !d.started,
      },
    };
    const frozen = { ...d, attempt, locked: true };
    try {
      localStorage.setItem(storageKey, JSON.stringify(frozen));
    } catch {
      warn(true);
    }
    set(frozen);
    saving(true);
    fail('');
    try {
      const entry = preview ? undefined : await retainMock({ owner, studentId, attempt });
      if (entry) stored(true);
      const result = preview
        ? {
            ...a,
            studentId: '',
            classId: '',
            correct: grade(a),
            submittedAt: new Date().toISOString(),
          }
        : await sendMock(entry!);
      clear();
      onClose(result);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not submit. Reconnect and retry.');
      saving(false);
      attempted.current = false;
    }
  }
  useEffect(() => {
    if ((remaining === 0 || initial.locked) && !error && !busy) void finish();
  }, [remaining, error, busy]);
  return (
    <section className="bc-card bc-stack">
      <div className="bc-row">
        <h2>
          {p.subject} {a.mode === 'mock' ? '· Form ' + formNames[formOf(a.questions[0])] : ''} ·{' '}
          {task ? 'Written practice' : a.mode === 'mock' ? 'Timed mock' : 'Topic practice'}
        </h2>
        {remaining !== null && (
          <strong className="bc-clock" role="timer">
            <Clock3 size={18} />
            {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
          </strong>
        )}
      </div>
      {storageError && (
        <p role="alert">Device storage unavailable. Stay on this page until submission.</p>
      )}
      {preview && <p>Teacher preview · Results are temporary.</p>}
      {q && (
        <>
          <div className="bc-row">
            <strong>
              {pos + 1} of {a.questions.length} · {q[0]} · {level(q)}
            </strong>
            <Button
              variant="ghost"
              disabled={locked}
              aria-pressed={d.flags.includes(pos)}
              onClick={() =>
                change({
                  flags: d.flags.includes(pos)
                    ? d.flags.filter((i) => i !== pos)
                    : [...d.flags, pos],
                })
              }
            >
              <Flag size={16} />
              {d.flags.includes(pos) ? 'Remove flag' : 'Flag for review'}
            </Button>
          </div>
          <progress
            max={a.questions.length}
            value={a.questions.length - missing}
            aria-label="Answered"
          />
          {listening && <Listening key={pos} text={q[1].split('\n\n')[0]} />}
          <h3 dir="auto" className="bc-text">
            {listening ? q[1].split('\n\n')[1] : q[1]}
          </h3>
          <div className="bc-options">
            {d.orders[pos].map((v, i) => (
              <button
                key={i}
                disabled={locked}
                aria-pressed={a.answers[pos] === v}
                onClick={() => answer(v)}
              >
                <b>{'ABCD'[i]}</b> <span dir="auto">{q[v + 2]}</span>
              </button>
            ))}
          </div>
          <div className="bc-row">
            <Button
              variant="secondary"
              disabled={locked || pos === 0}
              onClick={() => change({ position: pos - 1 })}
            >
              Previous
            </Button>
            <span>{missing} unanswered</span>
            <Button
              disabled={locked || pos === a.questions.length - 1}
              onClick={() => change({ position: pos + 1 })}
            >
              Next
            </Button>
          </div>
          <div className="bc-grid">
            {a.questions.map((_, i) => (
              <button
                key={i}
                disabled={locked}
                aria-label={
                  'Question ' +
                  (i + 1) +
                  (d.flags.includes(i) ? ' flagged' : '') +
                  (a.answers[i] === null ? ' unanswered' : ' answered')
                }
                aria-current={pos === i ? 'step' : undefined}
                className={a.answers[i] !== null ? 'done' : ''}
                onClick={() => change({ position: i })}
              >
                {i + 1}
                {d.flags.includes(i) && <Flag size={11} />}
              </button>
            ))}
          </div>
        </>
      )}
      {task && (
        <>
          <strong>
            {task[0]} · {task[2]} marks
          </strong>
          <h3 dir="auto">{task[1]}</h3>
          <textarea
            dir="auto"
            aria-label="Written response"
            rows={10}
            maxLength={8000}
            placeholder="Write your response here…"
            disabled={locked}
            value={written.response}
            onChange={(e) =>
              change({ attempt: { ...a, written: [{ ...written, response: e.target.value }] } })
            }
          />
          <small>
            {written.response.length} / 8000 characters · Your teacher will mark this response.
          </small>
        </>
      )}
      {error && <p role="alert">{error} Your submission is locked. Retry when connected.</p>}
      <div className="bc-row">
        <Button
          variant="ghost"
          disabled={busy || (!!d.locked && !queued)}
          onClick={() => {
            if (d.locked && queued) {
              clear();
              onClose();
              return;
            }
            if (confirm('Discard this paper and your answers?')) {
              clear();
              onClose();
            }
          }}
        >
          {d.locked && queued ? 'Keep on device and close' : 'Discard paper'}
        </Button>
        <Button
          disabled={
            busy ||
            (task ? !written.response.trim() : a.mode === 'drill' && missing === a.questions.length)
          }
          onClick={() => {
            if (
              !error &&
              missing &&
              !confirm('Submit with ' + missing + ' unanswered? They will score zero.')
            )
              return;
            void finish();
          }}
        >
          {busy
            ? 'Submitting…'
            : error
              ? 'Retry submission'
              : task
                ? 'Submit written response'
                : 'Submit answers'}
        </Button>
      </div>
    </section>
  );
}
