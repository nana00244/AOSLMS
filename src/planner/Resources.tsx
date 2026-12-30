import type { Lesson } from './types';
import { planSkills, suggestedLinks } from './weeklyPlan';

export function Resources({ lesson }: { lesson: Lesson }) {
  const saved = lesson.resources.filter((r) => /^https:\/\//i.test(r.url) && r.title.trim());
  const suggested =
    !saved.length &&
    (!('days' in lesson.notes) ||
      !lesson.notes.days.some((d) => d.example || d.supplements?.length));
  const links = suggested ? suggestedLinks(planSkills(lesson)) : saved;
  if (!links.length) return null;
  return (
    <div className="tp-resources">
      <h4>{suggested ? 'Suggested teaching resources' : 'Teaching resources'}</h4>
      {links.map(({ title, url }, i) => (
        <p key={i}>
          <a href={url} target="_blank" rel="noreferrer">
            {title}
          </a>
        </p>
      ))}
    </div>
  );
}
