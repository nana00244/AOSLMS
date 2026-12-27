import { applyEdit, type Collision } from './patch';
import { useEffect, useRef, useState } from 'react';
import { Button, Field } from '../components/ui';
import { isWeekday, previousSchoolDay } from '../schoolDays';
import {
  setup,
  regions,
  subjects,
  statuses,
  verifyRecords,
  records,
  type Campus,
  type Workspace,
  type Setup,
} from './model';
import { Review } from './Management';
import { SchoolAddresses, SchoolYears } from './Campus';
export type Actions = {
  call: (body: unknown) => Promise<any>;
  run: (fn: () => Promise<void>) => Promise<void>;
  done: (message: string, schoolId?: string) => Promise<void>;
  dirty: { current: boolean };
  savedSchool: (id: string, revision: number, learners: number) => void;
};
const now = new Date(),
  year = now.getUTCFullYear() - (now.getUTCMonth() < 8 ? 1 : 0);
const today = () => new Date().toISOString().slice(0, 10);
const options = (values: readonly (string | number)[]) =>
  values.map((v) => <option key={v}>{v}</option>);
const basic =
  'KG 1, KG 2, Basic 1, Basic 2, Basic 3, Basic 4, Basic 5, Basic 6, JHS 1, JHS 2, JHS 3';
