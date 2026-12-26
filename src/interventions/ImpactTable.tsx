import { useState } from 'react';
import type { Home } from '../groups/model';
import { rate, type Impact } from './impact';
import './impact.css';
export const ratio = (a: number, b: number) => a + '/' + b + ' · ' + rate(a, b);
export function ImpactTable({
  rows,
  label,
}: {
  rows: { name: string; m: Impact }[];
  label: string;
}) {
  return (
    <div className="impact-scroll" tabIndex={0}>
      <table>
        <caption>{label}</caption>
        <thead>
          <tr>
            {[
              'Scope',
              'Learners',
              'No evidence',
              'Need reteaching',
              'With gaps',
              'Checks / due',
              'Improved / checked',
              'Reached 80% / checked',
              'Retention checks / due',
              'Retained / checked',
              'Family replies / activities',
              'Assessed / taught',
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, m }) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{m.learners}</td>
              <td>{m.missing}</td>
              <td>{m.immediate}</td>
              <td>{m.affected}</td>
              <td>{ratio(m.checked, m.due)}</td>
              <td>{ratio(m.improved, m.checked)}</td>
              <td>{ratio(m.recovered, m.checked)}</td>
              <td>{ratio(m.retentionChecked, m.retentionDue)}</td>
              <td>{ratio(m.retained, m.retentionChecked)}</td>
              <td>{ratio(m.replied, m.home)}</td>
              <td>{ratio(m.assessed, m.taught)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function SchoolComparison({ home }: { home: Home }) {
  const [choice, set] = useState('');
  const schools = home.campuses.filter((c) => c.kind === 'hosted' && c.active);
  const reports = (home.outcomes ?? []).filter((r) => schools.some((c) => c.id === r.school));
  const periods = [...new Set(reports.map((r) => r.year + ' · Term ' + r.term))].sort().reverse();
  const period = periods.includes(choice) ? choice : periods[0];
  const rows = reports
    .filter((r) => r.year + ' · Term ' + r.term === period)
    .map((r) => ({
      name: schools.find((c) => c.id === r.school)!.name + ' · ' + r.published_at.slice(0, 10),
      m: r.metrics,
    }));
  return (
    <details className="impact">
      <summary>Learning improvement across schools</summary>
      <p>
        Only shared, approved summaries from active hosted schools with at least ten learners
        appear. Check cohort size, dates and follow-up coverage before comparing outcomes.
      </p>
      {period && (
        <>
          <label>
            Reporting period{' '}
            <select value={period} onChange={(e) => set(e.target.value)}>
              {periods.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <ImpactTable rows={rows} label={period} />
        </>
      )}
      <p>
        {schools.length - rows.length} of {schools.length} hosted schools without a shared snapshot
        for this period.
      </p>
    </details>
  );
}
