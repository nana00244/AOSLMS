import { useState, type ReactNode } from 'react';
import { Approaches } from './Approaches';
import type { Review as MethodReview } from './review';
import { Download, Check } from 'lucide-react';
import { Button, Field } from '../components/ui';
import { Link } from 'react-router-dom';
import { approach } from '../interventions/decisions';
import { schoolDay, nextSchoolDay, reschedule, reasons, type Move } from './outcomes';
import { csv, useStore } from '../store';
import { today } from '../data';
import type { PlanRecord } from '../studyApi';
import { lessonDraft, prerequisite, skillById, title, type Skill } from './content';
import {
  evidenceKey,
  exposures,
  addDays,
  recordDelivery,
  recordFollowUp,
  impact,
  nextStep,
  percentage,
  type Support,
  type Group,
  type Evidence,
  type Intervention,
} from './model';
import { confidence } from '../learnerProfile/skillsModel';
import { Worksheet, ScoreForm } from './Worksheet';

type Shared = {
  name: (id: string) => string;
  run: (task: () => Promise<string>) => Promise<void>;
  persist: (records: PlanRecord[]) => Promise<void>;
  classId: string;
};
type GroupProps = Shared & {
  plans: Intervention[];
  focusGroup?: Group;
  groups: Group[];
  reviewer: string;
  onSaved: () => void;
  latest: Map<string, Evidence>;
  check: (s: Skill, id: string) => void;
};

export function Groups(props: GroupProps) {
  return (
    <section className="lr-panel lr-stack">
      <header>
        <h2>Temporary teaching groups</h2>
        <p>
          Below 50% suggests reteaching. From 50% to 79% suggests guided practice. Groups of up to
          six update with new results and exclude learners already receiving support for that skill.
        </p>
      </header>
      <small>
        Use each learner’s dated results and your classroom observations to review these
        suggestions. A low score alone does not establish a learning difficulty.
      </small>
      {!props.groups.length && (
        <p>
          No further groups suggested. Check skills in Diagnostic or review existing plans in
          Follow-up.
        </p>
      )}
      {props.groups.map((group) => (
        <Review
          key={group.skill.id + group.level + group.students.map((s) => s.studentId).join(',')}
          {...props}
          group={group}
        />
      ))}
    </section>
  );
}

