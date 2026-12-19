import { useRef, useState, type FormEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Printer, MessageSquareReply, Lightbulb } from 'lucide-react';
import { Button, Field } from '../components/ui';
import { today, uid, type Student } from '../data';
import type { PlanRecord } from '../studyApi';
import { skillById, title, type Skill } from '../recovery/content';
import { addDays, isIntervention, nextStep } from '../recovery/model';
import type { FamilyEntry } from './familyModel';
import './family.css';

interface Props {
  activityId?: string;
  student: Student;
  school: string;
  year: string;
  subjects: string[];
  focus: string;
  plans: PlanRecord[];
  entries: FamilyEntry[];
  save: (entry: FamilyEntry) => Promise<void>;
}

const channels: FamilyEntry['channel'][] = ['Paper', 'Phone', 'In person', 'SMS'];
const labels = {
  Activity: 'Home activity',
  Conversation: 'Conversation note',
  Response: 'Family response',
};
function suggestion(subject: string, skill?: Skill) {
  const topic = skill?.sub_strand || subject;
  const start = 'Spend five minutes together on ' + topic + '. ';
  if (subject === 'Mathematics' && /fraction/i.test(topic))
    return (
      start +
      'Draw a rectangle and split it into four equal parts. Ask your child to shade half the rectangle and explain how many quarters they shaded. Try a second drawing with eight equal parts.'
    );
  if (subject === 'Mathematics' && /length|measure/i.test(topic))
    return (
      start +
      'Choose two objects in the room. Ask your child to predict which is longer, then measure each using the same hand span. Discuss how close the prediction was.'
    );
  if (/language|english|french/i.test(subject))
    return (
      start +
      'Ask your child to tell a short story about today. Choose one example of the topic from the story or a class exercise. Let your child explain it, then try a new example together.'
    );
  if (subject === 'Computing')
    return (
      start +
      'Ask your child to draw or act out a classroom example without a device. Let them explain one step at a time. Repeat the steps in a different order and ask what would change.'
    );
  return (
    start +
    'Ask your child to show you one example from class. Use a drawing or objects you have at home. Ask “How do you know?” Change one detail together and let your child explain the new example.'
  );
}

function Slip({
  school,
  student,
  activity,
}: {
  school: string;
  student: Student;
  activity: FamilyEntry;
}) {
  // Whitelist only the fields needed for a take-home activity. Family replies stay in the staff view.
  return createPortal(
    <article className="lp-home-slip">
      <strong>{school}</strong>
      <h1>Home activity · {activity.subject}</h1>
      <p>
        {student.name} · {activity.classId} · {activity.date} · {activity.language}
      </p>
      <p className="lp-home-prompt">{activity.message}</p>
      <p>
        Talk together in the language you use at home. Your child can tell the teacher what you
        tried. You can also return the slip below by <b>{activity.due}</b>.
      </p>
      <section>
        <h2>Return slip · {activity.subject}</h2>
        <p>
          {student.name} · {activity.classId} · Activity dated {activity.date}
        </p>
        <p>□ We tried it. &nbsp; □ We would like help. &nbsp; □ We need more time.</p>
        <p>What did your child show you? You can write or draw.</p>
        <div />
        <div />
        <p>One question for the teacher</p>
        <div />
      </section>
    </article>,
    document.body,
  );
}

