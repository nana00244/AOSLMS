import { indicatorLessonId } from './indicatorLessonId';
import { naccaIndicators } from './naccaBank';

// Curated English lessons use B2 and imported practice uses Basic 2 for the same level.
const levelKey = (level: string) => level.replace(/^Basic (\d+)$/, 'B$1');
const byLesson = new Map(
  naccaIndicators.map((indicator) => [
    indicatorLessonId(indicator.subject, indicator.code),
    indicator,
  ]),
);

/** Content standards can contain several indicators. Route by the exact saved lesson ID. */
export function getLessonPracticeIndicator(lesson: { id: string; subject: string; level: string }) {
  const indicator = byLesson.get(lesson.id);
  if (indicator?.subject === lesson.subject && levelKey(indicator.level) === levelKey(lesson.level))
    return indicator;
}
