import { expect, it } from 'vitest';
import { masteryFromHistory } from './mastery';

function session(results: string) {
  return {
    questions: Array.from(results, (mark, i) => ({
      questionId: String(i),
      type: 'mcq',
      difficulty: 1,
      timestamp: '2026-01-01T00:00:00Z',
      isCorrect: mark === '+',
    })),
  };
}

it('uses the most recent questions across newest-first sessions without reversing each session', () => {
  const recent = session('+++');
  const previous = session('--++');
  expect(masteryFromHistory('test', [recent, previous])).toMatchObject({
    isMastered: true,
    consecutiveCorrect: 5,
  });
  expect(masteryFromHistory('test', [previous, recent])).toMatchObject({
    isMastered: false,
    consecutiveCorrect: 2,
  });
});

it('reserves 100% progress for a complete streak or a full accuracy window', () => {
  const nine = [session('++++'), session('-'), session('++++')];
  expect(masteryFromHistory('test', nine)).toMatchObject({
    isMastered: false,
    progressPercent: 99,
  });
  expect(masteryFromHistory('test', [session('-'), ...nine])).toMatchObject({
    isMastered: true,
    progressPercent: 100,
    windowAccuracy: 80,
  });
  expect(masteryFromHistory('test', [session('----')]).status).toBe('in_progress');
  expect(masteryFromHistory('test', []).status).toBe('not_started');
});
