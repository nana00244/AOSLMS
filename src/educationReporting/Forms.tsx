import { Plus, Trash2 } from 'lucide-react';
import { Button } from '../components/ui';
import { today } from '../data';
import {
  facilities,
  regions,
  indicators,
  stages,
  staffFields,
  quantity,
  type Inputs,
} from './inputs';
import type { sections } from './sections';
import type { Sheet } from './types';
type Props = { d: Inputs; patch: (next: Partial<Inputs>) => void };
export function Table({ sheet }: { sheet: Sheet }) {
  return (
    <div className="gh-stack">
      <p>{sheet.note}</p>
      <div className="gh-scroll" role="region" aria-label={sheet.name} tabIndex={0}>
        <table>
          <thead>
            <tr>
              {sheet.headers.map((h, i) => (
                <th key={i} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j} className={typeof cell === 'number' ? 'gh-num' : ''}>
                    {cell === null || cell === '' ? '—' : cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!sheet.rows.length && <p>No entries for this section.</p>}
      </div>
    </div>
  );
}

export function Profile({ d, patch }: Props) {
  return (
    <section className="gh-card gh-stack">
      <div>
        <h2>School details</h2>
        <p>
          Use the current school register. These fields support census and EMIS preparation.
          Standalone reports use the school name and reporting period.
        </p>
      </div>
      <div className="gh-fields">
        <label>
          EMIS school code
          <input value={d.code} maxLength={40} onChange={(e) => patch({ code: e.target.value })} />
        </label>
        <label>
          Region
          <select
            value={d.region}
            onChange={(e) => patch({ region: e.target.value as Inputs['region'] })}
          >
            <option value="">Select region</option>
            {regions.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label>
          District
          <input
            maxLength={180}
            value={d.district}
            onChange={(e) => patch({ district: e.target.value })}
          />
        </label>
        <label>
          School level or type
          <input
            value={d.level}
            placeholder="e.g. Primary and JHS"
            maxLength={180}
            onChange={(e) => patch({ level: e.target.value })}
          />
        </label>
        <label>
          Ownership
          <select
            value={d.ownership}
            onChange={(e) => patch({ ownership: e.target.value as Inputs['ownership'] })}
          >
            <option value="">Select ownership</option>
            <option>Public</option>
            <option>Private</option>
            <option>Other</option>
          </select>
        </label>
        <label>
          Circuit
          <input
            value={d.circuit}
            maxLength={180}
            onChange={(e) => patch({ circuit: e.target.value })}
          />
        </label>
        <label>
          Locality
          <input
            value={d.locality}
            maxLength={180}
            onChange={(e) => patch({ locality: e.target.value })}
          />
        </label>
      </div>
    </section>
  );
}
function Count({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <input
        inputMode="numeric"
        value={value}
        maxLength={7}
        aria-invalid={!!value && quantity(value) === null}
        placeholder="Not counted"
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
export function Staff({ d, patch, accounts }: { accounts: Sheet } & Props) {
  return (
    <>
      <section className="gh-card gh-stack">
        <div>
          <h2>Staff headcount</h2>
          <p>
            Use the staff register for the reference date. Count each person once. Split teachers by
            training status, then add non-teaching staff separately. Enter 0 for a verified zero.
          </p>
        </div>
        <div className="gh-fields">
          {(Object.keys(staffFields) as (keyof Inputs['staff'])[]).map((k) => (
            <Count
              key={k}
              label={staffFields[k]}
              value={d.staff[k]}
              change={(value) => patch({ staff: { ...d.staff, [k]: value } })}
            />
          ))}
        </div>
      </section>
      <section className="gh-card gh-stack">
        <h2>Cross-check teacher accounts</h2>
        <Table sheet={accounts} />
      </section>
    </>
  );
}
function Remove({ label, remove }: { label: string; remove: () => void }) {
  return (
    <Button
      variant="ghost"
      aria-label={'Remove ' + label}
      onClick={() => {
        if (confirm('Remove ' + label + ' from this working file?')) remove();
      }}
    >
      <Trash2 size={15} />
      Remove
    </Button>
  );
}
export function Inventory({ d, patch, classes }: { classes: string[] } & Props) {
  const item = facilities.find((f) => !d.assets.some((a) => a.item === f));
  return (
    <>
      <section className="gh-card gh-stack">
        <div className="gh-row">
          <h2>Textbook inventory</h2>
          <Button
            variant="secondary"
            disabled={d.noBooks || d.books.length >= 500}
            onClick={() =>
              patch({
                books: [
                  ...d.books,
                  { classId: classes[0] ?? '', subject: '', title: '', usable: '', damaged: '' },
                ],
              })
            }
          >
            <Plus size={16} />
            Add textbook
          </Button>
        </div>
        <p>
          Count each copy once. The workbook estimates gaps for each title against class enrolment.
          Leave unknown quantities blank.
        </p>
        {!d.books.length && (
          <label className="gh-tick">
            <input
              type="checkbox"
              checked={d.noBooks}
              onChange={(e) => patch({ noBooks: e.target.checked })}
            />
            I checked the inventory and there are no textbooks.
          </label>
        )}
        {d.books.map((b, i) => {
          const edit = (part: Partial<typeof b>) =>
            patch({ books: d.books.map((old, j) => (j === i ? { ...old, ...part } : old)) });
          return (
            <div className="gh-line gh-fields" key={i}>
              <label>
                Class
                <select value={b.classId} onChange={(e) => edit({ classId: e.target.value })}>
                  {!classes.includes(b.classId) && (
                    <option value={b.classId}>Choose current class</option>
                  )}
                  {classes.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Subject
                <input
                  maxLength={180}
                  value={b.subject}
                  onChange={(e) => edit({ subject: e.target.value })}
                />
              </label>
              <label>
                Title or edition
                <input
                  maxLength={180}
                  value={b.title}
                  onChange={(e) => edit({ title: e.target.value })}
                />
              </label>
              <Count label="Usable copies" value={b.usable} change={(usable) => edit({ usable })} />
              <Count
                label="Unusable copies"
                value={b.damaged}
                change={(damaged) => edit({ damaged })}
              />
              <Remove
                label={'textbook ' + (i + 1)}
                remove={() => patch({ books: d.books.filter((_, j) => j !== i) })}
              />
            </div>
          );
        })}
      </section>
      <section className="gh-card gh-stack">
        <div className="gh-row">
          <h2>Infrastructure inventory</h2>
          <Button
            variant="secondary"
            disabled={!item}
            onClick={() =>
              item && patch({ assets: [...d.assets, { item, usable: '', damaged: '' }] })
            }
          >
            <Plus size={16} />
            Add facility
          </Button>
        </div>
        <p>
          Record classrooms and add facilities you have counted. Missing categories stay unreported.
          Accessible seats may also appear under boys’ or girls’ toilets.
        </p>
        {d.assets.map((a, i) => {
          const edit = (part: Partial<typeof a>) =>
            patch({ assets: d.assets.map((old, j) => (j === i ? { ...old, ...part } : old)) });
          return (
            <div className="gh-line gh-fields" key={i}>
              <label>
                Facility
                <select
                  value={a.item}
                  onChange={(e) => edit({ item: e.target.value as typeof a.item })}
                >
                  {facilities.map((f) => (
                    <option key={f} disabled={d.assets.some((v, j) => j !== i && v.item === f)}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>
              <Count
                label="Functional units"
                value={a.usable}
                change={(usable) => edit({ usable })}
              />
              <Count
                label="Out of service"
                value={a.damaged}
                change={(damaged) => edit({ damaged })}
              />
              <Remove
                label={'facility ' + (i + 1)}
                remove={() => patch({ assets: d.assets.filter((_, j) => j !== i) })}
              />
            </div>
          );
        })}
      </section>
    </>
  );
}
export function Improvement({
  d,
  patch,
  baselines,
}: { baselines: ReturnType<typeof sections>['baselines'] } & Props) {
  return (
    <section className="gh-card gh-stack">
      <div className="gh-row">
        <h2>School improvement plan</h2>
        <Button
          variant="secondary"
          disabled={d.actions.length >= 100}
          onClick={() =>
            patch({
              actions: [
                ...d.actions,
                {
                  measure: indicators.find((k) => baselines[k] !== null) ?? indicators[0],
                  action: '',
                  owner: '',
                  target: '',
                  cost: '',
                  due: '',
                  status: 'Planned',
                },
              ],
            })
          }
        >
          <Plus size={16} />
          Add action
        </Button>
      </div>
      <p>
        Choose a measure to start from the current figures. Baselines change with the reporting
        period, inputs and school records. Use a role in place of a person’s name.
      </p>
      {d.actions.map((a, i) => {
        const edit = (part: Partial<typeof a>) =>
          patch({ actions: d.actions.map((old, j) => (j === i ? { ...old, ...part } : old)) });
        return (
          <div className="gh-line gh-stack" key={i}>
            <div className="gh-row">
              <h3>Action {i + 1}</h3>
              <Remove
                label={'action ' + (i + 1)}
                remove={() => patch({ actions: d.actions.filter((_, j) => j !== i) })}
              />
            </div>
            <div className="gh-fields">
              <label>
                Indicator
                <select
                  value={a.measure}
                  onChange={(e) => edit({ measure: e.target.value as typeof a.measure })}
                >
                  {indicators.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label>
                Baseline<output>{baselines[a.measure] ?? 'Source figures needed'}</output>
              </label>
              <label>
                Target
                <input
                  maxLength={12}
                  inputMode="decimal"
                  value={a.target}
                  onChange={(e) => edit({ target: e.target.value })}
                />
              </label>
            </div>
            <label>
              Planned action
              <textarea
                rows={2}
                maxLength={500}
                value={a.action}
                onChange={(e) => edit({ action: e.target.value })}
              />
            </label>
            <div className="gh-fields">
              <label>
                Responsible role
                <input
                  maxLength={180}
                  value={a.owner}
                  onChange={(e) => edit({ owner: e.target.value })}
                />
              </label>
              <label>
                Due date
                <input type="date" value={a.due} onChange={(e) => edit({ due: e.target.value })} />
              </label>
              <label>
                Budget (GHS)
                <input
                  inputMode="decimal"
                  maxLength={12}
                  value={a.cost}
                  onChange={(e) => edit({ cost: e.target.value })}
                />
              </label>
              <label>
                Progress
                <select
                  value={a.status}
                  onChange={(e) => edit({ status: e.target.value as typeof a.status })}
                >
                  {stages.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        );
      })}
    </section>
  );
}
export function Period({ d, patch }: Props) {
  return (
    <div className="gh-fields">
      <label>
        Academic term
        <select value={d.term} onChange={(e) => patch({ term: Number(e.target.value) })}>
          {[1, 2, 3].map((n) => (
            <option value={n} key={n}>
              Term {n}
            </option>
          ))}
        </select>
      </label>
      <label>
        Attendance from
        <input
          type="date"
          max={d.asOf || today()}
          value={d.from}
          onChange={(e) => patch({ from: e.target.value })}
        />
      </label>
      <label>
        Reference date
        <input
          type="date"
          max={today()}
          value={d.asOf}
          onChange={(e) => patch({ asOf: e.target.value })}
        />
      </label>
    </div>
  );
}