export function Family(props: Props) {
  return (
    <FamilyRecord
      key={JSON.stringify([props.student.id, props.student.classId, props.year, props.focus])}
      {...props}
    />
  );
}
function FamilyRecord({
  student,
  school,
  year,
  subjects,
  focus,
  plans,
  entries,
  save,
  activityId,
}: Props) {
  const now = today();
  const target = skillById.get(focus);
  const skill = target && subjects.includes(target.subject) ? target : undefined;
  const original = entries.find(
    (e) =>
      e.kind === 'Activity' &&
      e.id === activityId &&
      e.studentId === student.id &&
      subjects.includes(e.subject),
  );
  const [kind, choose] = useState<FamilyEntry['kind']>(original ? 'Response' : 'Activity');
  const [course, select] = useState(skill?.subject || subjects[0] || '');
  const [link, toggle] = useState(true);
  const [channel, contact] = useState<FamilyEntry['channel']>(original?.channel ?? 'Paper');
  const [language, speak] = useState(original?.language ?? 'English');
  const [date, record] = useState(now);
  const [due, follow] = useState(() => addDays(now, 7));
  const [planId, connect] = useState('');
  const [replyId, answer] = useState(original?.id ?? '');
  const [drafts, write] = useState<Record<string, string>>({});
  const [busy, lock] = useState(false);
  const [notice, announce] = useState('');
  const [error, fail] = useState('');
  const [printing, print] = useState<FamilyEntry>();
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const history = entries
    .filter((e) => e.studentId === student.id && subjects.includes(e.subject))
    .sort((a, b) => b.date.localeCompare(a.date));
  const activities = history.filter((e) => e.kind === 'Activity');
  const byId = new Map(activities.map((a) => [a.id, a]));
  const answered = new Set(history.filter((e) => e.kind === 'Response').map((e) => e.replyTo));
  const unanswered = activities.filter((a) => !answered.has(a.id));
  const reply = kind === 'Response' ? byId.get(replyId) : undefined;
  const subject = reply?.subject ?? course;
  const linked = kind !== 'Response' && link && skill?.subject === course ? skill : undefined;
  const interventions = linked
    ? plans
        .filter(isIntervention)
        .filter(
          (p) =>
            p.studentId === student.id &&
            p.classId === student.classId &&
            p.subject === subject &&
            p.document.skillId === linked.id,
        )
    : [];
  const plan = interventions.find((p) => p.id === planId);
  // Separate drafts keep private conversation notes out of a home activity when switching forms.
  const slot = JSON.stringify([kind, subject, reply?.id, linked?.id, plan?.id]);
  const text = drafts[slot] ?? '';
  const edit = (value: string) => write((old) => ({ ...old, [slot]: value }));
  function start(kind: FamilyEntry['kind'], activity?: FamilyEntry) {
    choose(kind);
    answer(activity?.id ?? '');
    record(today());
    contact(activity?.channel ?? (kind === 'Activity' ? 'Paper' : 'In person'));
    if (activity) speak(activity.language);
    fail('');
    announce('');
  }
  function respond(activity: FamilyEntry) {
    start('Response', activity);
    requestAnimationFrame(() => {
      form.current?.scrollIntoView({ block: 'start' });
      input.current?.focus({ preventScroll: true });
    });
  }
  function printSlip(entry: FamilyEntry) {
    if (entry.kind !== 'Activity' || entry.studentId !== student.id) return;
    flushSync(() => print(entry));
    try {
      window.print();
    } finally {
      print(undefined);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    fail('');
    announce('');
    if (!subjects.includes(subject) || !language.trim() || !text.trim())
      return fail('Enter the subject, language and activity or note.');
    if (kind === 'Response' && !reply) return fail('Choose the activity the family responded to.');
    if (!date || date > today() || (reply && date < reply.date))
      return fail('Check the date against the original activity and today.');
    if (kind === 'Activity' && (!due || due < date))
      return fail('Choose a return date on or after the activity.');
    lock(true);
    try {
      const skillId = reply?.skillId ?? linked?.id;
      const intervention = reply?.planId ?? plan?.id;
      await save({
        id: uid(),
        studentId: student.id,
        classId: student.classId,
        year,
        subject,
        kind,
        date,
        channel,
        language: language.trim(),
        message: text.trim(),
        ...(skillId ? { skillId } : {}),
        ...(intervention ? { planId: intervention } : {}),
        ...(kind === 'Activity' ? { due } : {}),
        ...(reply ? { replyTo: reply.id } : {}),
      });
      edit('');
      announce(kind + ' recorded. Check the family history for sync status.');
    } catch (e) {
      fail(
        e instanceof Error
          ? e.message
          : 'Unable to record this entry. Keep the text and try again.',
      );
    } finally {
      lock(false);
    }
  }
  if (!subjects.length) return <p>Choose an assigned subject to record family participation.</p>;
  return (
    <section className="lp-home">
      <header>
        <h2>Family participation</h2>
        <p>
          Prepare a paper activity, record a conversation or add a family response. AOS does not
          send calls or messages. Confirm the family’s preferred language and a safe way to reach
          them.
        </p>
      </header>
      {activityId && !original && (
        <p role="alert">
          The requested activity is unavailable. Check the learner history before recording a
          response.
        </p>
      )}
      {reply && answered.has(reply.id) && (
        <p role="status">A response is already recorded for this activity.</p>
      )}
      <form ref={form} onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="lp-home-fields">
            <Field label="Entry type">
              <select value={kind} onChange={(e) => start(e.target.value as FamilyEntry['kind'])}>
                <option value="Activity">Activity</option>
                <option value="Conversation">Conversation</option>
                <option value="Response" disabled={!activities.length}>
                  Response
                </option>
              </select>
            </Field>
            {kind === 'Response' ? (
              <Field label="Original activity">
                <select
                  value={replyId}
                  required
                  onChange={(e) => start('Response', byId.get(e.target.value))}
                >
                  <option value="">Select an activity</option>
                  {activities.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.date} · {a.subject} · {a.message.slice(0, 70)}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field label="Subject for family activity">
                <select
                  value={course}
                  onChange={(e) => {
                    select(e.target.value);
                    connect('');
                  }}
                >
                  {subjects.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          {kind !== 'Response' && skill?.subject === course && (
            <label className="lp-home-link">
              <input type="checkbox" checked={link} onChange={(e) => toggle(e.target.checked)} />
              Link to {title(skill)}
            </label>
          )}
          {interventions.length > 0 && (
            <Field label="Related intervention">
              <select value={plan?.id ?? ''} onChange={(e) => connect(e.target.value)}>
                <option value="">Skill only</option>
                {interventions.map((p) => (
                  <option key={p.id} value={p.id}>
                    Reviewed {p.document.reviewedOn} · {nextStep(p.document).stage} ·{' '}
                    {p.document.lesson.slice(0, 55)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {reply && <p className="lp-home-context">{reply.message}</p>}
          <div className="lp-home-fields">
            <Field label="Channel">
              <select
                value={channel}
                onChange={(e) => contact(e.target.value as FamilyEntry['channel'])}
              >
                {channels.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Language">
              <input
                required
                value={language}
                maxLength={60}
                onChange={(e) => speak(e.target.value)}
              />
            </Field>
            <Field label="Date">
              <input
                required
                type="date"
                value={date}
                max={now}
                min={reply?.date}
                onChange={(e) => record(e.target.value)}
              />
            </Field>
            {kind === 'Activity' && (
              <Field label="Return by">
                <input
                  required
                  type="date"
                  value={due}
                  min={date}
                  onChange={(e) => follow(e.target.value)}
                />
              </Field>
            )}
          </div>
          <Field
            label={labels[kind]}
            hint={
              kind === 'Activity'
                ? 'Only this activity text appears on the slip. Write in the family’s language and leave out marks, private notes and contact details.'
                : 'Record a brief summary for staff. Avoid private contact details.'
            }
          >
            <textarea
              ref={input}
              rows={4}
              maxLength={1200}
              required
              value={text}
              onChange={(e) => edit(e.target.value)}
            />
          </Field>
          <div className="lp-home-row">
            {kind === 'Activity' && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  if (
                    !text.trim() ||
                    confirm('Replace this activity with an editable suggestion in English?')
                  )
                    edit(suggestion(subject, linked));
                }}
              >
                <Lightbulb size={16} />
                Suggest activity
              </Button>
            )}
            <Button type="submit">{busy ? 'Saving…' : 'Save ' + kind.toLowerCase()}</Button>
          </div>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </form>
      <div className="lp-home-row">
        <h3>Family history</h3>
        <span>
          {unanswered.length} awaiting response ·{' '}
          {unanswered.filter((a) => a.due && a.due < now).length} overdue
        </span>
      </div>
      {!history.length && <p>No family entries recorded yet.</p>}
      {history.map((e) => {
        const linkedSkill = e.skillId && skillById.get(e.skillId);
        const original = e.replyTo && byId.get(e.replyTo);
        return (
          <article key={e.id}>
            <div className="lp-home-row">
              <strong>
                {e.kind} · {e.subject}
              </strong>
              <span>
                {e.date} · {e.channel} · {e.language}
                {e.pending && <b> · Pending sync</b>}
              </span>
            </div>
            <small>
              {e.year} · {e.classId}
              {linkedSkill && ' · ' + title(linkedSkill)}
              {e.planId && ' · Linked intervention'}
            </small>
            {original && (
              <p className="lp-home-context">
                Reply to {original.date} · {original.message.slice(0, 130)}
              </p>
            )}
            <p>{e.message}</p>
            {e.kind === 'Activity' && (
              <>
                <small>
                  {answered.has(e.id)
                    ? 'Response recorded'
                    : e.due && e.due < now
                      ? 'Response overdue'
                      : 'Awaiting response'}{' '}
                  · Return by {e.due}
                </small>
                <div className="lp-home-row">
                  <Button type="button" variant="secondary" onClick={() => printSlip(e)}>
                    <Printer size={16} />
                    Print activity
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => respond(e)}
                  >
                    <MessageSquareReply size={16} />
                    Record response
                  </Button>
                </div>
              </>
            )}
          </article>
        );
      })}
      {printing && <Slip school={school} student={student} activity={printing} />}
    </section>
  );
}
