import { expect, it } from 'vitest';
import { attemptTotals, learningStatus, progressLessons } from './progress';
import type { HubSnapshot, HubAttempt, LearningLesson } from './types';

it('keeps totals, latest scores, assignment-specific completion and reading-only lessons on compact snapshots', () => {
  const base = { studentId: 's', lessonId: 'l', correct: 1, total: 1, assignmentId: null };
  const attempts: HubAttempt[] = [
    {
      ...base,
      id: 'b',
      score: 100,
      createdAt: '2026-12-13T10:01:00Z',
      attemptCount: 100001,
      scoreSum: 5000100,
    },
    { ...base, id: 'a', score: 0, createdAt: '2026-12-13T10:00:00Z', attemptCount: 0, scoreSum: 0 },
    {
      ...base,
      id: 'c',
      score: 80,
      createdAt: '2026-12-13T10:02:00Z',
      assignmentId: 'hw',
      attemptCount: 1,
      scoreSum: 80,
    },
  ];
  const snapshot: HubSnapshot = {
    lessons: ['l', 'next', 'read', 'other'].map(
      (id) => ({ id, questions: [], practiceQuestionCount: 1 }) as unknown as LearningLesson,
    ),
    assignments: [
      {
        id: 'due',
        lessonId: 'next',
        studentIds: ['s'],
        classId: 'B4',
        createdAt: '',
        createdBy: '',
        dueDate: '',
      },
    ],
    attempts,
    readings: [
      { ...base, id: 'r', assignmentId: 'hw', createdAt: '' },
      { ...base, id: 'r2', lessonId: 'read', createdAt: '' },
    ],
  };
  expect(attemptTotals(attempts)).toEqual({ count: 100002, average: 50 });
  expect(learningStatus(snapshot, 's', 'l')).toMatchObject({
    count: 100002,
    latest: { score: 80 },
  });
  expect(learningStatus(snapshot, 's', 'l', 'hw')).toMatchObject({ count: 1, complete: true });
  expect(learningStatus(snapshot, 's', 'l', 'other')).toMatchObject({ count: 0, complete: false });
  expect(
    progressLessons(snapshot, 's')
      .map((l) => l.id)
      .sort(),
  ).toEqual(['l', 'next', 'read']);
  expect(progressLessons(snapshot, 'unrelated')).toEqual([]);
  expect(attemptTotals([{ ...attempts[2], attemptCount: undefined, scoreSum: undefined }])).toEqual(
    { count: 1, average: 80 },
  );
});
