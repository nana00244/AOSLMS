import { ReadingPanel } from './ReadingPanel';
import { Resources } from './Resources';
import { DayExtras } from './DayExtras';
import { planSkills } from './weeklyPlan';
import { useState, type ReactNode } from 'react';
import { Button } from '../components/ui';
import { displayHubLevel } from '../learningHub/displayOrder';
import { readTopic } from './topicId';
import type { Lesson } from './types';
import { weekly } from './schedule';
import type { Day, TwoDayNotes, WeeklyNotes } from './validation';
import './template.css';

const phases = [
  ['Starter', 'Preparing the Brain for Learning'],
  ['Main activity', 'New Learning Including Assessment'],
  ['Reflection', 'Learner and Teacher Reflection'],
];
const levels = [
  ['Learners needing support', 'support', 'Extra support'],
  ['Average learners', 'core', 'Independent practice'],
  ['Fast learners', 'extension', 'Extension challenge'],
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
  notes: original,
  school,
  onEdit,
}: {
  lesson: Lesson;
  notes: WeeklyNotes | TwoDayNotes;
  school: string;
  onEdit?: (notes: WeeklyNotes) => void;
}) {
  const [editing, toggle] = useState(false);
  const edit = editing && onEdit;
  const notes = weekly(original);
  const { days } = notes;
  const count = days.length;
  const skills = planSkills(lesson);
  const skill = skills[0];
  const custom = skills.some((s) => readTopic(s.id));
  const multi = skills.length > 1;
  const level = [...new Set(skills.map((s) => displayHubLevel(s.level)))].join(', ');
  const daySkill = (d: number) =>
    skills.find((s) => s.id === (days[d].skillId ?? lesson.skillId)) ?? skill;
  const distinct = (field: 'strand' | 'sub_strand' | 'content_standard') =>
    [...new Set(skills.map((s) => s[field]))].join('\n');
  const minutes = lesson.minutes || 0;
  const side = Math.round(minutes / 6);
  const times = [side, minutes - 2 * side, side];
  const strandNumber = skill.code.split('.')[1];
  function input(
    value: string,
    label: string,
    change: (next: string) => void,
    render?: (s: string) => ReactNode,
  ) {
    if (!edit) return render ? render(value) : value;
    return (
      <textarea
        aria-label={label}
        rows={Math.min(14, Math.ceil(value.length / 55) || 1)}
        maxLength={label === 'Learning objectives' ? 12000 : 4000}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    );
  }
  function field(
    k: Exclude<keyof WeeklyNotes, 'days'>,
    label: string,
    render?: (s: string) => ReactNode,
  ) {
    return input(notes[k], label, (value) => onEdit?.({ ...notes, [k]: value }), render);
  }
  function dayField(
    d: number,
    k: Exclude<
      keyof Day,
      'reading' | 'supplements' | 'example' | 'visual' | 'additions' | 'skillId'
    >,
    label: string,
    render?: (s: string) => ReactNode,
  ) {
    return input(
      days[d][k],
      label,
      (value) =>
        onEdit?.({
          ...notes,
          days: days.map((day, i) => (i === d ? { ...day, [k]: value } : day)),
        }),
      render,
    );
  }
  const rows: [string, ReactNode][] = [
    ['Subject', lesson.subject],
    ['Class', lesson.classId === level ? level : lesson.classId + ' · Curriculum level ' + level],
    [
      'Strand',
      multi
        ? distinct('strand')
        : /^strand/i.test(skill.strand) || !strandNumber
          ? skill.strand
          : 'Strand ' + strandNumber + ' · ' + skill.strand,
    ],
    ['Sub-strand', distinct('sub_strand')],
    ['Content Standard', distinct('content_standard')],
    [
      custom ? 'Learning goal' : 'Indicator',
      <>
        {!multi && skill.code + ' · '}
        {field('objective', 'Learning objective')}
      </>,
    ],
    [
      'Duration',
      count === 1
        ? '1 day (' + minutes + ' minutes)'
        : count + ' days (' + minutes + ' minutes each day)',
    ],
    ['Topic', notes.topic],
    ...days.map((_, i): [string, ReactNode] => {
      const label = 'Day ' + (i + 1) + ' focus';
      return [
        label,
        <>
          {multi && <strong>{daySkill(i).code} · </strong>}
          {dayField(i, 'focus', label)}
        </>,
      ];
    }),
    ['Performance Indicators', field('performance', 'Performance indicators')],
    ['Core Competencies', field('competencies', 'Core competencies')],
    ['Key Words', field('keywords', 'Key words')],
    ['TLMs', field('materials', 'Teaching and learning materials')],
    [
      'Reference',
      (skills.every((s) => readTopic(s.id)) ? 'Teacher-selected topics · ' : 'NaCCA ') +
        lesson.subject +
        ' Curriculum · ' +
        level +
        ' · ' +
        skills.map((s) => s.code + (s.source_page ? ' · p. ' + s.source_page : '')).join(', '),
    ],
  ];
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
              : 'Edit the notes to add activities, replace images or change any phase.'}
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
        <Resources lesson={lesson} />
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
        <p>
          By the end of {count === 1 ? 'the lesson' : 'these ' + count + ' lessons'}, learners
          should be able to
        </p>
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
        {days.map(({ focus: title }, d) => (
          <div className="lesson-day" key={d}>
            <h4>
              DAY {d + 1} · {multi && daySkill(d).code + ' · '}
              {title.toUpperCase()}
            </h4>
            {(days[d].reading ||
              days.findIndex((_, i) => daySkill(i).id === daySkill(d).id) === d) && (
              <ReadingPanel
                reading={days[d].reading}
                skill={daySkill(d)}
                interactive={!!onEdit}
                remove={
                  edit
                    ? () =>
                        edit({
                          ...notes,
                          days: days.map((day, i) =>
                            i === d ? { ...day, reading: undefined } : day,
                          ),
                        })
                    : undefined
                }
              />
            )}
            <DayExtras
              key={d}
              number={d + 1}
              day={days[d]}
              skill={daySkill(d)}
              change={
                edit
                  ? (patch) =>
                      edit({
                        ...notes,
                        days: days.map((day, i) => (i === d ? { ...day, ...patch } : day)),
                      })
                  : undefined
              }
            />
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
                  {(['starter', 'teaching', 'plenary'] as const).map((k, i) => (
                    <td key={k}>
                      <strong className="lesson-mobile-phase">
                        Phase {i + 1} · {phases[i][0]} ({times[i]} minutes)
                      </strong>
                      <b>{phases[i][1]}</b>
                      {dayField(d, k, 'Day ' + (d + 1) + ' ' + phases[i][0], (text) =>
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
        {days.map(({ focus: title }, i) => (
          <div className="lesson-board" key={i}>
            <h4>
              DAY {i + 1} · {multi && daySkill(i).code + ' · '}
              {title.toUpperCase()}
            </h4>
            {dayField(i, 'board', 'Day ' + (i + 1) + ' board summary', board)}
          </div>
        ))}
        <h3 className="lesson-chapter">4. DIFFERENTIATED LEARNING ACTIVITIES</h3>
        {Array.from({ length: Math.ceil(count / 3) }, (_, g) => {
          const start = g === 0 ? 0 : Math.ceil(count / 2);
          const group = days.slice(start, count > 3 && !g ? Math.ceil(count / 2) : count);
          return (
            <table className="lesson-levels" key={g}>
              <thead>
                <tr>
                  <th>Learner category</th>
                  {group.map((_, i) => (
                    <th key={i}>Day {start + i + 1}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {levels.map(([name, k, label]) => (
                  <tr key={k}>
                    <th scope="row">{name}</th>
                    {group.map((_, i) => {
                      const d = start + i;
                      return (
                        <td key={d} data-day={'Day ' + (d + 1)}>
                          {dayField(d, k, d ? 'Day ' + (d + 1) + ' ' + label : label)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          );
        })}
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
