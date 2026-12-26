import { it, expect } from 'vitest';
import { papers, validSubmission, validMarks, grade } from './bank';
import { start, aggregate, topics, revision } from './model';

it('has complete, distinct, gradeable papers with marking guides across 11 subjects', () => {
  expect(new Set(papers.map((p) => p.subject)).size).toEqual(11);
  for (const p of papers) {
    expect(p.objective.length).toBe(200);
    expect(p.written.length).toBeGreaterThanOrEqual(6);
    expect(new Set([...p.objective, ...p.written].map((q) => q[1])).size).toBe(
      200 + p.written.length,
    );
    for (const q of p.objective) {
      expect(q.every((s) => s.trim().length > 0)).toBe(true);
      expect(new Set(q.slice(2, 6).map((s) => s.trim().toLowerCase())).size, q[1]).toBe(4);
    }
    for (const [index, q] of p.written.entries()) {
      expect(q[3].length).toBeGreaterThan(10);
      const { attempt } = start(p, 'written', '', index);
      expect(validSubmission(attempt)).toBe(false);
      attempt.written[0].response = 'Attempt';
      expect(validSubmission(attempt)).toBe(true);
      expect(validMarks(p.subject, attempt.written, [q[2]])).toBe(true);
      expect(validMarks(p.subject, attempt.written, [q[2] + 1])).toBe(false);
    }
  }
});
it('retains canonical choices, handles timeout and rejects duplicate questions', () => {
  for (const p of papers) {
    const { attempt, orders, deadline } = start(p, 'mock');
    expect(orders.every((o) => o.slice().sort().join('') === '0123')).toBe(true);
    expect(deadline).toBeLessThanOrEqual(Date.now() + p.minutes * 60000);
    expect(validSubmission(attempt)).toBe(true);
    expect(grade(attempt)).toBe(0);
    attempt.answers[1] = 0;
    expect(grade(attempt)).toBe(1);
    attempt.questions[1] = attempt.questions[0];
    expect(validSubmission(attempt)).toBe(false);
  }
});
it('prioritises missed topics, counts repeated items once and requires six graded subjects', () => {
  const p = papers[0];
  const a = {
    ...start(p, 'mock').attempt,
    correct: 39,
    submittedAt: '2026-12-12',
    studentId: 'a',
    classId: 'b',
  };
  a.answers.fill(0);
  a.answers[0] = null;
  expect(topics([a, a]).reduce((n, t) => n + t.total, 0)).toBe(40);
  const plan = revision([a], '2026-12-31');
  expect(plan).toHaveLength(7);
  expect(plan[0].topic).toBe(p.objective[0][0]);
  expect(plan[6].date).toBe('2027-01-06');
  const grades = Object.fromEntries(papers.slice(0, 5).map((p) => [p.subject, 2]));
  expect(aggregate(grades)).toBeUndefined();
  expect(aggregate({ ...grades, French: 9, Arabic: 1 })?.total).toBe(11);
});

it('keeps form boundaries, canonical grading, and question exposure across all papers', async () => {
  const { nextForm, level } = await import('./forms');
  for (const p of papers) {
    const used = new Set<number>();
    const history: import('./types').Attempt[] = [];
    for (let n = 0; n < 5; n++) {
      const draft = start(p, 'mock', '', 0, false, n);
      const a = draft.attempt;
      expect(a.questions).toHaveLength(40);
      expect(validSubmission(a)).toBe(true);
      expect(a.questions.every((i) => !used.has(i))).toBe(true);
      expect(new Set(a.questions.map((i) => level(p.objective[i]))).size).toBeGreaterThan(1);
      expect(nextForm(p, history)).toBe(n);
      history.push({
        ...a,
        studentId: 'one',
        classId: 'room',
        submittedAt: '2026-12-01',
        correct: 0,
      });
      a.questions.forEach((i) => used.add(i));
      const mixed = [...a.questions];
      mixed[0] = (mixed[0] + 40) % 200;
      expect(validSubmission({ ...a, questions: mixed })).toBe(false);
    }
    expect(used.size).toBe(200);
  }
});
