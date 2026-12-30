import { useMemo, useRef, useState } from 'react';
import { Button } from '../components/ui';
import type { Skill } from '../recovery/content';
import { diagrams, type Day, type TeachingAid, type Visual } from './validation';
import { diagram, lessonPhoto } from './diagram';
import { diagramFor } from './weeklyPlan';

export function LessonAid({
  day,
  label,
  skill,
  change,
}: {
  day: TeachingAid;
  label: string;
  skill: Skill;
  change?: (patch: TeachingAid) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState('');
  const { visual, example } = day;
  const latest = useRef(change);
  latest.current = change;
  const src = useMemo(
    () => (visual ? diagram(visual, example) : undefined),
    [visual?.kind, visual?.terms, visual?.photo, visual?.chart, example],
  );
  const fallback = () => diagramFor(skill, skill.sub_strand + ', ' + skill.strand);
  function update(patch: Partial<Visual>) {
    change?.({ visual: { ...(visual ?? fallback()), ...patch } });
  }
  return (
    <>
      {example && (
        <div className="tp-example">
          <h4>Worked example</h4>
          <table className="lesson-info">
            <thead>
              <tr>
                <th>Step</th>
                <th>Class demonstration</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['task', 'Question'],
                  ['method', 'Reasoning'],
                  ['answer', 'Result'],
                  ['practice', 'Try it'],
                ] as const
              ).map(([key, title]) => (
                <tr key={key}>
                  <th scope="row">{title}</th>
                  <td>
                    {change ? (
                      <textarea
                        aria-label={label + 'example ' + key}
                        maxLength={4000}
                        value={example[key]}
                        rows={Math.max(2, Math.ceil(example[key].length / 60))}
                        onChange={(e) => change({ example: { ...example, [key]: e.target.value } })}
                      />
                    ) : (
                      example[key]
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {visual?.kind === 'Data chart' && !visual.photo && visual.chart && (
        <div className="tp-chart">
          <h4>{visual.chart.title} · Sample data</h4>
          <table>
            <thead>
              <tr>
                <th>Category</th>
                {visual.chart.series.map((name) => (
                  <th key={name}>{name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visual.chart.rows.map((row) => (
                <tr key={row.name}>
                  <th scope="row">{row.name}</th>
                  {row.values.map((value, i) => (
                    <td key={i}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {visual && (
        <figure className="tp-aid">
          <img src={src} alt={visual.caption || visual.kind} />
          <figcaption>{visual.caption}</figcaption>
        </figure>
      )}
      {change && (
        <div className="tp-stack tp-aid-editor">
          <div className="tp-fields">
            <label>
              {label}teaching image
              <select
                disabled={busy}
                value={visual?.photo ? 'Photo' : (visual?.kind ?? '')}
                onChange={(e) => {
                  const kind = e.target.value as Visual['kind'];
                  if (!kind) return change({ visual: undefined });
                  update({
                    kind,
                    photo: undefined,
                    caption: kind === fallback().kind ? fallback().caption : kind,
                  });
                }}
              >
                <option value="">No image</option>
                {visual?.photo && <option value="Photo">Uploaded image</option>}
                {diagrams
                  .filter(
                    (kind) =>
                      (kind !== 'Worked steps' || !!example) &&
                      (kind !== 'Data chart' || !!visual?.chart),
                  )
                  .map((kind) => (
                    <option key={kind}>{kind}</option>
                  ))}
              </select>
            </label>
            <label>
              {label}upload image
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setBusy(true);
                  warn('');
                  try {
                    const photo = await lessonPhoto(file);
                    latest.current?.({
                      visual: { ...fallback(), photo, caption: file.name.replace(/\.[^.]+$/, '') },
                    });
                  } catch {
                    warn('Choose a readable JPG, PNG or WebP up to 10 MB.');
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </label>
          </div>
          {busy && <span role="status">Preparing image…</span>}
          {error && <span role="alert">{error}</span>}
          {visual && (
            <>
              {!visual.photo && visual.kind === 'Concept map' && (
                <label>
                  {label}concept map words
                  <input
                    value={visual.terms}
                    maxLength={4000}
                    onChange={(e) => update({ terms: e.target.value })}
                  />
                  <small>Enter a main idea and up to four branches, separated by commas.</small>
                </label>
              )}
              <label>
                {label}image caption
                <input
                  value={visual.caption}
                  maxLength={4000}
                  onChange={(e) => update({ caption: e.target.value })}
                />
              </label>
            </>
          )}
        </div>
      )}
    </>
  );
}

export function DayExtras({
  day,
  number,
  skill,
  change,
}: {
  day: Day;
  number: number;
  skill: Skill;
  change?: (patch: Partial<Day>) => void;
}) {
  const { additions = [], supplements = [] } = day;
  const label = 'Day ' + number + ' ';
  function remove(index: number) {
    const remaining = supplements.filter((_, j) => j !== index);
    change?.({ supplements: remaining.length ? remaining : undefined });
  }
  return (
    <>
      <LessonAid day={day} label={label} skill={skill} change={change} />
      {supplements.map((aid, i) => {
        const name = label + 'supplement ' + (i + 1) + ' ';
        return (
          <div key={i} className="tp-supplement">
            <h4>Additional practice · Day {number}</h4>
            <LessonAid
              day={aid}
              label={name}
              skill={skill}
              change={
                change
                  ? (patch) => {
                      const next = { ...aid, ...patch };
                      if (!next.example && !next.visual) return remove(i);
                      change({ supplements: supplements.map((old, j) => (j === i ? next : old)) });
                    }
                  : undefined
              }
            />
            {change && (
              <Button type="button" variant="ghost" onClick={() => remove(i)}>
                Remove day {number} supplement {i + 1}
              </Button>
            )}
          </div>
        );
      })}
      {additions.map((a, i) =>
        change ? (
          <div key={i} className="tp-stack tp-line">
            <label>
              {label}activity {i + 1} title
              <input
                value={a.title}
                maxLength={200}
                onChange={(e) =>
                  change({
                    additions: additions.map((v, j) =>
                      i === j ? { ...v, title: e.target.value } : v,
                    ),
                  })
                }
              />
            </label>
            <label>
              {label}activity {i + 1} notes
              <textarea
                rows={4}
                maxLength={4000}
                value={a.body}
                onChange={(e) =>
                  change({
                    additions: additions.map((v, j) =>
                      i === j ? { ...v, body: e.target.value } : v,
                    ),
                  })
                }
              />
            </label>
            <div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => change({ additions: additions.filter((_, j) => i !== j) })}
              >
                Remove activity
              </Button>
            </div>
          </div>
        ) : (
          <div className="tp-addition" key={i}>
            <h4>{a.title}</h4>
            <p>{a.body}</p>
          </div>
        ),
      )}
      {change && additions.length < 10 && (
        <Button
          type="button"
          variant="secondary"
          onClick={() => change({ additions: [...additions, { title: '', body: '' }] })}
        >
          Add activity to day {number}
        </Button>
      )}
    </>
  );
}
