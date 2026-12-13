import { describe, expect, it } from 'vitest';
import grading from '../../supabase/functions/learning-hub/adaptive';
import { evaluateAnswer } from '../nacca/answerChecker';
import { hubLessons } from './catalog';
import { indicatorLessonId } from './indicatorLessonId';
import { naccaIndicators, naccaQuestions } from './naccaBank';
import { getLessonPracticeIndicator } from './practiceNavigation';

const byId = new Map(naccaQuestions.map((q) => [q.id, q]));
const server = new Map(grading.questions.map((q) => [q.id, q]));

describe('adaptive grading parity', () => {
  it('keeps every auto-marked item in sync, including English and JHS', () => {
    const auto = naccaQuestions.filter((q) => ['mcq', 'numeric', 'short_answer'].includes(q.type));
    expect(server.size).toBe(auto.length);
    expect(server.size).toBe(grading.questions.length);
    expect(grading.indicators).toEqual(
      naccaIndicators.map(({ code, subject }) => ({ code, subject })),
    );
    const mismatches = auto.filter((q) => {
      const key = server.get(q.id);
      return (
        !key ||
        key.type !== q.type ||
        key.indicator_code !== q.indicator_code ||
        key.subject !== q.subject ||
        JSON.stringify(key.answer) !== JSON.stringify(q.answer) ||
        (q.type === 'mcq' && key.optionCount !== q.options?.length) ||
        (q.type === 'short_answer' && key.stem !== q.stem)
      );
    });
    expect(mismatches.map((q) => q.id)).toEqual([]);
  });

  it('matches assigned lesson IDs on both sides for curated English and JHS lessons', () => {
    for (const lesson of hubLessons) {
      const indicator = getLessonPracticeIndicator(lesson);
      expect(indicator?.code, lesson.id).toBe(lesson.standard);
      expect(indicatorLessonId(indicator!.subject, indicator!.code)).toBe(lesson.id);
    }
  });

  it('corrects the disputed items without introducing new ambiguous choices', () => {
    expect(naccaQuestions.filter((q) => q.uncertain?.length).map((q) => q.id)).toEqual([]);
    const pairs = byId.get('B4.1.1.3.2_q38')!.options!;
    function hcf(a: number, b: number): number {
      return b === 0 ? a : hcf(b, a % b);
    }
    const valid = pairs.filter((option) => {
      const [a, b] = option.split(' and ').map(Number);
      return hcf(a, b) === 6;
    });
    expect(valid).toEqual([pairs[Number(server.get('B4.1.1.3.2_q38')!.answer)]]);
    const numbers = byId.get('B4.1.1.3.4_q15')!.stem.match(/\d+/g)!.slice(1).map(Number);
    expect(numbers.filter((n) => n % 9 === 0)).toEqual([45]);
    expect(byId.get('B4.1.1.3.4_q18')!.stem).toContain('81');
    expect(server.get('B4.1.1.3.4_q18')!.answer).toBe(81 / 3);
    for (const id of ['4.1.4.1.1_q19', 'B5.1.1.4.1_q17']) {
      expect(byId.get(id)!.rubric?.criteria).toHaveLength(2);
      expect(server.has(id)).toBe(false);
    }
    const quarter = '[Uncodedp.92]_q20';
    expect(byId.get(quarter)!.options![Number(server.get(quarter)!.answer)]).toBe(
      String(31 + 28 + 31),
    );
  });

  it.each([
    ['B5.2.2.1.1_q15', 7 * (5 * 7 - 3 * 3) - 8, 173],
    ['B4.3.2.1.1_q19', 2 + 2 - 4, -2],
    ['B3.4.1.1.1_q19', 8 - 7, 2],
    ['B4.2.1.1.1_q18', ((5 * 2 - 1) * 2 - 1) * 2 - 1, 25],
  ] as const)('accepts only the corrected key for %s', (id, expected, prior) => {
    const q = byId.get(id)!;
    expect(server.get(id)!.answer).toBe(expected);
    expect(evaluateAnswer(q, { numericInput: String(expected) }).isCorrect).toBe(true);
    expect(evaluateAnswer(q, { numericInput: String(prior) }).isCorrect).toBe(false);
  });

  it('rejects non-finite numbers and hexadecimal input', () => {
    for (const numericInput of ['Infinity', '-Infinity', '1e900', '0xae']) {
      expect(evaluateAnswer(byId.get('B5.2.2.1.1_q15')!, { numericInput }).valid).toBe(false);
    }
  });
});
