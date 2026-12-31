import { missingSources } from './research';
import { disclosure } from './TopicEntry';
import { EnhanceLesson } from './EnhanceLesson';
import { planSkills, restoreLinks } from './weeklyPlan';
import { Template } from './Template';
import { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Save, Send } from 'lucide-react';
import { Button } from '../components/ui';
import { today } from '../data';

import { curriculumSources } from '../learningHub/sources';
import { displayHubLevel } from '../learningHub/displayOrder';
import { Assessment, PrintExam } from './Assessment';
import { PrintNotes } from './PrintNotes';
import { keyText, marks, questionIssue } from './paper';
import { keys, labels, stages, fixed } from './model';
import { lessonSchema, ready } from './validation';
import type { Lesson, Plan, Operation } from './types';

type Step = Extract<Operation, { action: 'planner-change' }>['transition'];
export function Editor({
  research,
  initial,
  plan,
  school,
  userId,
  head,
  save,
  change,
  back,
  copy,
  assign,
}: {
  research: (lesson: Lesson, finish: (next: Lesson) => void) => void;
  initial: Lesson;
  plan?: Plan;
  school: string;
  userId: string;
  head: boolean;
  save: (l: Lesson, submit: boolean) => void;
  change: (step: Step, feedback?: string, taughtOn?: string) => void;
  back: () => void;
  copy: (p: Plan) => void;
  assign: (date: string, skillId: string) => void;
}) {
  const [l, set] = useState(initial);
  const [preview, showPreview] = useState(false);
  const [beforeEnhancement, remember] = useState<Lesson>();
  const [feedback, comment] = useState('');
  const [date, pick] = useState(today);
  const [due, dueOn] = useState(today);
  const [error, warn] = useState('');
  const [confirmed, check] = useState(false);
  const skills = planSkills(l);
  const skill = skills[0];
  const practiceSkills = skills.filter((s) => !s.paperOnly);
  const [practice, setPractice] = useState('');
  const practiceSkill = practiceSkills.find((s) => s.id === practice) ?? practiceSkills[0];
  const [bank, setBank] = useState('');
  const [retry, setRetry] = useState(false);
  const missing = missingSources(l);
  const notes = l.notes;
  const mine = !plan || plan.owner === userId;
  const editable = mine && (!plan || plan.status === 'draft' || plan.status === 'returned');
  const review = head && plan && !plan.reviewSchemeId && !mine && plan.status === 'submitted';
  const dirty = editable && l !== initial;
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [dirty]);
  function patch(part: Partial<Lesson>) {
    remember(undefined);
    set({ ...l, ...part });
    warn('');
    check(false);
  }
  function persist(submit: boolean) {
    const issue = l.questions.map(questionIssue).find(Boolean);
    if (issue) return warn(issue);
    const parsed = lessonSchema.safeParse(l);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return warn('Check ' + first.path.join(' · ') + ' — ' + first.message);
    }
    if (submit && !ready(parsed.data))
      return warn('Complete all lesson sections and include at least one assessment question.');
    save(parsed.data, submit);
  }
  if (!skill) return <Button onClick={back}>Back to planner</Button>;
  const source =
    Number(skill.code.match(/\d+/)?.[0]) >= 7
      ? 'https://nacca.gov.gh/common-core-programme-ccp/'
      : curriculumSources[0].url;
  const title = l.classId + ' · ' + l.subject + ' · Week ' + l.week;
  return (
    <div className="tp-stack">
      <div className="tp-row">
        <Button
          variant="ghost"
          onClick={() => {
            if (!dirty || confirm('Leave without saving these changes?')) back();
          }}
        >
          <ArrowLeft size={17} />
          Back to planner
        </Button>
        <PrintNotes school={school} lesson={l} />
      </div>
      <section className="tp-panel tp-stack">
        <div className="tp-row">
          <b>
            {l.classId} · {l.subject} · {l.year} · Term {l.term}
          </b>
          <span className="tp-status">{plan ? stages[plan.status] : 'New draft'}</span>
        </div>
        <div>
          {skills.map((skill) => (
            <div key={skill.id}>
              <h2>
                {skill.code} · {skill.sub_strand}
              </h2>
              <p>
                {displayHubLevel(skill.level)} · {skill.strand}
              </p>
              {skill.content_standard && <p>{skill.content_standard}</p>}
            </div>
          ))}
          <a href={source} target="_blank" rel="noreferrer">
            NaCCA curriculum ↗
          </a>
        </div>
        {plan && (
          <p>
            Planned by {plan.author}
            {plan.reviewedAt
              ? ' · Last review by ' + plan.reviewer + ' on ' + plan.reviewedAt.slice(0, 10)
              : ''}
            {plan.taughtOn ? ' · Taught ' + plan.taughtOn : ''}
          </p>
        )}
        {editable && missing.length > 0 && (
          <div className="tp-callout tp-stack">
            <strong>
              Online materials missing for {missing.map((s) => s.sub_strand).join(', ')}
            </strong>
            <small>{disclosure}</small>
            <div>
              <Button
                variant="secondary"
                type="button"
                onClick={() =>
                  research(l, (next) => {
                    setRetry(missingSources(next).length === missing.length);
                    if (missingSources(next).length < missing.length) patch({ notes: next.notes });
                  })
                }
              >
                Search online
              </Button>
            </div>
            {retry && (
              <p role="status">
                No new sources added. Try again later or add a resource link below. Very large
                drafts may need more space.
              </p>
            )}
          </div>
        )}
        {plan && mine && (
          <div className="tp-stack">
            <div className="tp-row">
              <Button type="button" variant="secondary" onClick={() => showPreview(true)}>
                {editable ? 'Regenerate lesson' : 'Enhance as new draft'}
              </Button>
              <span>Preview additional examples, charts, diagrams and links.</span>
            </div>
            {beforeEnhancement && (
              <div className="tp-callout tp-row">
                <span role="status">
                  Enhancements applied. Save the draft to keep them. You can undo before your next
                  edit.
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    set(beforeEnhancement);
                    remember(undefined);
                    warn('');
                    check(false);
                  }}
                >
                  Undo enhancements
                </Button>
              </div>
            )}
            {preview && (
              <EnhanceLesson
                lesson={l}
                asCopy={!editable}
                cancel={() => showPreview(false)}
                apply={(result) => {
                  showPreview(false);
                  if (!editable) return copy({ ...plan, ...result });
                  remember(l);
                  set(result);
                  warn('');
                  check(false);
                }}
              />
            )}
          </div>
        )}
        {plan?.feedback && (
          <div className="tp-callout">
            <strong>Headteacher feedback</strong>
            <p className="tp-prose">{plan.feedback}</p>
          </div>
        )}
        {editable ? (
          <div className="tp-fields">
            <label>
              Week
              <input
                type="number"
                min={1}
                max={52}
                value={l.week || ''}
                onChange={(e) => patch({ week: +e.target.value })}
              />
            </label>
            <label>
              Lesson date
              <input type="date" value={l.date} onChange={(e) => patch({ date: e.target.value })} />
            </label>
            <label>
              {'topic' in l.notes ? 'Minutes per day' : 'Minutes'}
              <input
                type="number"
                min={5}
                max={300}
                value={l.minutes || ''}
                onChange={(e) => patch({ minutes: +e.target.value })}
              />
            </label>
          </div>
        ) : (
          <p>
            Week {l.week} · {l.date} · {l.minutes} minutes{'topic' in l.notes ? ' per day' : ''}
          </p>
        )}
      </section>
      <section className="tp-panel tp-stack">
        {'topic' in notes ? (
          <Template
            school={school}
            lesson={l}
            notes={notes}
            onEdit={editable ? (notes) => patch({ notes }) : undefined}
          />
        ) : (
          <>
            {' '}
            <div>
              <h2>Weekly lesson notes</h2>
              {editable && (
                <p>
                  Edit the suggested examples and activities for this class. Keep names, scores and
                  private details out of the lesson.
                </p>
              )}
            </div>
            {keys.map((k) => (
              <div key={k}>
                {editable ? (
                  <label>
                    {labels[k]}
                    <textarea
                      maxLength={4000}
                      rows={k === 'teaching' ? 6 : 3}
                      value={notes[k]}
                      onChange={(e) => patch({ notes: { ...l.notes, [k]: e.target.value } })}
                    />
                  </label>
                ) : (
                  <>
                    <h3>{labels[k]}</h3>
                    <p className="tp-prose">{notes[k]}</p>
                  </>
                )}
              </div>
            ))}
          </>
        )}
        <div className="tp-row">
          <h3>Resource links</h3>
          {editable && (
            <Button
              variant="secondary"
              onClick={() => patch({ resources: restoreLinks(l) })}
              disabled={
                l.resources.length >= 12 && l.resources.every((r) => r.title.trim() || r.url.trim())
              }
            >
              Restore suggested links
            </Button>
          )}
          {editable && (
            <Button
              variant="secondary"
              disabled={l.resources.length >= 12}
              onClick={() => patch({ resources: [...l.resources, { title: '', url: '' }] })}
            >
              <Plus size={15} />
              Add resource
            </Button>
          )}
        </div>
        {editable && (
          <small>
            Use HTTPS links and images suitable for sharing with colleagues. Leave private pupil
            information out.
          </small>
        )}
        {l.resources.map((r, i) =>
          editable ? (
            <div className="tp-fields" key={i}>
              {(['title', 'url'] as const).map((k) => (
                <label key={k}>
                  {k === 'title' ? 'Resource title' : 'HTTPS link'}
                  <input
                    value={r[k]}
                    maxLength={k === 'title' ? 200 : 2000}
                    onChange={(e) =>
                      patch({
                        resources: l.resources.map((v, j) =>
                          j === i ? { ...v, [k]: e.target.value } : v,
                        ),
                      })
                    }
                  />
                </label>
              ))}
              {/^https:\/\//i.test(r.url) && (
                <a href={r.url} target="_blank" rel="noreferrer">
                  Open resource ↗
                </a>
              )}
              <Button
                variant="ghost"
                onClick={() => patch({ resources: l.resources.filter((_, j) => j !== i) })}
              >
                Remove link
              </Button>
            </div>
          ) : (
            <a key={i} href={r.url} target="_blank" rel="noreferrer">
              {r.title} ↗
            </a>
          ),
        )}
        {!l.resources.length && <p>No links attached.</p>}
      </section>
      <section className="tp-panel tp-stack">
        {editable ? (
          <>
            {skills.length > 1 && (
              <label>
                Question bank indicator
                <select value={bank || skill.id} onChange={(e) => setBank(e.target.value)}>
                  {skills.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.sub_strand}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Assessment
              skill={skills.find((s) => s.id === bank) ?? skill}
              questions={l.questions}
              onChange={(questions) => patch({ questions })}
            />
          </>
        ) : (
          <>
            <h2>Assessment and marking guide</h2>
            {l.questions.map((q, i) => (
              <article className="tp-line" key={q.id}>
                <b>
                  {i + 1}. {q.prompt} · {marks(q)} marks
                </b>
                <p>
                  {q.options.map((o, j) => String.fromCharCode(65 + j) + '. ' + o).join('    ')}
                </p>
                <strong>Key · {keyText(q)}</strong>
                {q.rubric.map((r, j) => (
                  <p key={j}>
                    {r.description} ({r.marks})
                  </p>
                ))}
              </article>
            ))}
          </>
        )}
        {!!l.questions.length && (
          <PrintExam questions={l.questions} title={title} school={school} />
        )}
      </section>
      {editable && (
        <section className="tp-panel tp-stack">
          <h2>Teacher review</h2>
          <label className="tp-tick">
            <input type="checkbox" checked={confirmed} onChange={(e) => check(e.target.checked)} />I
            have checked the lesson, assessment and marking guide for my class.
          </label>
          {head && <p>Another administrator must review your submission.</p>}
          {error && <p role="alert">{error}</p>}
          <div className="tp-row">
            <Button variant="secondary" onClick={() => persist(false)}>
              <Save size={16} />
              Save draft
            </Button>
            <Button disabled={!confirmed} onClick={() => persist(true)}>
              <Send size={16} />
              Submit for approval
            </Button>
          </div>
          {plan && (
            <div>
              <Button
                variant="ghost"
                onClick={() => {
                  if (confirm('Delete this draft permanently?')) change('delete');
                }}
              >
                Delete draft
              </Button>
            </div>
          )}
        </section>
      )}
      {review && (
        <section className="tp-panel tp-stack">
          <h2>Headteacher decision</h2>
          <label>
            Private feedback
            <textarea
              rows={3}
              maxLength={1500}
              value={feedback}
              onChange={(e) => comment(e.target.value)}
            />
          </label>
          <div className="tp-row">
            <Button
              variant="secondary"
              disabled={!feedback.trim()}
              onClick={() => change('return', feedback)}
            >
              Request changes
            </Button>
            <Button
              variant="secondary"
              disabled={!feedback.trim()}
              onClick={() => change('review-comment', feedback)}
            >
              Send private comment
            </Button>
            <Button onClick={() => change('approve', feedback)}>Approve lesson</Button>
          </div>
        </section>
      )}
      {plan?.reviewSchemeId && (
        <p className="tp-callout">
          This lesson is under review with the complete term.{' '}
          {mine
            ? 'Open Plan full term to view comments or withdraw the submission.'
            : 'Use Headteacher review to decide the whole submission.'}
        </p>
      )}
      {mine && !plan?.reviewSchemeId && plan?.status === 'submitted' && (
        <div>
          <Button variant="secondary" onClick={() => change('withdraw')}>
            Withdraw for editing
          </Button>
        </div>
      )}
      {plan && fixed(plan) && (
        <section className="tp-panel tp-stack">
          {mine && plan.status === 'approved' && (
            <div className="tp-row">
              <label>
                Date taught
                <input
                  type="date"
                  value={date}
                  min={plan.reviewedAt?.slice(0, 10)}
                  max={today()}
                  onChange={(e) => pick(e.target.value)}
                />
              </label>
              <Button
                disabled={!date || date > today() || date < (plan.reviewedAt ?? '').slice(0, 10)}
                onClick={() => change('teach', undefined, date)}
              >
                Mark as taught
              </Button>
            </div>
          )}
          {mine && practiceSkill && (
            <>
              <h3>Learning Hub practice</h3>
              <p>
                Assign existing practice for {practiceSkill.code} to the whole class. The printed
                assessment stays separate.
              </p>
              <div className="tp-row">
                {practiceSkills.length > 1 && (
                  <label>
                    Practice indicator
                    <select value={practiceSkill.id} onChange={(e) => setPractice(e.target.value)}>
                      {practiceSkills.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Practice due
                  <input
                    type="date"
                    value={due}
                    min={today()}
                    onChange={(e) => dueOn(e.target.value)}
                  />
                </label>
                <Button
                  variant="secondary"
                  disabled={due < today()}
                  onClick={() => assign(due, practiceSkill.id)}
                >
                  Assign class practice
                </Button>
              </div>
            </>
          )}
          <h3>Staff collaboration</h3>
          <p>
            Sharing includes notes, links and assessment answers for colleagues teaching {l.subject}
            . Private review feedback stays between author and administrators. Copies are
            independent.
          </p>
          <div className="tp-row">
            {mine && (
              <Button
                variant="secondary"
                onClick={() => {
                  if (
                    plan.shared ||
                    confirm('Share this lesson and marking guide with subject colleagues?')
                  )
                    change(plan.shared ? 'unshare' : 'share');
                }}
              >
                {plan.shared ? 'Stop sharing' : 'Share with colleagues'}
              </Button>
            )}
            <Button variant="secondary" onClick={() => copy(plan)}>
              Use as template
            </Button>
          </div>
          {plan.shared && (
            <>
              {plan.comments.map((c, i) => (
                <div className="tp-line" key={i}>
                  <b>
                    {c.author} · {c.at.slice(0, 10)}
                  </b>
                  <p className="tp-prose">{c.body}</p>
                </div>
              ))}
              <label>
                Staff discussion
                <textarea
                  rows={2}
                  placeholder="Suggest an adaptation without naming learners"
                  maxLength={1500}
                  value={feedback}
                  onChange={(e) => comment(e.target.value)}
                />
              </label>
              <Button
                disabled={!feedback.trim() || plan.comments.length >= 50}
                onClick={() => change('comment', feedback)}
              >
                Post comment
              </Button>
            </>
          )}
        </section>
      )}
    </div>
  );
}
