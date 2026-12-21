import { Button, Field } from '../components/ui';
import type { Student, User } from '../data';
import type { PlanRecord, Stage } from '../studyApi';
import { skillLabels, validResult, type Result } from './outcomes';
import { resolveChange, target, type Change } from './offline';
import type { useRecovery } from './useRecovery';

type Run = (task: () => Promise<string>) => Promise<void>;
const labels = { result: 'Diagnostic', reassessment: 'Reassessment', retention: 'Retention' };
const stages = Object.keys(labels) as Stage[];
const score = (r: Result) => r.correct + '/' + r.total;
function correct(plan: PlanRecord, stage: Stage, value: number) {
  const original = plan.document[stage];
  if (
    !validResult(original) ||
    original.correct === value ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > original.total
  )
    throw Error('Enter a different score within the original total.');
  const { missedIds: _, ...rest } = original;
  return { ...plan, document: { ...plan.document, [stage]: { ...rest, correct: value } } };
}

export function EvidenceHistory({
  records,
  student,
  run,
  persist,
}: {
  records: PlanRecord[];
  student: Student;
  run: Run;
  persist: ReturnType<typeof useRecovery>['persist'];
}) {
  const items = records
    .filter((p) => p.studentId === student.id)
    .flatMap((plan) =>
      stages.flatMap((stage) => {
        const result = plan.document[stage];
        return validResult(result) ? [{ plan, stage, result }] : [];
      }),
    )
    .sort(
      (a, b) =>
        b.result.date.localeCompare(a.result.date) ||
        b.result.recordedAt.localeCompare(a.result.recordedAt),
    );
  if (!items.length) return null;
  const counts = new Map<unknown, number>();
  for (const { plan } of items)
    counts.set(plan.document.skillId, (counts.get(plan.document.skillId) ?? 0) + 1);
  return (
    <details className="lr-details">
      <summary>Worksheet evidence &amp; corrections · {items.length}</summary>
      <div className="lr-stack">
        <p>
          Score corrections keep the assessment date and original marks. A corrected total score
          clears the previous missed-question selections. Confirm changes against the marked paper.
        </p>
        {items.map(({ plan, stage, result }) => {
          const skill = skillLabels.get(String(plan.document.skillId));
          const count = counts.get(plan.document.skillId);
          return (
            <article className="lr-audit" key={plan.id + stage + result.correct}>
              <strong>
                {skill?.code} · {result.mapping?.activity ?? labels[stage]} · {score(result)}
              </strong>
              <p>
                {skill?.sub_strand} · {result.date} ·{' '}
                {count === 1
                  ? 'One check only — confirm with another assessment'
                  : count + ' recorded checks for this skill'}
              </p>
              <small>
                {result.mapping
                  ? result.mapping.title + ' · ' + result.mapping.criterion
                  : result.formVersion
                    ? 'Worksheet v' + result.formVersion + ' · ' + result.itemIds?.join(', ')
                    : 'Earlier worksheet · item version unavailable'}
              </small>
              {plan.corrections
                ?.filter((a) => a.stage === stage)
                .map((a) => (
                  <p key={a.at}>
                    {score(a.before)} → {score(a.after)} · {a.by} ·{' '}
                    {new Date(a.at).toLocaleString()} · {a.reason}
                  </p>
                ))}
              {plan.originClass ? (
                <small>Historical mark from {plan.originClass} · read only</small>
              ) : result.mapping?.assignmentId ? (
                <small>Correct this mark in the class score grid.</small>
              ) : result.mapping?.attemptId ? (
                <small>Verified against the submitted mock.</small>
              ) : (
                <details>
                  <summary>Correct score</summary>
                  <form
                    className="lr-fields"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = new FormData(e.currentTarget);
                      run(async () => {
                        const reason = String(data.get('reason')).trim();
                        if (reason.length < 3)
                          throw Error('Explain why this score needs correction.');
                        await persist([correct(plan, stage, Number(data.get('mark')))], reason);
                        return 'Correction saved on this device. The school history updates after sync.';
                      });
                    }}
                  >
                    <Field label={'Revised score out of ' + result.total}>
                      <input type="number" name="mark" required min={0} max={result.total} />
                    </Field>
                    <Field label="Reason for correction">
                      <input name="reason" required minLength={3} maxLength={500} />
                    </Field>
                    <Button type="submit">Save correction</Button>
                  </form>
                </details>
              )}
            </article>
          );
        })}
      </div>
    </details>
  );
}
function describe(plan: PlanRecord) {
  const d = plan.document;
  return [
    d.kind === 'decision'
      ? [d.route, d.start, d.review, d.reason].join(' · ')
      : d.kind === 'support'
        ? 'Approved ' + d.reviewedOn + ' · ' + d.lesson
        : '',
    d.deliveredOn ? 'Taught ' + d.deliveredOn : '',
    ...stages.map((stage) => {
      const r = d[stage];
      return validResult(r) ? labels[stage] + ' ' + score(r) + ' on ' + r.date : '';
    }),
  ]
    .filter(Boolean)
    .join(' · ');
}
export function SyncPanel({
  recovery,
  user,
  students,
  run,
}: {
  recovery: ReturnType<typeof useRecovery>;
  user: User;
  students: Student[];
  run: Run;
}) {
  const { offline, queue, copy } = recovery;
  if (!copy) return null;
  const blocked = queue.filter((c) => c.blocked);
  return (
    <section className="lr-sync" aria-label="Recovery synchronisation">
      <div className="lr-between">
        <strong role="status">
          {offline ? 'Offline copy' : 'Ready for offline use'} ·{' '}
          {queue.length + recovery.restricted
            ? queue.length + recovery.restricted + ' waiting to sync'
            : 'All local changes synced'}
        </strong>
        <small>School copy downloaded {new Date(copy.asOf).toLocaleString()}</small>
      </div>
      {recovery.restricted > 0 && (
        <p>
          {recovery.restricted} saved outside your current assignment. Ask the headteacher to check
          access before retrying.
        </p>
      )}
      {queue.length > 0 && (
        <>
          <p>
            Saved on this device. Keep site data until sync finishes. Practice reaches learners
            after sync. Refresh to retry.
          </p>
          <details open={blocked.length > 0 || undefined}>
            <summary>
              {blocked.length ? blocked.length + ' need review' : 'Review pending work'}
            </summary>
            {queue.map((item: Change) => {
              const id = target(item);
              const p = item.plan;
              const studentId = p?.studentId ?? item.practice?.studentIds[0];
              const skill = p?.document.skillId ?? item.practice?.lessonId;
              const remote =
                p &&
                copy.plans.find(
                  (r) =>
                    r.id === id ||
                    (p.document.kind === 'decision' &&
                      r.document.kind === 'decision' &&
                      r.studentId === studentId &&
                      r.classId === p.classId &&
                      r.document.skillId === skill &&
                      r.document.purpose === p.document.purpose &&
                      r.document.year === p.document.year &&
                      (p.document.purpose === 'Gap' || p.document.term === r.document.term)) ||
                    (p.document.kind === 'support' &&
                      r.document.kind === 'support' &&
                      r.studentId === studentId &&
                      r.classId === p.classId &&
                      r.document.skillId === skill &&
                      !r.document.retention),
                );
              const chain = queue.filter((c) => target(c) === id);
              const field = stages.find((stage) => {
                const a = p?.document[stage],
                  b = remote?.document[stage];
                return (
                  validResult(a) &&
                  validResult(b) &&
                  a.total === b.total &&
                  a.date === b.date &&
                  a.recordedAt === b.recordedAt &&
                  a.correct !== b.correct
                );
              });
              return (
                <article className="lr-audit" key={item.op}>
                  <strong>
                    {students.find((s) => s.id === studentId)?.name} ·{' '}
                    {skillLabels.get(String(skill))?.code}
                  </strong>
                  <p>
                    Device · {p ? describe(p) : 'Practice due ' + item.practice?.dueDate}{' '}
                    {p && item.reason}
                  </p>
                  {item.blocked && (
                    <>
                      <strong>{item.blocked}</strong>
                      <p>
                        School ·{' '}
                        {remote ? describe(remote) : 'No matching plan in the downloaded copy'}
                      </p>
                      <div className="lr-fields">
                        {field && p && remote?.id === p.id && chain.length === 1 && item.reason && (
                          <Button
                            variant="secondary"
                            onClick={() =>
                              run(async () => {
                                if (
                                  !window.confirm(
                                    'Apply your correction to this school score and preserve its history?',
                                  )
                                )
                                  return 'Correction kept for review.';
                                await resolveChange(user, item, {
                                  op: crypto.randomUUID(),
                                  plan: correct(
                                    remote,
                                    field,
                                    (p.document[field] as Result).correct,
                                  ),
                                  reason: item.reason,
                                });
                                return 'Correction queued against the reviewed school record.';
                              })
                            }
                          >
                            Apply my correction
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          onClick={() =>
                            run(async () => {
                              if (
                                !window.confirm(
                                  'Discard all ' +
                                    chain.length +
                                    ' unsent changes to this record on this device? This cannot be undone.',
                                )
                              )
                                return 'Local changes kept for review.';
                              await resolveChange(user, item);
                              recovery.refresh();
                              return 'Local changes discarded. Refreshing school records.';
                            })
                          }
                        >
                          Discard local changes ({chain.length})
                        </Button>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </details>
        </>
      )}
    </section>
  );
}
