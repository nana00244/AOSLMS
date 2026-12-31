import { TopicEntry, disclosure } from './TopicEntry';
import { planSkill } from './topic';
import { readTopic } from './topicId';
import { createWeek, titleFor } from './weeklyPlan';
import { indicatorIds } from './types';
import { useState } from 'react';
import { ArrowLeft, Plus, ChevronRight, Lightbulb, BookOpenCheck } from 'lucide-react';
import { Button } from '../components/ui';
import { compareHubLevels, displayHubLevel } from '../learningHub/displayOrder';
import { skills } from '../recovery/content';
import { addDays } from '../recovery/model';
import { PrintNotes } from './PrintNotes';
import { PrintExam } from './Assessment';
import {
  combine,
  coverage,
  defaultLevel,
  nextSlot,
  skillTitle,
  stages,
  createLesson,
  fixed,
  type Context,
} from './model';
import type { Lesson, Plan } from './types';
import type { Priority } from './suggestions';
import { marks } from './paper';

function PeriodCount({ value, change }: { value: number; change: (days: number) => void }) {
  return (
    <label>
      Days or periods
      <select value={value} onChange={(e) => change(Number(e.target.value))}>
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>
            {n === 1 ? '1 day or period' : n + ' days or periods'}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Schedule({
  ctx,
  plans,
  back,
  create,
}: {
  ctx: Context;
  plans: Plan[];
  back: () => void;
  create: (lessons: Lesson[]) => void;
}) {
  const options = skills.filter((s) => s.subject === ctx.subject);
  const levels = [...new Set(options.map((s) => s.level))].sort(compareHubLevels);
  const [level, select] = useState(() => defaultLevel(ctx.classId, levels));
  const [query, search] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [separate, setSeparate] = useState(false);
  const [slots, setSlots] = useState<string[]>([]);
  const combined = chosen.length > 1 && chosen.length <= 5 && !separate;
  function choose(next: string[]) {
    setChosen(next);
    if (next.length === 12) setPending(false);
    const retained = slots.filter((id) => next.includes(id));
    const missing = next.filter((id) => !retained.includes(id));
    const updated = [...retained, ...missing];
    setSlots(updated.length <= 5 ? updated : next.slice(0, 5));
  }
  const missing = chosen.filter((id) => !slots.includes(id));
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [week, setWeek] = useState(() => nextSlot(plans).week);
  const [date, setDate] = useState(() => nextSlot(plans).date);
  const lastWeek = combined ? week : week + chosen.length - 1;
  const available = options.filter(
    (s) =>
      s.level === level &&
      [s.code, s.strand, s.sub_strand, s.objective]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const used = new Set(plans.flatMap(indicatorIds));
  const [pending, setPending] = useState(false);
  const valid =
    !pending &&
    Number.isInteger(week) &&
    week > 0 &&
    !!date &&
    chosen.length > 0 &&
    lastWeek <= 52 &&
    (!combined || !missing.length);
  return (
    <div className="tp-stack">
      <div>
        <Button variant="ghost" onClick={back}>
          <ArrowLeft size={16} />
          Back to planner
        </Button>
      </div>
      <section className="tp-panel tp-stack">
        <div>
          <h2>Plan a lesson</h2>
          <p>
            {ctx.classId} · {ctx.subject} · Term {ctx.term} · {ctx.year}
          </p>
        </div>
        <div className="tp-grid">
          <label>
            NaCCA level
            <select value={level} onChange={(e) => select(e.target.value)}>
              {levels.map((l) => (
                <option key={l} value={l}>
                  {displayHubLevel(l)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Find an indicator
            <input
              type="search"
              value={query}
              placeholder="Code, strand or learning objective"
              onChange={(e) => search(e.target.value)}
            />
          </label>
        </div>
        <div className="tp-callout tp-stack">
          <p>Write your own topics, select curriculum indicators or combine both.</p>
          {chosen.length < 12 && (
            <TopicEntry
              level={level}
              selected={chosen}
              pending={setPending}
              add={(id) => choose([...chosen, id])}
            />
          )}
          {chosen
            .filter((id) => readTopic(id))
            .map((id) => (
              <div className="tp-row" key={id}>
                <strong>{readTopic(id)?.topic}</strong>
                <button type="button" onClick={() => choose(chosen.filter((k) => k !== id))}>
                  Remove topic
                </button>
              </div>
            ))}
          <small>{disclosure}</small>
        </div>
        <div className="tp-pool" role="group" aria-label="Curriculum indicators">
          {available.map((s) => {
            const selected = chosen.includes(s.id);
            return (
              <label className="tp-tick" key={s.id}>
                <input
                  type="checkbox"
                  disabled={!selected && chosen.length >= 12}
                  checked={selected}
                  onChange={() =>
                    choose(selected ? chosen.filter((id) => id !== s.id) : [...chosen, s.id])
                  }
                />
                <span>
                  <strong>
                    {s.code} · {s.sub_strand}
                  </strong>
                  {used.has(s.id) && <small> · Already planned</small>}
                  <br />
                  {s.objective || s.strand}
                </span>
              </label>
            );
          })}
          {!available.length && <p>No matching indicators at this level.</p>}
        </div>
        <p>
          Choose up to five topics or indicators for one week, or up to twelve for consecutive
          weeks.
        </p>
        <div className="tp-grid">
          <label>
            Starting week
            <input
              type="number"
              min={1}
              max={52}
              value={week || ''}
              onChange={(e) => setWeek(+e.target.value)}
            />
          </label>
          <label>
            First lesson date
            <input
              type="date"
              max="9998-12-31"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        </div>

        {chosen.length > 1 && chosen.length <= 5 && (
          <label>
            Plan layout
            <select
              value={separate ? 'separate' : 'combined'}
              onChange={(e) => setSeparate(e.target.value === 'separate')}
            >
              <option value="combined">One weekly plan</option>
              <option value="separate">Separate weeks</option>
            </select>
          </label>
        )}
        {chosen.length > 5 && (
          <p>More than five selections will be scheduled in consecutive weeks.</p>
        )}
        {combined ? (
          <div className="tp-stack">
            <div className="tp-row">
              <h3>Week {week} · Arrange periods</h3>
              <label>
                Number of periods
                <select
                  value={slots.length}
                  onChange={(e) =>
                    setSlots(
                      Array.from(
                        { length: Number(e.target.value) },
                        (_, i) => slots[i] ?? chosen[i % chosen.length],
                      ),
                    )
                  }
                >
                  {[2, 3, 4, 5]
                    .filter((n) => n >= chosen.length)
                    .map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <p>
              Use each selected indicator at least once. Repeat an indicator to continue it in
              another period.
            </p>
            {slots.map((id, i) => (
              <label key={i}>
                Day {i + 1} or period {i + 1}
                <select
                  value={id}
                  onChange={(e) => setSlots(slots.map((s, j) => (i === j ? e.target.value : s)))}
                >
                  {chosen.map((k) => {
                    const skill = planSkill(k, ctx.subject)!;
                    return (
                      <option key={k} value={k}>
                        {skill.code} · {skill.objective || skill.sub_strand}
                      </option>
                    );
                  })}
                </select>
              </label>
            ))}
            {!!missing.length && (
              <p role="alert">
                Assign a period to{' '}
                {missing
                  .map((id) => readTopic(id)?.topic ?? planSkill(id, ctx.subject)?.code)
                  .join(', ')}{' '}
                or clear the selection above.
              </p>
            )}
          </div>
        ) : (
          chosen.map((id, i) => (
            <div className="tp-row tp-line" key={id}>
              <span>
                <b>
                  Week {week + i} · {date && addDays(date, i * 7)}
                </b>
                <br />
                {skillTitle(id)}
              </span>
              <PeriodCount
                value={counts[id] ?? 2}
                change={(n) => setCounts({ ...counts, [id]: n })}
              />
              <Button variant="ghost" onClick={() => choose(chosen.filter((s) => s !== id))}>
                Remove
              </Button>
            </div>
          ))
        )}
        {chosen.length === 1 && (
          <small>
            Each period includes a starter, main activity, reflection and board summary.
          </small>
        )}
        {!combined && chosen.length > 1 && (
          <small>
            Each selection becomes a saved draft with its own schedule, editable notes and
            assessment. No drafts will be submitted automatically.
          </small>
        )}
        {lastWeek > 52 && <p role="alert">Select an earlier starting week.</p>}
        <Button
          disabled={!valid}
          onClick={() =>
            combined
              ? create([
                  createWeek(
                    ctx,
                    slots.map((id) => planSkill(id, ctx.subject)!),
                    week,
                    date,
                  ),
                ])
              : create(
                  chosen.map((id, i) =>
                    createLesson(
                      ctx,
                      planSkill(id, ctx.subject)!,
                      week + i,
                      addDays(date, 7 * i),
                      counts[id] ?? 2,
                    ),
                  ),
                )
          }
        >
          {combined
            ? 'Prepare weekly plan'
            : chosen.length > 1
              ? 'Save ' + chosen.length + ' weekly drafts'
              : 'Prepare lesson'}
        </Button>
      </section>
    </div>
  );
}

export function Cards({
  rows,
  open,
  empty,
}: {
  rows: Plan[];
  open: (p: Plan) => void;
  empty: string;
}) {
  return rows.length ? (
    <div className="tp-list">
      {rows.map((p) => (
        <button key={p.id} onClick={() => open(p)}>
          <span className="tp-week">
            <strong>Week {p.week}</strong>
            <small>{p.date}</small>
          </span>
          <span>
            <strong>{titleFor(p)}</strong>
            <br />
            <small>
              {p.classId} · {p.subject} · {p.author} · {p.questions.length} questions
            </small>
          </span>
          <span className="tp-status" data-stage={p.status}>
            {stages[p.status]}
          </span>
          <ChevronRight size={18} />
        </button>
      ))}
    </div>
  ) : (
    <p>{empty}</p>
  );
}
export function Scheme({
  planTerm,
  termRecord,
  plans,
  school,
  priorities,
  open,
  add,
  reteach,
  info,
}: {
  plans: Plan[];
  school: string;
  planTerm: () => void;
  termRecord?: import('./validation').SavedScheme;
  priorities: Priority[];
  open: (p: Plan) => void;
  add: () => void;
  reteach: (r: Priority, days: number) => void;
  info: string;
}) {
  const [periods, setPeriods] = useState(2);
  const [filter, set] = useState('');
  const [all, expand] = useState(false);
  const { taught, planned, percent } = coverage(plans);
  const visible = plans.filter((p) => !filter || p.status === filter);
  return (
    <>
      <section className="tp-panel tp-row">
        <div>
          <h2>Term scheme of learning</h2>
          <p>Plan each week, assign indicators and download your scheme or lesson plans.</p>
        </div>
        {termRecord && (
          <span className="tp-status" data-stage={termRecord.status}>
            {stages[termRecord.status]}
            {termRecord.comments.length ? ' · ' + termRecord.comments.length + ' comments' : ''}
          </span>
        )}
        <Button onClick={planTerm}>Plan full term</Button>
      </section>
      <div className="tp-overview">
        <section className="tp-panel tp-stack">
          <h2>
            <BookOpenCheck size={20} /> Curriculum coverage
          </h2>
          <div>
            <strong className="tp-metric">
              {taught} / {planned}
            </strong>{' '}
            indicators taught
            <progress aria-label="Curriculum coverage" value={percent} max={100} />
            <p>
              {planned
                ? percent + '% of distinct indicators in this scheme. Repeated lessons count once.'
                : 'Start a scheme by choosing the indicators you intend to teach.'}
            </p>
          </div>
          <div className="tp-row">
            <span>{plans.filter((p) => p.status === 'approved').length} ready to teach</span>
            <span>{plans.filter((p) => p.status === 'returned').length} to revise</span>
          </div>
        </section>
        <section className="tp-panel tp-stack tp-priority">
          <h2>
            <Lightbulb size={20} /> Suggested reteaching
          </h2>
          {info ? (
            <p>{info}</p>
          ) : priorities.length ? (
            <>
              <PeriodCount value={periods} change={setPeriods} />
              {(all ? priorities : priorities.slice(0, 2)).map((r) => (
                <div key={r.skill.id} className="tp-row">
                  <div>
                    <strong>{skillTitle(r.skill.id)}</strong>
                    <p>
                      {r.struggling} of {r.checked} checked below 50% · Mean {r.percent}%<br />
                      Latest evidence · {r.latest}
                    </p>
                  </div>
                  <Button variant="secondary" onClick={() => reteach(r, periods)}>
                    Plan reteaching
                  </Button>
                </div>
              ))}
              {priorities.length > 2 && (
                <Button variant="ghost" onClick={() => expand(!all)}>
                  {all ? 'Show less' : 'See all ' + priorities.length + ' suggestions'}
                </Button>
              )}
            </>
          ) : (
            <p>
              No recorded skill is below the reteaching threshold. Check unassessed skills in
              Learning recovery.
            </p>
          )}
          <small>
            Uses the latest Learning Hub or recovery check per active learner and skill, across
            terms. You decide what to reteach.
          </small>
        </section>
      </div>
      <section className="tp-panel tp-stack">
        <div className="tp-row">
          <h2>Weekly scheme · {plans.length} lessons</h2>
          <PrintNotes school={school} scheme={plans} />
        </div>
        {plans.length > 0 ? (
          <>
            <select
              aria-label="Filter lesson status"
              value={filter}
              onChange={(e) => set(e.target.value)}
            >
              <option value="">All stages</option>
              {Object.entries(stages).map(([value, t]) => (
                <option key={value} value={value}>
                  {t}
                </option>
              ))}
            </select>
            <Cards rows={visible} open={open} empty="No lessons match this stage." />
          </>
        ) : (
          <div className="tp-row">
            <p>Choose a topic or indicator or schedule a sequence of weekly drafts.</p>
            <Button variant="secondary" onClick={add}>
              <Plus size={16} />
              Plan from NaCCA
            </Button>
          </div>
        )}
      </section>
    </>
  );
}

export function Exam({ plans, school, ctx }: { plans: Plan[]; school: string; ctx: Context }) {
  const [selection, select] = useState<string[]>([]);
  const [excluded, exclude] = useState<string[]>([]);
  const [title, name] = useState(
    ctx.classId + ' · ' + ctx.subject + ' · Term ' + ctx.term + ' · ' + ctx.year,
  );
  const source = plans.filter(fixed);
  const bank = combine(source.filter((p) => selection.includes(p.id)));
  const questions = bank.filter((q) => !excluded.includes(q.id));
  return (
    <section className="tp-panel tp-stack">
      <div>
        <h2>Build an examination</h2>
        <p>
          Combine approved lessons in teaching order. Repeated questions with identical options
          appear once, using the first marking guide.
        </p>
      </div>
      {!source.length && (
        <p>Approved and taught lessons will appear here after headteacher review.</p>
      )}
      {source.map((p) => (
        <label className="tp-tick" key={p.id}>
          <input
            type="checkbox"
            checked={selection.includes(p.id)}
            onChange={(e) =>
              select(
                e.target.checked ? [...selection, p.id] : selection.filter((id) => id !== p.id),
              )
            }
          />
          Week {p.week} · {titleFor(p)} · {p.questions.length} items
        </label>
      ))}
      {!!bank.length && (
        <>
          <label>
            Examination title
            <input value={title} maxLength={180} onChange={(e) => name(e.target.value)} />
          </label>
          <details>
            <summary>
              Choose questions · {questions.length} of {bank.length}
            </summary>
            {bank.map((q) => (
              <label key={q.id} className="tp-tick tp-line">
                <input
                  type="checkbox"
                  checked={!excluded.includes(q.id)}
                  onChange={(e) =>
                    exclude(
                      e.target.checked ? excluded.filter((id) => id !== q.id) : [...excluded, q.id],
                    )
                  }
                />
                {q.prompt} ({marks(q)} marks)
              </label>
            ))}
          </details>
          {!!questions.length && !!title.trim() && (
            <PrintExam title={title} questions={questions} school={school} />
          )}
        </>
      )}
    </section>
  );
}
