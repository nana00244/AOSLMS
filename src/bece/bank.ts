import { formOf } from './forms.ts';
import { expand } from './variants.ts';
import { core } from './core.ts';
import { applied } from './applied.ts';
import { languages } from './languages.ts';
import type { Submission } from './types.ts';

export const version = '2026.1';
export const papers = [...core, ...applied, ...languages].map(expand);
export const paperFor = (subject: string) => papers.find((p) => p.subject === subject);
export function validSubmission(s: Submission) {
  const p = paperFor(s.subject);
  if (!p || s.version !== version) return false;
  if (s.mode === 'written')
    return (
      !s.questions.length &&
      !s.answers.length &&
      s.written.length === 1 &&
      !!p.written[s.written[0].index] &&
      !!s.written[0].response.trim()
    );
  return (
    !s.written.length &&
    s.questions.length === s.answers.length &&
    s.questions.length > 0 &&
    (s.mode === 'mock'
      ? s.questions.length === 40 && s.questions.every((i) => formOf(i) === formOf(s.questions[0]))
      : s.mode === 'drill' && s.questions.length <= 40 && s.answers.some((a) => a !== null)) &&
    new Set(s.questions).size === s.questions.length &&
    s.questions.every((i) => !!p.objective[i]) &&
    s.answers.every((a) => a === null || (Number.isInteger(a) && a >= 0 && a < 4))
  );
}
export function validMarks(subject: string, written: Submission['written'], marks: number[]) {
  const p = paperFor(subject);
  return (
    !!p &&
    written.length > 0 &&
    marks.length === written.length &&
    marks.every((m, i) => Number.isInteger(m) && m >= 0 && m <= p.written[written[i].index]?.[2])
  );
}
export const grade = (s: Submission) => s.answers.filter((a) => a === 0).length;
