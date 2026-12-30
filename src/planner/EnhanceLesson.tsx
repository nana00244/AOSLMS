import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../components/ui';
import { LessonAid } from './DayExtras';
import { applyEnhancements, enhancements } from './enhance';
import type { Lesson } from './types';
import { maxSupplements } from './validation';

function toggle<T>(current: Set<T>, key: T) {
  const next = new Set(current);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export function EnhanceLesson({
  lesson,
  asCopy,
  cancel,
  apply,
}: {
  lesson: Lesson;
  asCopy: boolean;
  cancel: () => void;
  apply: (result: Lesson) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);
  const changes = useMemo(() => enhancements(lesson), [lesson]);
  const [days, pickDays] = useState(
    () => new Set(changes?.days.flatMap((d, i) => (d.aid ? [i] : []))),
  );
  const [links, pickLinks] = useState(
    () => new Set(changes?.links.slice(0, changes.capacity).map((r) => r.url)),
  );
  const result = changes && applyEnhancements(lesson, changes, days, links);
  const tooLarge = result && JSON.stringify(result).length > 480000;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="tp-enhance-title"
      className="tp-enhance"
      onCancel={cancel}
    >
      <div className="tp-panel tp-stack">
        <header className="tp-stack">
          <h2 id="tp-enhance-title">Preview lesson enhancements</h2>
          <p>
            Choose what to add. Your notes, examples, images, links and assessments will stay in
            place.
          </p>
          {asCopy && (
            <p className="tp-callout">
              You’ll get a new draft in the next planning slot. The original lesson and review
              history will stay unchanged.
            </p>
          )}
        </header>
        {!changes ? (
          <p role="alert">
            An indicator is no longer available for this subject. Your lesson is unchanged.
          </p>
        ) : (
          <>
            {!('days' in lesson.notes) && (
              <p>
                Adding teaching aids will bring the existing notes into the weekly template for{' '}
                {changes.days.length === 1 ? 'one period' : 'two periods'}.
              </p>
            )}
            <div>
              <h3>Teaching aids</h3>
              <p>New aids are selected. Extra practice is optional.</p>
              {changes.days.map(({ skill, aid, practice }, i) => {
                const choice = aid ?? practice;
                const title = 'Day ' + (i + 1) + ' · ' + skill.code;
                if (!choice)
                  return (
                    <p key={i} className="tp-line">
                      {title} ·{' '}
                      {(changes.notes.days[i].supplements?.length ?? 0) >= maxSupplements
                        ? 'Supplement limit reached'
                        : 'Up to date'}
                    </p>
                  );
                const description = [
                  choice.example && (practice ? 'Extra practice' : 'Worked example'),
                  choice.visual?.kind,
                ]
                  .filter(Boolean)
                  .join(' and ');
                const preview =
                  choice.visual?.kind === 'Worked steps' && !choice.example
                    ? { ...choice, example: changes.notes.days[i].example }
                    : choice;
                return (
                  <div className="tp-line" key={i}>
                    <label className="tp-tick">
                      <input
                        type="checkbox"
                        checked={days.has(i)}
                        onChange={() => pickDays(toggle(days, i))}
                      />
                      <span>
                        <strong>{title}</strong> · {description}
                      </span>
                    </label>
                    <details>
                      <summary>Preview day {i + 1}</summary>
                      <div className="lesson-template">
                        <LessonAid day={preview} skill={skill} label={title} />
                      </div>
                    </details>
                  </div>
                );
              })}
            </div>
            <div>
              <h3>Resource links</h3>
              {changes.links.length === 0 && <p>All suggested links are already included.</p>}
              {changes.links.length > changes.capacity && (
                <p>
                  You can add {changes.capacity} more links. Existing links count towards the limit
                  of 12.
                </p>
              )}
              {changes.links.map((r) => (
                <div className="tp-link-choice" key={r.url}>
                  <label className="tp-tick">
                    <input
                      type="checkbox"
                      checked={links.has(r.url)}
                      disabled={!links.has(r.url) && links.size >= changes.capacity}
                      onChange={() => pickLinks(toggle(links, r.url))}
                    />
                    {r.title}
                  </label>
                  <a href={r.url} target="_blank" rel="noreferrer" aria-label={'Open ' + r.title}>
                    Open ↗
                  </a>
                </div>
              ))}
            </div>
          </>
        )}
        <footer className="tp-stack">
          {tooLarge && (
            <p role="alert">The lesson would exceed the save limit. Choose fewer additions.</p>
          )}
          <p aria-live="polite">
            {days.size} {days.size === 1 ? 'period' : 'periods'} and {links.size}{' '}
            {links.size === 1 ? 'link' : 'links'} selected. Review the result before saving.
          </p>
          <div className="tp-row">
            <Button type="button" variant="secondary" onClick={cancel}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!result || result === lesson || !!tooLarge}
              onClick={() => result && apply(result)}
            >
              {asCopy ? 'Create enhanced draft' : 'Apply enhancements'}
            </Button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
