import { useState } from 'react';
import { Button } from '../components/ui';
import { aggregate } from './model';
import { papers } from './bank';
import { Print } from './Reports';

const interests = [
  [
    'Health and science',
    'Explore General Science. Ask about Biology, Chemistry and laboratory access.',
    'Explore laboratory support or food processing. Ask about practical training and certification.',
  ],
  [
    'Building and technology',
    'Explore technical subjects, Physics or Computing. Check maths requirements.',
    'Compare electrical installation, building construction and computer hardware. Visit the workshops.',
  ],
  [
    'Business and services',
    'Explore Business, Economics or accounting. Ask about opportunities to run a school enterprise.',
    'Compare hospitality, catering and office skills. Ask about placements with local employers.',
  ],
  [
    'Arts and communication',
    'Explore Visual Arts, languages or General Arts. Ask about studios and portfolios.',
    'Compare fashion design, graphic design and textile production. Check material costs.',
  ],
  [
    'Agriculture and environment',
    'Explore Agricultural Science. Ask about fieldwork and farm facilities.',
    'Compare crop production and agricultural machinery. Ask about farm attachments.',
  ],
];
export function Pathways() {
  const [grades, change] = useState<Record<string, number>>({});
  const [interest, choose] = useState(0);
  const [choices, update] = useState<string[]>([]);
  const scenario = aggregate(grades);
  return (
    <div className="bc-stack">
      <section className="bc-card bc-stack">
        <div className="bc-row">
          <h2>SHS and TVET explorer</h2>
          <Print />
        </div>
        <label>
          What interests you?
          <select value={interest} onChange={(e) => choose(Number(e.target.value))}>
            {interests.map(([name], i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <div className="bc-cols">
          <div className="bc-hint">
            <b>Senior high school</b>
            <p>{interests[interest][1]}</p>
          </div>
          <div className="bc-hint">
            <b>Technical and vocational education</b>
            <p>{interests[interest][2]}</p>
          </div>
        </div>
        <h3>Compare your choices</h3>
        <ol>
          <li>
            Ask your JHS for this year’s selection register. Verify the school code, programme,
            eligibility and available accommodation. These subject examples vary by school.
          </li>
          <li>
            With your guardian, compare travel time, accessibility, tools, costs and an alternative
            you would attend.
          </li>
          <li>
            Rank your preferences. Confirm the current categories, choice rules and dates with your
            school. Check the official record together before the deadline.
          </li>
        </ol>
        <div className="bc-row">
          <a href="https://www.cssps.gov.gh/" rel="noreferrer" target="_blank">
            Official CSSPS portal ↗
          </a>
          <a href="https://gtvets.gov.gh/" target="_blank" rel="noreferrer">
            Ghana TVET Service ↗
          </a>
        </div>
        <form
          className="bc-stack bc-hide"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const choice = ['school', 'programme', 'travel']
              .map((k) => String(f.get(k)).trim())
              .join(' · ');
            if (!choices.includes(choice)) update([...choices, choice]);
            e.currentTarget.reset();
          }}
        >
          <div className="bc-cols">
            <label>
              School and code
              <input name="school" maxLength={120} required />
            </label>
            <label>
              Programme
              <input name="programme" maxLength={120} required />
            </label>
          </div>
          <label>
            Day or boarding, travel and costs
            <input name="travel" maxLength={200} required />
          </label>
          <Button variant="secondary">Add to shortlist</Button>
        </form>
        {choices.map((c, i) => (
          <div key={c} className="bc-row bc-line">
            <b>
              {i + 1}. {c}
            </b>
            <div>
              {i > 0 && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    const list = choices.slice();
                    list.splice(i, 1);
                    list.splice(i - 1, 0, c);
                    update(list);
                  }}
                >
                  Move up
                </Button>
              )}
              <Button variant="ghost" onClick={() => update(choices.filter((s) => s !== c))}>
                Remove
              </Button>
            </div>
          </div>
        ))}
        <small>
          Print before leaving. This planning sheet is temporary and does not submit school choices.
        </small>
      </section>
      <section className="bc-card bc-stack">
        <h2>Aggregate simulator</h2>
        <p>
          Enter assumed grades from 1 to 9. This example adds Mathematics, English Language,
          Science, Social Studies and your two lowest other grades. Use grades, not percentages.
        </p>
        <div className="bc-cols">
          {papers.map(({ subject }) => (
            <label key={subject}>
              {subject}
              <select
                value={grades[subject] || ''}
                onChange={(e) => change({ ...grades, [subject]: Number(e.target.value) })}
              >
                <option value="">Choose grade</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="bc-hint" aria-live="polite">
          {scenario ? (
            <>
              <h3>Simulated aggregate · {scenario.total}</h3>
              <p>{scenario.chosen.map((name) => name + ' ' + grades[name]).join(' · ')}</p>
            </>
          ) : (
            <b>Enter all four core grades and at least two others.</b>
          )}
        </div>
        <small>
          This illustration does not calculate WAEC grades, include school-based assessment, apply
          current placement rules or predict admission. CSSPS considers programme choices and
          vacancies.
        </small>
      </section>
    </div>
  );
}
