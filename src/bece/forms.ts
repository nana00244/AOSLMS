import type { Attempt, Objective, SubjectBank } from './types.ts';
export const edition = '2026.2';
export const formNames = ['A', 'B', 'C', 'D', 'E'];
export const formOf = (q: number) => Math.floor(q / 40);
export function exposures(p: SubjectBank, history: Attempt[]) {
  const counts = p.objective.map(() => 0);
  for (const a of history)
    if (a.subject === p.subject)
      for (const q of a.questions) if (counts[q] !== undefined) counts[q]++;
  return counts;
}
export function nextForm(p: SubjectBank, history: Attempt[]) {
  const counts = exposures(p, history);
  return formNames
    .map((_, i) => ({
      i,
      n: counts.slice(i * 40, i * 40 + 40).reduce((a, b) => a + b, 0),
      last: history.findIndex(
        (a) => a.subject === p.subject && a.questions.some((q) => formOf(q) === i),
      ),
    }))
    .sort((a, b) => a.n - b.n || b.last - a.last)[0].i;
}
// Provisional reading and reasoning load, pending teacher calibration.
export function level(q: Objective) {
  const words = q[1].trim().split(/\s+/).length;
  return words > 49 ||
    /How many items|Combien|ɛkaa|كم بقي/.test(q[1]) ||
    /explain|infer|conclude|least likely|total cost|remaining|because|pourquoi|لماذا|adɛn/i.test(
      q[1],
    )
    ? 'Challenge'
    : words > 13 || /which example|which situation|calculate|find|solve|how many/i.test(q[1])
      ? 'Intermediate'
      : 'Foundation';
}
