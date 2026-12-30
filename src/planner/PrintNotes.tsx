import type { SchemeRow } from './term';
import type { Context } from './model';
import { planSkills } from './weeklyPlan';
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
  outline,
  bundle,
}: {
  school: string;
  lesson?: Lesson;
  scheme?: Plan[];
  outline?: { ctx: Context; teacher: string; rows: SchemeRow[] };
  bundle?: Lesson[];
}) {
  const [print, set] = useState(false);
  const surface = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState<'docx' | 'pdf'>();
  const [error, setError] = useState('');
  const first = lesson ?? bundle?.[0] ?? outline?.ctx ?? scheme?.[0];
  if (!first) return null;
  const rows: SchemeRow[] =
    outline?.rows ??
    scheme?.map((plan) => ({
      week: plan.week,
      date: plan.date,
      kind: 'Teaching' as const,
      remarks: '',
      lesson: plan,
      plan,
    })) ??
    [];
  const detailed = !!bundle || !!(lesson && 'topic' in lesson.notes);
  const title = lesson
    ? 'Weekly lesson notes'
    : bundle
      ? 'Weekly lesson plans'
      : 'Scheme of learning';
  const prefix = lesson ? 'Download ' : bundle ? 'All lessons · ' : 'Scheme · ';
  async function download(format: 'docx' | 'pdf') {
    if (!first || busy) return;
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
        lesson
          ? [
              lesson.classId,
              lesson.subject,
              'Week ' + lesson.week,
              skillById.get(lesson.skillId)?.code,
            ].join(' - ')
          : [first.classId, first.subject, first.year, 'Term ' + first.term, title].join(' - '),
      );
    } catch (err) {
      setError('Could not create the file. Check your connection and try again.');
      console.error('Lesson export failed', err);
    } finally {
      set(false);
      setBusy(undefined);
    }
  }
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
        {lesson ? 'Print notes' : bundle ? 'Print all lessons' : 'Print scheme'}
      </Button>
      {(['docx', 'pdf'] as const).map((format) => (
        <Button
          key={format}
          type="button"
          variant="secondary"
          disabled={!!busy}
          onClick={() => download(format)}
        >
          <Download size={16} />
          {busy === format ? 'Preparing…' : prefix + (format === 'docx' ? 'Word' : 'PDF')}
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
              <LessonSheet lesson={lesson} school={school} />
            ) : bundle ? (
              bundle.map((l, i) => (
                <div key={i} className={i ? 'term-next' : ''}>
                  <LessonSheet lesson={l} school={school} />
                </div>
              ))
            ) : (
              <>
                {outline && <p>Teacher · {outline.teacher}</p>}
                {rows.map((row, i) => (
                  <WeekTable key={i} row={row} />
                ))}
              </>
            )}
          </article>,
          document.body,
        )}
    </>
  );
}

function LessonSheet({ lesson, school }: { lesson: Lesson; school: string }) {
  const skill = skillById.get(lesson.skillId);
  const original = !('topic' in lesson.notes) ? lesson.notes : undefined;
  return (
    <>
      {' '}
      {'topic' in lesson.notes ? (
        <Template school={school} lesson={lesson} notes={lesson.notes} />
      ) : (
        <>
          <h2>
            Week {lesson.week} · {lesson.date} · {lesson.minutes} min
          </h2>
          <p>
            {skill?.strand} · {skillTitle(lesson.skillId)}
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
  );
}

function WeekTable({ row }: { row: SchemeRow }) {
  const { lesson, plan, week, date, kind, remarks } = row;
  const skills = lesson ? planSkills(lesson) : [];
  const notes = lesson?.notes;
  const days = notes && 'topic' in notes ? weekly(notes).days : [];
  const fields: [string, string][] = [];
  if (lesson && notes) {
    const unique = (values: string[]) => [...new Set(values.filter(Boolean))].join(' · ');
    fields.push(
      ['Strand', unique(skills.map((s) => s.strand))],
      ['Sub-strand', unique(skills.map((s) => s.sub_strand))],
      ['Standard', unique(skills.map((s) => s.content_standard ?? ''))],
      ['Indicators', (skills.length === 1 ? skills[0].code + ' · ' : '') + notes.objective],
      [
        'Periods',
        days.length
          ? days
              .map(
                (d, i) =>
                  i +
                  1 +
                  '. ' +
                  (skillById.get(d.skillId ?? lesson.skillId)?.code ?? '') +
                  ' · ' +
                  d.focus,
              )
              .join('\n')
          : 'core' in notes
            ? notes.core
            : notes.focus,
      ],
      ['Materials', notes.materials],
      ['Assessment', lesson.questions[0]?.prompt || days.at(-1)?.plenary || ''],
    );
  }
  if (remarks) fields.push(['Remarks', remarks]);
  if (!lesson && !remarks)
    fields.push([
      'Schedule',
      kind === 'Break' ? 'No classes scheduled.' : 'Review progress and record assessment results.',
    ]);
  return (
    <table className="lesson-info term-table">
      <thead>
        <tr>
          <th>Week {week}</th>
          <th>
            {date} · {kind}
            {lesson ? ' · ' + (days.length || 1) + ' × ' + lesson.minutes + ' min' : ''}
            {plan
              ? ' · ' +
                stages[plan.status] +
                ' · ' +
                plan.author +
                (plan.taughtOn ? ' · Taught ' + plan.taughtOn : '')
              : ''}
          </th>
        </tr>
      </thead>
      <tbody>
        {fields
          .filter(([, value]) => !!value)
          .map(([label, value]) => (
            <tr key={label}>
              <th>{label}</th>
              <td>{value}</td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}