function Review({
  plans,
  focusGroup,
  group,
  name,
  run,
  persist,
  reviewer,
  classId,
  onSaved,
  latest,
  check,
}: GroupProps & { group: Group }) {
  const {
    data: { settings },
    user,
  } = useStore();
  const { skill, students, level } = group;
  const [selected, setSelected] = useState(students.map((s) => s.studentId));
  const [reassessOn, setReassessOn] = useState(() =>
    nextSchoolDay(addDays(nextSchoolDay(today(), settings), 7), settings),
  );
  const [retainOn, setRetainOn] = useState(() => nextSchoolDay(addDays(reassessOn, 21), settings));
  const [lesson, setLesson] = useState(() =>
    lessonDraft(
      skill,
      students.flatMap((s) => s.missedIds ?? []),
    ),
  );
  const earlier = prerequisite(skill);
  const [review, setReview] = useState<MethodReview>();
  const [activity, setActivity] = useState('');
  return (
    <details className="lr-details" open={focusGroup === group || undefined}>
      <summary>
        {title(skill)} · {level} · {students.length}
      </summary>
      <form
        className="lr-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!selected.length || !lesson.trim()) return;
          run(async () => {
            const teachOn = nextSchoolDay(today(), settings);
            if (
              !schoolDay(reassessOn, settings) ||
              reassessOn <= teachOn ||
              !schoolDay(retainOn, settings)
            )
              throw Error('Choose school days after the planned lesson on ' + teachOn + '.');
            const records = students
              .filter((s) => selected.includes(s.studentId))
              .map((baseline) => {
                const document: Support = {
                  kind: 'support',
                  ownerId: user!.id,
                  teachOn,
                  skillId: skill.id,
                  lesson: [lesson.trim(), activity].filter(Boolean).join('\n\n'),
                  ...(review ? { review } : {}),
                  baseline,
                  reviewedOn: today(),
                  reviewedBy: reviewer,
                  reassessOn,
                  retainOn,
                };
                return {
                  id: crypto.randomUUID(),
                  classId,
                  subject: skill.subject,
                  studentId: baseline.studentId,
                  document,
                };
              });
            await persist(records);
            onSaved();
            return 'Approved ' + records.length + ' individual support plans.';
          });
        }}
      >
        <p>{skill.objective}</p>
        {students.map((s) => {
          const previous = earlier && latest.get(evidenceKey(s.studentId, earlier.skill.id));
          return (
            <div key={s.studentId} className="lr-between">
              <label className="lr-tick">
                <input
                  type="checkbox"
                  checked={selected.includes(s.studentId)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, s.studentId]
                        : selected.filter((id) => id !== s.studentId),
                    )
                  }
                />
                {name(s.studentId)} · {s.correct}/{s.total} ({percentage(s)}%) · {s.date}
              </label>
              {earlier && (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => check(earlier.skill, s.studentId)}
                >
                  {earlier.linked ? 'Prerequisite' : 'Earlier skill'} {earlier.skill.code} ·{' '}
                  {previous ? percentage(previous) + '%' : 'Check'}
                </Button>
              )}
            </div>
          );
        })}
        <Approaches
          skill={skill}
          plans={plans}
          use={(r, a) => {
            setReview(r);
            setActivity(a);
          }}
        />
        {review && (
          <div className="lr-stack">
            <p>
              {review.probe} · {review.finding} · {review.note}
            </p>
            <Field label="Selected demonstration">
              <textarea
                rows={3}
                maxLength={1000}
                required
                value={activity}
                onChange={(e) => setActivity(e.target.value)}
              />
            </Field>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setReview(undefined);
                setActivity('');
              }}
            >
              Remove recommendation
            </Button>
          </div>
        )}
        <Field label="Review and adapt the 20-minute lesson">
          <textarea
            required
            rows={10}
            maxLength={4000}
            value={lesson}
            onChange={(e) => setLesson(e.target.value)}
          />
        </Field>
        <div className="lr-fields">
          <Field label="Reassessment">
            <input
              type="date"
              value={reassessOn}
              required
              min={addDays(today(), 1)}
              onChange={(e) => {
                const date = e.target.value;
                setReassessOn(date);
                if (date && retainOn < addDays(date, 14))
                  setRetainOn(nextSchoolDay(addDays(date, 14), settings));
              }}
            />
          </Field>
          <Field label="Retention check" hint="At least 14 days after reassessment">
            <input
              type="date"
              value={retainOn}
              min={reassessOn ? addDays(reassessOn, 14) : today()}
              required
              onChange={(e) => setRetainOn(e.target.value)}
            />
          </Field>
        </div>
        <label className="lr-tick">
          <input type="checkbox" required />I have reviewed the lesson, selected learners and check
          dates.
        </label>
        <Button disabled={!selected.length || !lesson.trim() || lesson.length > 4000} type="submit">
          <Check size={16} /> Approve and schedule ({selected.length})
        </Button>
      </form>
    </details>
  );
}

type FollowProps = Shared & {
  records: PlanRecord[];
  provisional: boolean;
  focusPlan?: string;
  initialSearch?: string;
  plans: Intervention[];
  subject: string;
  practice: (s: Skill, id: string, dueDate: string) => ReactNode;
};
const delta = (n: number | null) => (n === null ? '—' : (n > 0 ? '+' : '') + n + ' pp');
function evidenceQuality(d: Support) {
  const timeline: Evidence[] = [d.baseline];
  for (const [score, source] of [
    [d.reassessment, 'Reassessment'],
    [d.retention, 'Retention'],
  ] as const)
    if (score)
      timeline.unshift({ ...score, source, studentId: d.baseline.studentId, skillId: d.skillId });
  return confidence(timeline);
}
function exportReport({ plans, name, classId, subject, provisional }: FollowProps) {
  csv('recovery-' + subject + '.csv', [
    [
      'Class',
      'Subject',
      'Learner',
      'Indicator',
      'Skill',
      'Teacher',
      'Approved',
      'Taught',
      'Baseline date',
      'Source',
      'Baseline %',
      'Reassessment due',
      'Reassessed',
      'Reassessment %',
      'Change (pp)',
      'Retention due',
      'Retention checked',
      'Retention %',
      'Change (pp)',
      'Next step',
      'Evidence confidence',
      'Evidence status',
      'Method',
      'Prerequisite',
      'Finding',
      'Reassessment feedback',
      'Retention feedback',
    ],
    ...plans.map(({ document: d, studentId }) => {
      const skill = skillById.get(d.skillId)!;
      const b = percentage(d.baseline);
      const a = d.reassessment && percentage(d.reassessment);
      const r = d.retention && percentage(d.retention);
      return [
        classId,
        subject,
        name(studentId),
        skill.code,
        skill.sub_strand,
        d.reviewedBy,
        d.reviewedOn,
        d.deliveredOn ?? '',
        d.baseline.date,
        d.baseline.source,
        b,
        d.reassessOn,
        d.reassessment?.date ?? '',
        a ?? '',
        a === undefined ? '' : a - b,
        d.retainOn,
        d.retention?.date ?? '',
        r ?? '',
        r === undefined ? '' : r - b,
        nextStep(d).stage,
        evidenceQuality(d).label,
        provisional ? 'Local draft — awaiting confirmation' : 'School copy',
        d.review?.method ?? '',
        d.review?.probe ?? '',
        d.review?.finding ?? '',
        d.reassessment?.feedback ?? '',
        d.retention?.feedback ?? '',
      ];
    }),
  ]);
}

