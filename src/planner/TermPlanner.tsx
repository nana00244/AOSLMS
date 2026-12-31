import { TopicEntry, disclosure } from './TopicEntry';
import { planSkill } from './topic';
import { readTopic } from './topicId';
import { Resources } from './Resources';
import { History, SubmitTerm, type Decision } from './TermReview';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, Save } from 'lucide-react';
import { Button } from '../components/ui';
import { skills } from '../recovery/content';
import { compareHubLevels, displayHubLevel } from '../learningHub/displayOrder';
import { addDays } from '../recovery/model';
import { defaultLevel, stages, type Context } from './model';
import { PrintNotes } from './PrintNotes';
import { titleFor } from './weeklyPlan';
import { emptyWeek, fillScheme, resizeSlots, teaches, termRows, type SchemeWeek } from './term';
import { termSchemeSchema, type SavedScheme, type TermScheme } from './validation';
import type { Lesson, Plan } from './types';

export function TermPlanner({
  ctx,
  plans,
  school,
  teacher,
  start,
  saved,
  decide,
  back,
  persist,
  open,
}: {
  ctx: Context;
  plans: Plan[];
  school: string;
  teacher: string;
  start?: string;
  saved: SavedScheme | null;
  decide: Decision;
  back: () => void;
  persist: (scheme: TermScheme, lessons: Lesson[], show?: Plan | true) => void;
  open: (plan: Plan) => void;
}) {
  const subjectSkills = skills.filter((s) => s.subject === ctx.subject);
  const levels = [...new Set(subjectSkills.map((s) => s.level))].sort(compareHubLevels);
  const minimum = Math.max(1, ...plans.map((p) => p.week));
  const [scheme, set] = useState<TermScheme>(
    () =>
      saved?.scheme ?? {
        start: plans.length
          ? addDays(plans[0].date, -7 * (plans[0].week - 1))
          : start || new Date().toISOString().slice(0, 10),
        level: defaultLevel(ctx.classId, levels),
        minutes: 60,
        periods: 2,
        weeks: Array.from({ length: Math.max(13, minimum) }, () => emptyWeek(2)),
      },
  );
  const [selected, pick] = useState('');
  const [active, select] = useState<number | undefined>();
  const [query, search] = useState('');
  const dirty = JSON.stringify(scheme) !== JSON.stringify(saved?.scheme);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const options = subjectSkills
    .filter((s) => s.level === scheme.level)
    .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
  const first = options.findIndex((s) => s.id === selected);
  const offset = first < 0 ? Math.floor(((ctx.term - 1) * options.length) / 3) : first;
  const matches = options.filter((s) =>
    [s.code, s.strand, s.sub_strand, s.objective]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const valid = termSchemeSchema.safeParse(scheme).success;
  const rows = useMemo(() => termRows(ctx, scheme, plans), [ctx, scheme, plans]);
  const lessons = rows.flatMap((r) => (r.lesson ? [r.lesson] : []));
  const drafts = rows.flatMap((r) => (r.lesson && !r.plan ? [r.lesson] : []));
  const missing = rows.filter((r) => !r.lesson && (r.kind === 'Teaching' || r.kind === 'Revision'));
  const complete = valid && !missing.length;
  function patch(change: Partial<TermScheme>) {
    set({ ...scheme, ...change });
  }
  function update(i: number, change: Partial<SchemeWeek>) {
    patch({ weeks: scheme.weeks.map((w, j) => (j === i ? { ...w, ...change } : w)) });
  }
  function resize(count: number) {
    if (
      count < scheme.weeks.length &&
      scheme.weeks
        .slice(count)
        .some((w) => w.kind !== 'Teaching' || w.slots.some(Boolean) || w.remarks) &&
      !confirm('Remove the last weeks from this outline?')
    )
      return;
    patch({
      weeks: Array.from({ length: count }, (_, i) => scheme.weeks[i] ?? emptyWeek(scheme.periods)),
    });
    select(undefined);
  }
  function save(lessons: Lesson[] = [], show?: Plan | true) {
    if (valid) persist(scheme, lessons, show);
  }
  return (
    <div className="tp-stack">
      <div className="tp-row">
        <Button
          variant="ghost"
          onClick={() => {
            if (
              !dirty ||
              (!saved &&
                !scheme.weeks.some(
                  (w) => w.remarks || w.slots.some(Boolean) || w.kind !== 'Teaching',
                )) ||
              confirm('Leave without saving your scheme changes?')
            )
              back();
          }}
        >
          <ArrowLeft size={16} /> Back to planner
        </Button>
        <span role="status">{dirty ? 'Unsaved scheme' : 'Scheme saved'}</span>
      </div>
      {saved?.status === 'returned' && (
        <section className="tp-panel tp-stack">
          <History scheme={saved} />
        </section>
      )}
      <section className="tp-panel tp-stack">
        <div>
          <h2>
            <CalendarDays size={20} />
            Term scheme of learning
          </h2>
          <p>
            {ctx.classId} · {ctx.subject} · Term {ctx.term} · {ctx.year}
          </p>
        </div>
        <div className="tp-fields">
          <label>
            NaCCA level
            <select
              value={scheme.level}
              onChange={(e) => {
                patch({ level: e.target.value });
                pick('');
                search('');
              }}
            >
              {levels.map((l) => (
                <option key={l} value={l}>
                  {displayHubLevel(l)}
                </option>
              ))}
            </select>
          </label>
          <label>
            First lesson date
            <input
              type="date"
              value={scheme.start}
              max="9998-12-31"
              onChange={(e) => patch({ start: e.target.value })}
            />
          </label>
          <label>
            Weeks in term
            <select value={scheme.weeks.length} onChange={(e) => resize(+e.target.value)}>
              {Array.from({ length: 52 }, (_, i) => (
                <option key={i} disabled={i + 1 < Math.min(minimum, scheme.weeks.length)}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
          <label>
            Periods per week
            <select
              value={scheme.periods}
              onChange={(e) => {
                const periods = +e.target.value;
                patch({
                  periods,
                  weeks: scheme.weeks.map((w) =>
                    w.slots.some(Boolean) ? w : { ...w, slots: resizeSlots(w.slots, periods) },
                  ),
                });
              }}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Minutes per period
            <input
              type="number"
              min={5}
              max={300}
              value={scheme.minutes || ''}
              onChange={(e) => patch({ minutes: +e.target.value })}
            />
          </label>
        </div>
        <p>
          {disclosure} Choose a starting indicator to fill empty weeks in curriculum code order.
          Each week starts with one indicator across its periods. Change any period below. The
          sequence is a suggestion and repeats if it reaches the end.
        </p>
        <label>
          Start with indicator
          <select value={options[offset]?.id} onChange={(e) => pick(e.target.value)}>
            {options.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.objective || s.sub_strand}
              </option>
            ))}
          </select>
        </label>
        <div className="tp-row">
          <Button
            disabled={!options.length || !missing.length}
            onClick={() => set(fillScheme(scheme, options, offset, plans))}
          >
            Generate term scheme
          </Button>
          <Button variant="secondary" disabled={!valid || !dirty} onClick={() => save()}>
            <Save size={16} /> Save scheme
          </Button>
        </div>
        {!valid && <p role="alert">Choose a valid start date and 5 to 300 minutes per period.</p>}
        {!!plans.length && (
          <p>
            Saved weekly lessons keep their dates and content. Open a saved draft to edit it.{' '}
            {minimum > scheme.weeks.length ? 'Extend the term to include later saved weeks.' : ''}
          </p>
        )}
      </section>
      <section className="tp-panel tp-stack">
        <div className="tp-row">
          <h2>Weekly outline</h2>
          <span>
            {scheme.weeks.length - missing.length} of {scheme.weeks.length} weeks planned
          </span>
        </div>
        {complete && (
          <div className="tp-row term-actions">
            <PrintNotes school={school} outline={{ ctx, teacher, rows }} />
          </div>
        )}
        {missing.length > 0 && (
          <p>
            Choose topics or indicators for weeks {missing.map((r) => r.week).join(', ')} or reserve
            them for assessment or a break.
          </p>
        )}
        {complete &&
          drafts.length === 0 &&
          lessons.length > 0 &&
          (dirty || !saved ? (
            <p>Save the scheme to submit it and all weekly lessons for review.</p>
          ) : (
            <SubmitTerm
              scheme={saved}
              plans={rows.flatMap((r) => (r.plan ? [r.plan] : []))}
              decide={decide}
            />
          ))}
        {complete && drafts.length > 0 && (
          <Button onClick={() => save(drafts)}>
            Generate {drafts.length} weekly {drafts.length === 1 ? 'plan' : 'plans'}
          </Button>
        )}
        {complete && lessons.length > 0 && (
          <details>
            <summary>Download all detailed lesson plans</summary>
            <div className="tp-row term-actions">
              <PrintNotes school={school} bundle={lessons} />
            </div>
          </details>
        )}
        {scheme.weeks.map((w, i) => {
          const week = i + 1;
          const inWeek = rows.filter((r) => r.week === week),
            row = inWeek[0];
          const codes = [
            ...new Set(
              w.slots
                .map((k) => readTopic(k)?.topic ?? planSkill(k, ctx.subject)?.code)
                .filter(Boolean),
            ),
          ].join(' · ');
          const prefix = 'Week ' + week + ' ';
          const lesson = row.lesson;
          return (
            <div key={week} className="tp-line tp-stack">
              <div className="tp-row term-week">
                <div>
                  <strong>Week {week}</strong>
                  <p>{row.date}</p>
                </div>
                <div>
                  <strong>
                    {row.plan
                      ? titleFor(row.plan)
                      : teaches(w)
                        ? codes || 'Choose indicators'
                        : w.kind}
                  </strong>
                  {lesson && (
                    <p>{'topic' in lesson.notes ? lesson.notes.focus : lesson.notes.objective}</p>
                  )}
                  {lesson && 'days' in lesson.notes && (
                    <details>
                      <summary>Examples and resources</summary>
                      {lesson.notes.days.map(
                        (d, i) =>
                          d.example && (
                            <p key={i}>
                              <strong>Day {i + 1}</strong> · {d.example.task}
                            </p>
                          ),
                      )}
                      <Resources lesson={lesson} />
                    </details>
                  )}
                  {!row.plan && teaches(w) && (
                    <small>
                      {w.slots.length} {w.slots.length === 1 ? 'period' : 'periods'} · {w.kind}
                    </small>
                  )}
                  {w.remarks && <p>{w.remarks}</p>}
                </div>
                {!row.plan && (
                  <Button
                    variant="secondary"
                    aria-expanded={active === i}
                    onClick={() => {
                      search('');
                      select(active === i ? undefined : i);
                    }}
                  >
                    {active === i ? 'Done' : 'Edit week ' + week}
                  </Button>
                )}
              </div>
              {row.plan &&
                inWeek.map((r) => (
                  <Button
                    key={r.plan!.id}
                    variant="secondary"
                    disabled={dirty && !valid}
                    onClick={() => (dirty ? save([], r.plan) : open(r.plan!))}
                  >
                    Open week {week} · {stages[r.plan!.status]} · {r.date}
                  </Button>
                ))}
              {active === i && !row.plan && (
                <div className="tp-stack tp-callout">
                  <div className="tp-fields">
                    <label>
                      Week {week} type
                      <select
                        value={w.kind}
                        onChange={(e) => update(i, { kind: e.target.value as SchemeWeek['kind'] })}
                      >
                        {['Teaching', 'Revision', 'Assessment', 'Break'].map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                    {teaches(w) && (
                      <label>
                        Week {week} periods
                        <select
                          value={w.slots.length}
                          onChange={(e) =>
                            update(i, { slots: resizeSlots(w.slots, +e.target.value) })
                          }
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n}>{n}</option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                  {teaches(w) && (
                    <>
                      <label>
                        Find an indicator
                        <input
                          type="search"
                          placeholder="Code, strand or objective"
                          value={query}
                          onChange={(e) => search(e.target.value)}
                        />
                      </label>
                      {!matches.length && <p>No matches at this level. Try another search.</p>}
                      {w.slots.map((k, j) => {
                        const current = planSkill(k, ctx.subject);
                        const pool =
                          current && !matches.includes(current) ? [current, ...matches] : matches;
                        return (
                          <div key={j}>
                            <label>
                              {prefix}period {j + 1}
                              <select
                                value={k}
                                onChange={(e) =>
                                  update(i, {
                                    slots: w.slots.map((id, n) => (j === n ? e.target.value : id)),
                                  })
                                }
                              >
                                <option value="">Choose an indicator</option>
                                {pool.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.code} · {s.objective || s.sub_strand}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <TopicEntry
                              label={prefix + 'custom topic for period ' + (j + 1)}
                              level={scheme.level}
                              add={(value) =>
                                update(i, { slots: w.slots.map((id, n) => (j === n ? value : id)) })
                              }
                            />
                            {current && (
                              <p>
                                {current.strand} · {current.objective}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </>
                  )}
                  <label>
                    Week {week} remarks
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={w.remarks}
                      onChange={(e) => update(i, { remarks: e.target.value })}
                    />
                  </label>
                  {lesson && (
                    <Button disabled={!valid} onClick={() => save([lesson], true)}>
                      Generate week {week} lesson plan
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <p>
          Generating lessons saves the outline and creates editable drafts. Each saved week stays in
          your planner for review.
        </p>
        <div className="tp-row">
          <Button disabled={!valid || !dirty} onClick={() => save()}>
            Save changes
          </Button>
          {complete && drafts.length > 0 && (
            <Button variant="secondary" onClick={() => save(drafts)}>
              Create remaining drafts
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}
