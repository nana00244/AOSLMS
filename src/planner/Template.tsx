import { useState, type ReactNode } from 'react';
import { Button } from '../components/ui';
import { displayHubLevel } from '../learningHub/displayOrder';
import { skillById } from '../recovery/content';
import type { Lesson } from './types';
import type { TwoDayNotes } from './validation';
import './template.css';

const phases = [
  ['Starter', 'Preparing the Brain for Learning'],
  ['Main activity', 'New Learning Including Assessment'],
  ['Reflection', 'Learner and Teacher Reflection'],
];
const levels = [
  ['Learners needing support', 'support', 'secondSupport', 'Extra support'],
  ['Average learners', 'core', 'secondCore', 'Independent practice'],
  ['Fast learners', 'extension', 'secondExtension', 'Extension challenge'],
] as const;

function board(text: string) {
  return text.split(/\n\n+/).map((block, i) => {
    const rows = block.split('\n').map((r) => r.split('|').map((cell) => cell.trim()));
    if (rows.length < 2 || rows[0].length < 2 || rows.some((r) => r.length !== rows[0].length))
      return <p key={i}>{block}</p>;
    return (
      <table key={i}>
        <thead>
          <tr>
            {rows[0].map((cell, j) => (
              <th key={j}>{cell}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(1).map((row, j) => (
            <tr key={j}>
              {row.map((cell, k) => (
                <td key={k}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  });
}

function steps(text: string, main: boolean, day: number, minutes: number) {
  const parts = text.split(/\n\n+/);
  const weights = day === 1 ? [5, 5, 10, 10, 5, 5] : [5, 8, 7, 7, 8, 5];
  let elapsed = 0;
  return parts.map((block, i) => {
    const [heading, ...lines] = block.split('\n');
    if (!lines.length) return <p key={i}>{block}</p>;
    const timed = main && parts.length === 6 && minutes >= 8;
    const start = Math.round((elapsed * minutes) / 40);
    elapsed += weights[i] || 0;
    const duration = Math.round((elapsed * minutes) / 40) - start;
    return (
      <p key={i}>
        <strong>
          {main ? String.fromCharCode(65 + i) + '. ' : ''}
          {heading}
          {timed ? ' (' + duration + ' min)' : ''}
        </strong>
        {'\n'}
        {lines.join('\n')}
      </p>
    );
  });
}

export function Template({
  lesson,
  notes,
  school,
  onEdit,
}: {
  lesson: Lesson;
  notes: TwoDayNotes;
  school: string;
  onEdit?: (notes: TwoDayNotes) => void;
}) {
  const [editing, toggle] = useState(false);
  const edit = editing && onEdit;
  const skill = skillById.get(lesson.skillId)!;
  const level = displayHubLevel(skill.level);
  const minutes = lesson.minutes || 0;
  const side = Math.round(minutes / 6);
  const times = [side, minutes - 2 * side, side];
  const strandNumber = skill.code.split('.')[1];
  function field(k: keyof TwoDayNotes, label: string, render?: (s: string) => ReactNode) {
    if (!edit) return render ? render(notes[k]) : notes[k];
    return (
      <textarea
        aria-label={label}
        rows={Math.min(14, Math.ceil(notes[k].length / 55) || 1)}
        maxLength={4000}
        value={notes[k]}
        onChange={(e) => edit({ ...notes, [k]: e.target.value })}
      />
    );
  }
  const rows: [string, ReactNode][] = [
    ['Subject', lesson.subject],
    ['Class', lesson.classId === level ? level : lesson.classId + ' · Curriculum level ' + level],
    [
      'Strand',
      /^strand/i.test(skill.strand) || !strandNumber
        ? skill.strand
        : 'Strand ' + strandNumber + ' · ' + skill.strand,
    ],
    ['Sub-strand', skill.sub_strand],
    ['Content Standard', skill.content_standard],
    [
      'Indicator',
      <>
        {skill.code} · {field('objective', 'Learning objective')}
      </>,
    ],
    ['Duration', '2 days (' + minutes + ' minutes each day)'],
    ['Topic', notes.topic],
    ['Day 1 focus', field('firstFocus', 'Day 1 focus')],
    ['Day 2 focus', field('secondFocus', 'Day 2 focus')],
    ['Performance Indicators', field('performance', 'Performance indicators')],
    ['Core Competencies', field('competencies', 'Core competencies')],
    ['Key Words', field('keywords', 'Key words')],
    ['TLMs', field('materials', 'Teaching and learning materials')],
    [
      'Reference',
      'NaCCA ' +
        lesson.subject +
        ' Curriculum · ' +
        level +
        ' · ' +
        skill.code +
        (skill.source_page ? ' · p. ' + skill.source_page : ''),
    ],
  ];
  const days = [
    { title: notes.firstFocus, keys: ['starter', 'teaching', 'plenary'], summary: 'board' },
    {
      title: notes.secondFocus,
      keys: ['secondStarter', 'secondTeaching', 'secondPlenary'],
      summary: 'secondBoard',
    },
  ] as const;
  return (
    <>
      {onEdit && (
        <div className="tp-row">
          <Button type="button" variant="secondary" onClick={() => toggle(!editing)}>
            {editing ? 'Preview lesson notes' : 'Edit lesson notes'}
          </Button>
          <span>
            {editing
              ? 'Separate activities with a blank line. Put each objective on a new line.'
              : 'Review both days before submitting for approval.'}
          </span>
        </div>
      )}
      <div className="lesson-template">
        <div className="lesson-meta">
          {school} · {lesson.year} · Term {lesson.term} · Week {lesson.week} · {lesson.date}
        </div>
        <h2>{lesson.subject.toUpperCase()} LESSON PLAN</h2>
        <h3>Topic · {field('topic', 'Topic')}</h3>
        <p>
          <strong>Focus</strong> · {field('focus', 'Focus')}
        </p>
        <h3>1. Lesson information</h3>
        <table className="lesson-info">
          <thead>
            <tr>
              <th>COMPONENT</th>
              <th>DETAILS</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([key, value]) => (
              <tr key={key}>
                <th scope="row">{key}</th>
                <td>{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>Learning objectives</h3>
        <p>By the end of the two lessons, learners should be able to</p>
        {field('objectives', 'Learning objectives', (s) => (
          <ol>
            {s
              .split('\n')
              .filter(Boolean)
              .map((o, i) => (
                <li key={i}>{o}</li>
              ))}
          </ol>
        ))}
        <h3 className="lesson-chapter">2. LESSON DEVELOPMENT</h3>
        {days.map(({ title, keys }, d) => (
          <div className="lesson-day" key={d}>
            <h4>
              DAY {d + 1} · {title.toUpperCase()}
            </h4>
            <table className="lesson-phases">
              <thead>
                <tr>
                  {phases.map(([name], i) => (
                    <th key={name} scope="col">
                      Phase {i + 1} · {name} ({times[i]} minutes)
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {keys.map((k, i) => (
                    <td key={k}>
                      <strong className="lesson-mobile-phase">
                        Phase {i + 1} · {phases[i][0]} ({times[i]} minutes)
                      </strong>
                      <b>{phases[i][1]}</b>
                      {field(k, 'Day ' + (d + 1) + ' ' + phases[i][0], (text) =>
                        steps(text, i === 1, d + 1, times[i]),
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        ))}
        <h3 className="lesson-chapter">3. BOARD SUMMARY</h3>
        {days.map(({ title, summary }, i) => (
          <div className="lesson-board" key={summary}>
            <h4>
              DAY {i + 1} · {title.toUpperCase()}
            </h4>
            {field(summary, 'Day ' + (i + 1) + ' board summary', board)}
          </div>
        ))}
        <h3 className="lesson-chapter">4. DIFFERENTIATED LEARNING ACTIVITIES</h3>
        <table className="lesson-levels">
          <thead>
            <tr>
              <th>Learner category</th>
              <th>Day 1</th>
              <th>Day 2</th>
            </tr>
          </thead>
          <tbody>
            {levels.map(([name, k, k2, label]) => (
              <tr key={k}>
                <th scope="row">{name}</th>
                <td>{field(k, label)}</td>
                <td>{field(k2, 'Day 2 ' + label)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && (
        <div>
          <Button type="button" variant="secondary" onClick={() => toggle(false)}>
            Finish editing notes
          </Button>
        </div>
      )}
    </>
  );
}
