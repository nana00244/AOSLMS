import { exposures, formOf } from './forms';
import { papers, paperFor, version } from './bank';
import { shuffled } from '../nacca/attemptOrder';
import type { Attempt, Submission, SubjectBank } from './types';
export interface Draft {
  attempt: Submission;
  orders: number[][];
  deadline?: number;
  position: number;
  flags: number[];
  locked?: boolean;
  started?: number;
  extra?: boolean;
  lastSeen?: number;
  resumed?: boolean;
  clockChanged?: boolean;
}
export function start(
  p: SubjectBank,
  mode: Submission['mode'],
  topic = '',
  task = 0,
  extra = false,
  form = 0,
  history: Attempt[] = [],
): Draft {
  const counts = exposures(p, history);
  const questions =
    mode === 'written'
      ? []
      : p.objective
          .map((_, i) => i)
          .filter((i) => (mode === 'mock' ? formOf(i) === form : p.objective[i][0] === topic))
          .sort((i, j) => (mode === 'mock' ? 0 : counts[i] - counts[j]))
          .slice(0, 40);
  return {
    attempt: {
      id: crypto.randomUUID(),
      subject: p.subject,
      version,
      mode,
      answers: questions.map(() => null),
      questions,
      written: mode === 'written' ? [{ index: task, response: '' }] : [],
    },
    position: 0,
    started: Date.now(),
    extra,
    flags: [],
    orders: questions.map(() => shuffled([0, 1, 2, 3])),
    deadline: mode === 'mock' ? Date.now() + p.minutes * 60000 * (extra ? 1.5 : 1) : undefined,
  };
}
export function restore(key: string): Draft | undefined {
  try {
    const d: Draft = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!d.locked) {
      d.resumed = true;
      if (d.lastSeen && Date.now() < d.lastSeen - 2000) d.clockChanged = true;
    }
    const a = d.attempt;
    const p = paperFor(a.subject);
    if (
      !p ||
      a.version !== version ||
      !Array.isArray(d.flags) ||
      !Number.isInteger(d.position) ||
      d.position < 0 ||
      !a.id
    )
      return;
    if (a.mode === 'written')
      return p.written[a.written[0].index] && typeof a.written[0].response === 'string'
        ? d
        : undefined;
    if (
      a.mode === 'mock' &&
      (!d.deadline || !Number.isFinite(d.deadline) || a.questions.length !== 40)
    )
      return;
    if (
      a.questions.length === a.answers.length &&
      a.questions[d.position] !== undefined &&
      a.questions.every((q, i) => p.objective[q] && d.orders[i].slice().sort().join('') === '0123')
    )
      return d;
  } catch {
    return;
  }
}
export function topics(attempts: Attempt[]) {
  const rows = new Map<
    string,
    { subject: string; topic: string; correct: number; total: number }
  >();
  // Newest evidence for each distinct item wins. Repeating an easy drill cannot inflate coverage.
  const seen = new Set<string>();
  for (const a of attempts) {
    const p = paperFor(a.subject);
    if (!p || a.version !== version || a.reviewFlags?.includes('Form flagged by school')) continue;
    a.questions.forEach((q, i) => {
      const id = a.subject + ':' + q;
      if (seen.has(id) || !p.objective[q]) return;
      seen.add(id);
      const topic = p.objective[q][0];
      const key = a.subject + ':' + topic;
      const row = rows.get(key) ?? { subject: a.subject, topic, correct: 0, total: 0 };
      row.total++;
      if (a.answers[i] === 0) row.correct++;
      rows.set(key, row);
    });
  }
  return [...rows.values()].sort(
    (a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total,
  );
}
export function revision(attempts: Attempt[], start: string) {
  const priority = topics(attempts)
    .filter((r) => r.correct < r.total)
    .slice(0, 4);
  if (!priority.length || !Number.isFinite(Date.parse(start))) return [];
  return Array.from({ length: 7 }, (_, i) => ({
    date: new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10),
    ...priority[i % priority.length],
    action:
      i >= priority.length
        ? 'Recall without notes, then repeat the drill'
        : 'Review errors, then practise the topic',
  }));
}
export function aggregate(grades: Record<string, number>) {
  const valid = (p: SubjectBank) =>
    Number.isInteger(grades[p.subject]) && grades[p.subject] >= 1 && grades[p.subject] <= 9;
  const core = papers.slice(0, 4);
  const other = papers
    .slice(4)
    .filter(valid)
    .sort((a, b) => grades[a.subject] - grades[b.subject])
    .slice(0, 2);
  if (!core.every(valid) || other.length < 2) return;
  const chosen = [...core, ...other].map((p) => p.subject);
  return { chosen, total: chosen.reduce((sum, name) => sum + grades[name], 0) };
}