export function Wizard({
  call,
  run,
  done,
  school,
  dirty,
}: Actions & { school?: Extract<Campus, { kind: 'hosted' }> }) {
  const [id] = useState(() => school?.id ?? crypto.randomUUID());
  const [step, stepTo] = useState(0),
    [error, setError] = useState('');
  const [s, update] = useState<Setup>(
    school?.setup ?? {
      name: '',
      region: 'Greater Accra',
      district: '',
      address: '',
      contact: '',
      email: '',
      phone: '',
      year: year + '/' + (year + 1),
      term: 1,
      classes: basic.split(', '),
    },
  );
  const slug =
    school?.slug ||
    s.name
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 36)
      .replace(/^-|-$/g, '') ||
    'school';
  const [rooms, setRooms] = useState(s.classes.join(', '));
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }, [step]);
  const fields = [
    ['name', 'region', 'district', 'address'],
    ['year', 'term', 'classes'],
    ['contact', 'phone', 'email'],
  ];
  const titles = ['School details', 'Academic setup', 'School contact', 'Review'];
  const field = (
    k: Exclude<keyof Setup, 'classes' | 'term'>,
    label: string,
    placeholder = '',
    type = 'text',
  ) => (
    <Field label={label}>
      <input
        type={type}
        value={s[k]}
        required
        disabled={k === 'year' && Boolean(school?.learners)}
        placeholder={placeholder}
        onChange={(e) => update({ ...s, [k]: e.target.value })}
      />
    </Field>
  );
  return (
    <form
      className="gp-box gp-form"
      onChange={() => {
        dirty.current = true;
        setError('');
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = setup.safeParse({
          ...s,
          classes: rooms
            .split(/[,\n]/)
            .map((x) => x.trim())
            .filter(Boolean),
        });
        if (!parsed.success) {
          const issue = parsed.error.issues.find(
            (i) => step === 3 || fields[step].includes(String(i.path[0])),
          );
          if (issue) {
            setError(String(issue.path[0]) + ' · ' + issue.message);
            return;
          }
        }
        setError('');
        if (step < 3) {
          if (parsed.success) update(parsed.data);
          stepTo(step + 1);
          return;
        }
        if (!parsed.success) return;
        void run(async () => {
          await call({
            action: school ? 'edit' : 'register',
            campus: id,
            setup: parsed.data,
            ...(school ? { revision: school.revision } : {}),
          });
          dirty.current = false;
          await done(
            parsed.data.name +
              (school
                ? ' updated.'
                : ' registered. Activate the first administrator, then share the sign-in link.'),
            id,
          );
        });
      }}
    >
      <small>
        Step {step + 1} of 4 · {school ? 'Edit setup' : 'Register a hosted school'}
      </small>
      <ol className="gp-steps" aria-label="School setup">
        {['School', 'Classes', 'Contact', 'Review'].map((label, i) => (
          <li key={label} aria-current={step === i ? 'step' : undefined}>
            {i < step ? (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  stepTo(i);
                }}
              >
                {label}
              </button>
            ) : (
              label
            )}
          </li>
        ))}
      </ol>
      <h2 ref={heading} tabIndex={-1}>
        {titles[step]}
      </h2>
      {step === 0 && (
        <>
          <p>
            The school name and location appear on the public website. Staff and learners use a
            separate link to sign in to this school.
          </p>
          {field('name', 'School name', 'e.g. Adom Basic School')}
          <Field label="Region">
            <select
              value={s.region}
              onChange={(e) => update({ ...s, region: e.target.value as Setup['region'] })}
            >
              {options(regions)}
            </select>
          </Field>
          {field('district', 'District or municipality')}
          {field('address', 'Town or address')}
          {s.name.trim().length >= 2 && (
            <div>
              <h3>Address preview</h3>
              <SchoolAddresses preview slug={slug} />
              <p>
                {school
                  ? 'Your links stay the same when you rename the school.'
                  : 'If the address is taken, we’ll add a number. Copy the final links from Schools after registration.'}
              </p>
            </div>
          )}
        </>
      )}
      {step === 1 && (
        <>
          {field('year', 'Academic year', '2026/2027')}
          <Field label="Current term">
            <select value={s.term} onChange={(e) => update({ ...s, term: Number(e.target.value) })}>
              {options([1, 2, 3])}
            </select>
          </Field>
          <Field
            label="Classes"
            hint="Separate with commas or new lines. Keep all classes with learners."
          >
            <textarea rows={4} required value={rooms} onChange={(e) => setRooms(e.target.value)} />
          </Field>
          <p>
            Change terms here. Close the year in the school LMS under Settings to preserve previous
            reports.
          </p>
        </>
      )}
      {step === 2 && (
        <>
          {field('contact', 'Contact person')}
          {field('phone', 'Phone number', '0240000000', 'tel')}
          {field('email', 'Contact email', '', 'email')}
          <p>
            This contact will not receive a login.{' '}
            {school
              ? 'Manage accounts in the school LMS.'
              : 'Activate the first administrator after registration.'}
          </p>
        </>
      )}
      {step === 3 && (
        <>
          <section>
            <h3>{s.name}</h3>
            <p>
              {s.address} · {s.district} · {s.region}
            </p>
            <SchoolAddresses preview slug={slug} />
            <p>
              {school
                ? 'Your links stay the same when you rename the school.'
                : 'If the address is taken, we’ll add a number. Copy the final links from Schools after registration.'}
            </p>
          </section>
          <section>
            <h3>
              {s.year} · Term {s.term}
            </h3>
            <p>
              {s.classes.length} {s.classes.length === 1 ? 'class' : 'classes'} ·{' '}
              {s.classes.join(', ')}
            </p>
          </section>
          <section>
            <h3>School contact</h3>
            <p>
              {s.contact} · {s.phone}
              <br />
              {s.email}
            </p>
          </section>
          <label>
            <input type="checkbox" required /> I am authorised to manage this school and have
            reviewed these details.
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="gp-row">
        {step > 0 && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              stepTo(step - 1);
              setError('');
            }}
          >
            Back
          </Button>
        )}
        <Button type="submit">
          {step < 3 ? 'Continue' : school ? 'Save setup' : 'Create school'}
        </Button>
      </div>
    </form>
  );
}
export function Classroom(props: Actions & { school: Workspace }) {
  const { call, run, dirty, school } = props;
  const [review, reviewEntries] = useState<Collision[]>([]);
  const [saved, setSaved] = useState(school),
    [draft, setDraft] = useState(school.records),
    [room, setRoom] = useState(school.setup.classes[0]);
  const [tab, setTab] = useState('Learners'),
    [day, setDay] = useState(previousSchoolDay(today())),
    [subject, setSubject] = useState<string>(subjects[0]);
  const [notice, setNotice] = useState('');
  const { term, classes, year } = school.setup;
  const pupils = draft.pupils.filter((p) => p.room === room);
  const changed = draft !== saved.records;
  function change(next: typeof draft) {
    dirty.current = true;
    setDraft(next);
    setNotice('');
  }
  function save(next: typeof draft) {
    void run(async () => {
      const parsed = records.safeParse(next);
      if (!parsed.success)
        throw Error('Check learner names, admission numbers and scores (0 to 100).');
      verifyRecords(parsed.data, school.setup, saved.records);
      const {
        revision,
        queued,
        records: confirmed,
        collisions = [],
      } = await call({
        action: 'save',
        before: saved,
        campus: saved.id,
        revision: saved.revision,
        records: parsed.data,
      });
      const updated = confirmed ?? parsed.data;
      setSaved({ ...saved, records: updated, revision });
      props.savedSchool(saved.id, revision, updated.pupils.length);
      setDraft(updated);
      reviewEntries(collisions);
      dirty.current = collisions.length > 0;
      if (collisions.length) {
        setNotice('Other edits saved. Review the entries below.');
        return;
      }
      setNotice(queued ? 'Saved on this device. Sync pending.' : 'School records saved.');
    });
  }
  return (
    <section className="gp-box">
      <small>
        {year} · Term {term}
      </small>
      <h2>{school.name}</h2>
      <div className="gp-row">
        {['Learners', 'Attendance', 'Scores', 'Report', 'School years'].map((k) => (
          <Button
            key={k}
            variant={tab === k ? 'primary' : 'secondary'}
            onClick={() => {
              setNotice('');
              setTab(k);
            }}
          >
            {k}
          </Button>
        ))}
      </div>
      {notice && <p role="status">{notice}</p>}
      {review.map((c, i) => {
        const [id, , field] = c.edit.key.split('|');
        const name = saved.records.pupils.find((p) => p.id === id)?.name ?? c.room;
        const decide = (keep: boolean) => {
          reviewEntries(review.filter((x) => x !== c));
          if (keep) {
            const next = structuredClone(draft);
            applyEdit(next, c.edit);
            change(next);
          } else {
            dirty.current = changed || review.length > 1;
            if (review.length === 1) setNotice('Register reviewed.');
          }
        };
        return (
          <div key={i} className="gp-item">
            <div>
              <b>
                {name} · {field ?? 'Learner details'}
              </b>
              <p>
                Device · {JSON.stringify(c.edit.after)}
                <br />
                School · {JSON.stringify(c.remote)}
              </p>
            </div>
            <Button variant="secondary" onClick={() => decide(false)}>
              Keep school entry
            </Button>
            <Button onClick={() => decide(true)}>Use device entry</Button>
          </div>
        );
      })}
      {changed && !review.length && (
        <div className="gp-item">
          <strong>Unsaved changes</strong>
          <Button onClick={() => save(draft)}>Save records</Button>
        </div>
      )}
      {review.length ? null : tab === 'School years' ? (
        changed ? (
          <p>Save changes first.</p>
        ) : (
          <SchoolYears id={saved.id} slug={saved.slug} call={call} run={run} />
        )
      ) : tab === 'Report' ? (
        changed ? (
          <p>Save your changes before reviewing a report.</p>
        ) : (
          <Review {...props} school={saved} />
        )
      ) : (
        <>
          <div className="gp-row">
            <Field label="Class">
              <select value={room} onChange={(e) => setRoom(e.target.value)}>
                {options(classes)}
              </select>
            </Field>
            {tab === 'Attendance' && (
              <Field label="School day">
                <input
                  type="date"
                  max={today()}
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                />
              </Field>
            )}
            {tab === 'Scores' && (
              <Field label="Subject">
                <select value={subject} onChange={(e) => setSubject(e.target.value)}>
                  {options(subjects)}
                </select>
              </Field>
            )}
          </div>
          {tab === 'Learners' && (
            <form
              className="gp-row"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  f = new FormData(form);
                const next = {
                  ...draft,
                  pupils: [
                    ...draft.pupils,
                    {
                      id: crypto.randomUUID(),
                      name: String(f.get('name')).trim(),
                      admission: String(f.get('number')).trim(),
                      room,
                    },
                  ],
                };
                if (
                  draft.pupils.some(
                    (p) =>
                      p.admission.toLowerCase() === next.pupils.at(-1)!.admission.toLowerCase(),
                  )
                ) {
                  setNotice('Admission number already in use.');
                  return;
                }
                change(next);
                form.reset();
              }}
            >
              <Field label="Learner name">
                <input name="name" required minLength={2} maxLength={100} />
              </Field>
              <Field label="Admission number">
                <input name="number" required maxLength={50} />
              </Field>
              <Button>Add learner</Button>
            </form>
          )}
          {tab === 'Scores' && (
            <p>
              Quick scores are separate from formal LMS grades. Enter one percentage per subject per
              term. Leave unassessed scores blank.
            </p>
          )}
          {!pupils.length ? (
            <p>No learners in this class. Use Learners to add the first pupil.</p>
          ) : tab === 'Attendance' && (!isWeekday(day) || day > today()) ? (
            <p role="alert">Select a weekday up to today.</p>
          ) : (
            pupils.map((p) => {
              const k = [p.id, term, tab === 'Attendance' ? day : subject].join('|');
              return (
                <div className="gp-item" key={p.id}>
                  {tab === 'Learners' ? (
                    <>
                      <input
                        aria-label={'Name for ' + p.admission}
                        value={p.name}
                        onChange={(e) =>
                          change({
                            ...draft,
                            pupils: draft.pupils.map((x) =>
                              x.id === p.id ? { ...x, name: e.target.value } : x,
                            ),
                          })
                        }
                      />
                      <input
                        aria-label={'Admission for ' + p.name}
                        value={p.admission}
                        onChange={(e) =>
                          change({
                            ...draft,
                            pupils: draft.pupils.map((x) =>
                              x.id === p.id ? { ...x, admission: e.target.value } : x,
                            ),
                          })
                        }
                      />
                      <select
                        aria-label={'Class for ' + p.name}
                        value={p.room}
                        onChange={(e) =>
                          change({
                            ...draft,
                            pupils: draft.pupils.map((x) =>
                              x.id === p.id ? { ...x, room: e.target.value } : x,
                            ),
                          })
                        }
                      >
                        {options(classes)}
                      </select>
                    </>
                  ) : (
                    <>
                      <strong>
                        {p.name} · {p.admission}
                      </strong>
                      {tab === 'Attendance' ? (
                        <select
                          aria-label={'Attendance for ' + p.name}
                          value={draft.register[k] ?? ''}
                          onChange={(e) => {
                            const register = { ...draft.register };
                            if (e.target.value)
                              register[k] = e.target.value as (typeof statuses)[number];
                            else delete register[k];
                            change({ ...draft, register });
                          }}
                        >
                          <option value="">Unmarked</option>
                          {options(statuses)}
                        </select>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          aria-label={'Score for ' + p.name}
                          value={draft.marks[k] ?? ''}
                          onChange={(e) => {
                            const marks = { ...draft.marks };
                            if (e.target.value) marks[k] = Number(e.target.value);
                            else delete marks[k];
                            change({ ...draft, marks });
                          }}
                        />
                      )}
                    </>
                  )}
                </div>
              );
            })
          )}
        </>
      )}
    </section>
  );
}
