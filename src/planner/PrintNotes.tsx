import { Template } from './Template';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { Button } from '../components/ui';
import { keys, labels, skillTitle, stages } from './model';
import type { Lesson, Plan } from './types';
import { skillById } from '../recovery/content';
export function PrintNotes({
  school,
  lesson,
  scheme,
}: {
  school: string;
  lesson?: Lesson;
  scheme?: Plan[];
}) {
  const [print, set] = useState(false);
  const first = lesson ?? scheme?.[0];
  if (!first) return null;
  const skill = skillById.get(first.skillId);
  const detailed = lesson && 'topic' in lesson.notes;
  const title = lesson ? 'Weekly lesson notes' : 'Scheme of learning';
  return (
    <>
      <Button
        variant="secondary"
        type="button"
        onClick={() => {
          flushSync(() => set(true));
          try {
            window.print();
          } finally {
            set(false);
          }
        }}
      >
        <Printer size={16} />
        {lesson ? 'Print notes' : 'Print scheme'}
      </Button>
      {print &&
        createPortal(
          <article className={detailed ? 'tp-document tp-detailed' : 'tp-document'}>
            {!detailed && (
              <>
                <b>{school}</b>
                <h1>{title}</h1>
                <p>
                  {first.classId} · {first.subject} · {first.year} · Term {first.term}
                </p>
              </>
            )}
            {lesson ? (
              <>
                {'topic' in lesson.notes ? (
                  <Template school={school} lesson={lesson} notes={lesson.notes} />
                ) : (
                  <>
                    <h2>
                      Week {lesson.week} · {lesson.date} · {lesson.minutes} min
                    </h2>
                    <p>
                      {skill?.strand} · {skillTitle(first.skillId)}
                    </p>
                    {skill?.content_standard && <p>{skill.content_standard}</p>}
                    {keys.map((k) => (
                      <div key={k}>
                        <b>{labels[k]}</b>
                        <p>{lesson.notes[k]}</p>
                      </div>
                    ))}
                  </>
                )}
                {!!lesson.resources.length && <h3>Resources</h3>}
                {lesson.resources.map((r, i) => (
                  <p key={i}>
                    {r.title} · {r.url}
                  </p>
                ))}
                <h3>Assessment</h3>
                <ol>
                  {lesson.questions.map((q) => (
                    <li key={q.id}>
                      {q.prompt} {q.options.join(' / ')}
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              scheme?.map((p) => (
                <section key={p.id}>
                  <h3>
                    Week {p.week} · {p.date} · {'topic' in p.notes ? '2 × ' : ''}
                    {p.minutes} min · {stages[p.status]}
                  </h3>
                  <b>{skillTitle(p.skillId)}</b>
                  <p>{p.notes.objective}</p>
                  <p>Materials · {p.notes.materials}</p>
                  <p>
                    Assessment · {p.questions.length} items · {p.notes.plenary}
                  </p>
                  <small>
                    {p.author}
                    {p.taughtOn ? ' · Taught ' + p.taughtOn : ''}
                  </small>
                </section>
              ))
            )}
          </article>,
          document.body,
        )}
    </>
  );
}