export function FollowUp(props: FollowProps) {
  const { plans } = props;
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState(props.initialSearch ?? '');
  const visible = plans
    .filter((p) => {
      const { stage, date } = nextStep(p.document);
      const matches =
        filter === 'All' ||
        (filter === 'Due now' && stage !== 'Complete' && date <= today()) ||
        filter === stage;
      return (
        matches &&
        (props.name(p.studentId) + ' ' + title(skillById.get(p.document.skillId)!))
          .toLowerCase()
          .includes(search.toLowerCase().trim())
      );
    })
    .sort((a, b) => {
      const x = nextStep(a.document),
        y = nextStep(b.document);
      return (
        Number(b.id === props.focusPlan) - Number(a.id === props.focusPlan) ||
        Number(x.stage === 'Complete') - Number(y.stage === 'Complete') ||
        x.date.localeCompare(y.date)
      );
    });
  return (
    <section className="lr-panel lr-stack">
      <div className="lr-between">
        <header>
          <h2>Intervention effectiveness</h2>
          <p>
            Results for {props.classId} · {props.subject} · {plans.length} plans
          </p>
        </header>
        <Button variant="secondary" onClick={() => exportReport(props)} disabled={!plans.length}>
          <Download size={16} /> Export report
        </Button>
      </div>
      {!plans.length ? (
        <p>Approve a lesson in Groups to schedule checks and measure progress.</p>
      ) : (
        <>
          {props.provisional && (
            <p role="status">
              Local draft · Results include unconfirmed changes. Follow-up actions stay open in the
              school record until sync.
            </p>
          )}
          <div className="lr-impact">
            {(['reassessment', 'retention'] as const).map((stage) => {
              const result = impact(plans, stage);
              return (
                <div key={stage}>
                  <small>
                    {stage === 'reassessment' ? 'Reassessment' : 'Retention'} vs baseline
                  </small>
                  <strong>{delta(result.meanChange)}</strong>
                  <p>
                    {result.count
                      ? result.onTrack + ' of ' + result.count + ' checks at 80% or above'
                      : 'No completed checks'}
                  </p>
                </div>
              );
            })}
          </div>
          <small>
            Mean change in percentage points (pp) for paired checks only. Scores may differ by
            question difficulty or prior practice. Changes alone cannot show what caused an
            improvement.
          </small>
          <div className="lr-fields">
            <Field label="Next step">
              <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                {['All', 'Due now', 'Teach', 'Reassessment', 'Retention', 'Complete'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Find a plan">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Learner, code or topic"
              />
            </Field>
          </div>
          {!visible.length && <p>No plans match these filters.</p>}
          {visible.map((p) => (
            <Plan key={p.id} {...props} plan={p} />
          ))}
        </>
      )}
    </section>
  );
}

function Plan({
  focusPlan,
  records,
  plan,
  name,
  persist,
  run,
  practice,
  classId,
}: FollowProps & { plan: Intervention }) {
  const {
    user,
    data: { settings },
  } = useStore();
  const d = plan.document;
  const skill = skillById.get(d.skillId)!;
  const { stage, date } = nextStep(d);
  const [variant, choose] = useState('');
  const alternate = variant === stage;
  const seen = exposures(records, plan.studentId, d.skillId);
  const b = percentage(d.baseline);
  const save = async (document: Support) => {
    await persist([{ ...plan, document }]);
    return 'Updated plan for ' + name(plan.studentId);
  };
  return (
    <details className="lr-details" open={focusPlan === plan.id || undefined}>
      <summary>
        {name(plan.studentId)} · {title(skill)} · {stage} {date}
        {stage !== 'Complete' && date < today() ? ' · Overdue' : ''}
      </summary>
      <div className="lr-stack">
        <div className="lr-impact lr-outcomes">
          <div>
            <small>Baseline · {d.baseline.date}</small>
            <strong>{b}%</strong>
            <p>{d.baseline.source}</p>
          </div>
          {(['reassessment', 'retention'] as const).map((s) => {
            const r = d[s];
            return (
              <div key={s}>
                <small>
                  {s === 'reassessment' ? 'Reassessment' : 'Retention'} ·{' '}
                  {r?.date ?? (s === 'reassessment' ? d.reassessOn : d.retainOn)}
                </small>
                <strong>{r ? percentage(r) + '%' : '—'}</strong>
                <p>{r ? delta(percentage(r) - b) : 'Scheduled'}</p>
              </div>
            );
          })}
        </div>
        <h3>
          Approved by {d.reviewedBy} · {d.reviewedOn}
        </h3>
        {plan.originClass && (
          <small>Continued from {plan.originClass} · original approval preserved</small>
        )}
        {d.review && (
          <p>
            {d.review.probe} · {d.review.finding} · {d.review.note}
          </p>
        )}
        <p className="lr-lesson">{d.lesson}</p>
        {[d.reassessment, d.retention].map(
          (r, i) =>
            r?.feedback && (
              <small key={i}>
                {i ? 'Retention' : 'Reassessment'} feedback · {r.feedback}
              </small>
            ),
        )}
        <small>
          Evidence confidence · {evidenceQuality(d).label} · {evidenceQuality(d).detail}
        </small>
        {!!d.moves?.length && (
          <details>
            <summary>Schedule history · {d.moves.length}</summary>
            {d.moves.map((m, i) => (
              <p key={i}>
                {m.on} · {m.stage} · {m.reason} · {m.from} → {m.to}
              </p>
            ))}
          </details>
        )}
        {stage !== 'Complete' && (
          <details key={stage + date}>
            <summary>Reschedule {stage === 'Teach' ? 'lesson' : stage.toLowerCase()}</summary>
            <p>
              No score is recorded. Follow-up dates move when needed to preserve time for practice.
            </p>
            <form
              className="lr-fields"
              onSubmit={(e) => {
                e.preventDefault();
                const fields = new FormData(e.currentTarget);
                run(() =>
                  save(
                    reschedule(
                      d,
                      today(),
                      String(fields.get('to')),
                      fields.get('reason') as Move['reason'],
                      user!.id,
                      settings,
                    ),
                  ),
                );
              }}
            >
              <Field label="Reason for change">
                <select required name="reason" defaultValue="">
                  <option value="" disabled>
                    Choose a reason
                  </option>
                  {reasons
                    .filter((r) => r !== 'Learner absent' || today() >= date)
                    .map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                </select>
              </Field>
              <Field label="New school date">
                <input
                  required
                  name="to"
                  type="date"
                  min={addDays(date > today() ? date : today(), 1)}
                  defaultValue={nextSchoolDay(
                    addDays(date > today() ? date : today(), 1),
                    settings,
                  )}
                />
              </Field>
              <Button type="submit">Save new date</Button>
            </form>
          </details>
        )}
        {d.reassessment && percentage(d.retention ?? d.reassessment) < 80 && (
          <aside>
            <strong>Review the approach before the next lesson</strong>
            <p>{approach(plan.subject, skill.sub_strand)}</p>
            <Link
              to={
                '/interventions?' +
                new URLSearchParams({ q: plan.studentId, subject: plan.subject, view: 'gap' })
              }
            >
              Review alternatives or refer to headteacher
            </Link>
          </aside>
        )}
        {stage === 'Teach' ? (
          <form
            className="lr-fields"
            onSubmit={(e) => {
              e.preventDefault();
              const taught = String(new FormData(e.currentTarget).get('taught'));
              run(() => save(recordDelivery(d, taught, today(), settings)));
            }}
          >
            <Field label="Lesson taught on">
              <input
                type="date"
                name="taught"
                min={d.reviewedOn}
                max={today()}
                defaultValue={today()}
                required
              />
            </Field>
            <Button type="submit">Confirm lesson taught</Button>
          </form>
        ) : (
          <p>Lesson taught on {d.deliveredOn}</p>
        )}
        {stage !== 'Complete' && practice(skill, plan.studentId, addDays(d.reassessOn, -1))}
        {(stage === 'Reassessment' || stage === 'Retention') && (
          <>
            <div className="lr-rule" />
            <Worksheet
              key={stage}
              {...{ alternate, seen }}
              changeForm={(v) => choose(v ? stage : '')}
              skill={skill}
              stage={stage}
              classId={classId}
            />
            {date > today() ? (
              <p>Record an independent check from {date}.</p>
            ) : (
              <ScoreForm
                {...{ alternate, seen }}
                key={stage + alternate}
                skill={skill}
                stage={stage}
                min={date}
                onSave={(r) => run(() => save(recordFollowUp(d, r, today(), settings)))}
              />
            )}
          </>
        )}
      </div>
    </details>
  );
}
