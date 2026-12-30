import { titleFor } from './weeklyPlan';
import { weekly } from './schedule';
import { Template } from './Template';
import { useState, useRef } from 'react';
import { flushSync } from 'react-dom';
import { createPortal } from 'react-dom';
import { Download, Printer } from 'lucide-react';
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
  const surface = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState<'docx' | 'pdf'>();
  const [error, setError] = useState('');
  async function download(format: 'docx' | 'pdf') {
    if (!lesson || busy) return;
    setError('');
    setBusy(format);
    try {
      flushSync(() => set(true));
      const snapshot = surface.current!.cloneNode(true) as HTMLElement;
      set(false);
      const { downloadPlan } = await import('./download');
      await downloadPlan(
        snapshot,
        format,
        [
          lesson.classId,
          lesson.subject,
          'Week ' + lesson.week,
          skillById.get(lesson.skillId)?.code,
        ].join(' - '),
      );
    } catch (err) {
      setError('Could not create the file. Check your connection and try again.');
      console.error('Lesson export failed', err);
    } finally {
      set(false);
      setBusy(undefined);
    }
  }
  const first = lesson ?? scheme?.[0];
  if (!first) return null;
  const skill = skillById.get(first.skillId);
  const original = lesson && !('topic' in lesson.notes) ? lesson.notes : undefined;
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
      {lesson &&
        (['docx', 'pdf'] as const).map((format) => (
          <Button
            key={format}
            type="button"
            variant="secondary"
            disabled={!!busy}
            onClick={() => download(format)}
          >
            <Download size={16} />
            {busy === format ? 'Preparing…' : format === 'docx' ? 'Download Word' : 'Download PDF'}
          </Button>
        ))}
      {error && <span role="alert">{error}</span>}
      {print &&
        createPortal(
          <article ref={surface} className={detailed ? 'tp-document tp-detailed' : 'tp-document'}>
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
                        <p>{original?.[k]}</p>
                      </div>
                    ))}
                  </>
                )}
                {!!lesson.resources.length && <h3>Resources</h3>}
                {lesson.resources.map((r, i) => (
                  <p key={i}>
                    {/^https:\/\//i.test(r.url) ? (
                      <a href={r.url}>
                        {r.title} · {r.url}
                      </a>
                    ) : (
                      r.title
                    )}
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
                    Week {p.week} · {p.date} ·{' '}
                    {'topic' in p.notes ? weekly(p.notes).days.length + ' × ' : ''}
                    {p.minutes} min · {stages[p.status]}
                  </h3>
                  <b>{titleFor(p)}</b>
                  <p>{p.notes.objective}</p>
                  <p>Materials · {p.notes.materials}</p>
                  <p>
                    Assessment · {p.questions.length} items ·{' '}
                    {'days' in p.notes ? p.notes.days.at(-1)?.plenary : p.notes.plenary}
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
