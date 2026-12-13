import { useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { CheckCircle2, Download, Printer, FileSpreadsheet, AlertTriangle } from 'lucide-react';
import { Button } from '../components/ui';
import { download } from '../store';
import type { Area, Context, Sheet } from './types';
import { packages, type Pack, type report } from './sections';
import { Table } from './Forms';
import { workbook, csvText } from './export';

function filename(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}
function saveBook(name: string, sheets: Sheet[], ctx: Context) {
  const file = new Blob([workbook(sheets, ctx)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name + '.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
export function Review({
  result,
  pack,
  choose,
  context,
  go,
}: {
  result: ReturnType<typeof report>;
  pack: Pack;
  choose: (p: Pack) => void;
  context: Omit<Context, 'status' | 'generated'>;
  go: (a: Area) => void;
}) {
  const [approved, setApproved] = useState<typeof result>();
  const [selected, select] = useState('');
  const [printing, print] = useState<Context>();
  const [error, fail] = useState('');
  const { issues, sheets, errors } = result;
  const checked = approved === result && !errors;
  const current =
    sheets.find((s) => s.name === selected) ??
    sheets.find((s) => s.name === 'Census summary') ??
    sheets[1];
  function output(kind: 'excel' | 'csv' | 'print') {
    fail('');
    const status = checked
      ? 'Reviewed by school · For preparation only'
      : 'DRAFT · Not reviewed · ' + errors + ' blocking checks';
    const ctx = {
      ...context,
      attendanceFrom: result.attendanceFrom,
      status,
      generated: new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC',
    };
    const name =
      'aos-' +
      filename(kind === 'csv' ? current.name : pack) +
      '-term-' +
      context.term +
      '-' +
      context.asOf +
      '-' +
      (checked ? 'reviewed' : 'draft');
    try {
      if (kind === 'excel') saveBook(name, sheets, ctx);
      if (kind === 'csv') download(name + '.csv', csvText(current, ctx), 'text/csv;charset=utf-8');
      if (kind === 'print') {
        flushSync(() => print(ctx));
        try {
          window.print();
        } finally {
          print(undefined);
        }
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not prepare this export.');
    }
  }
  return (
    <>
      <section className="gh-card gh-stack">
        <div className="gh-row">
          <div>
            <h2>Review and export</h2>
            <p>
              {sheets.length} worksheets · {errors} blocking checks · {issues.length - errors}{' '}
              warnings
            </p>
          </div>
          <label>
            Report package
            <select
              value={pack}
              onChange={(e) => {
                select('');
                choose(e.target.value as Pack);
              }}
            >
              {Object.keys(packages).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        </div>
        {issues.length ? (
          <details open className="gh-checks">
            <summary>
              <AlertTriangle size={16} /> Review checks ({issues.length})
            </summary>
            <div>
              {issues.map((i, index) => (
                <div className="gh-line gh-row" key={index}>
                  <span>
                    <strong data-level={i.severity}>
                      {i.severity === 'error' ? 'Required' : 'Check'} · {i.area}
                    </strong>
                    <br />
                    {i.message}
                  </span>
                  <Button variant="ghost" onClick={() => go(i.area)}>
                    View {i.area.toLowerCase()}
                  </Button>
                </div>
              ))}
            </div>
          </details>
        ) : (
          <p>
            <CheckCircle2 size={17} /> Automated checks passed. Reconcile these figures with the
            school registers.
          </p>
        )}
        <div className="gh-callout">
          <label className="gh-tick">
            <input
              type="checkbox"
              disabled={!!errors}
              checked={checked}
              onChange={(e) => setApproved(e.target.checked ? result : undefined)}
            />
            I checked the figures, warnings and reporting period against school records.
          </label>
          <p>
            {errors
              ? 'Resolve the required checks to mark this package as reviewed. You can download a labelled draft.'
              : checked
                ? 'Reviewed for school use. Changes require another review.'
                : 'Review is required to remove the draft label.'}
          </p>
        </div>
        <div className="gh-actions">
          <Button onClick={() => output('excel')}>
            <FileSpreadsheet size={17} />
            {checked ? 'Download reviewed workbook' : 'Download draft workbook'}
          </Button>
          <Button variant="secondary" onClick={() => output('print')}>
            <Printer size={16} />
            Print package
          </Button>
        </div>
        {error && <div role="alert">{error}</div>}
        <small>
          School preparation only. AOS does not submit to the government. Compare the workbook with
          the current{' '}
          <a target="_blank" rel="noreferrer" href="https://home.moegh.com/index.php">
            Ministry of Education EMIS guidance ↗
          </a>
          . Keep exports secure, especially small class counts.
        </small>
      </section>
      <section className="gh-card gh-stack">
        <div className="gh-row">
          <label>
            Preview worksheet
            <select value={current.name} onChange={(e) => select(e.target.value)}>
              {sheets.map((s) => (
                <option key={s.name}>{s.name}</option>
              ))}
            </select>
          </label>
          <Button variant="secondary" onClick={() => output('csv')}>
            <Download size={16} />
            Download sheet CSV
          </Button>
        </div>
        <Table sheet={current} />
        <small>
          Blank or inapplicable values appear as a dash. The CSV contains this sheet and its
          reporting details. The workbook includes every sheet and all checks.
        </small>
      </section>
      {printing &&
        createPortal(
          <div className="gh-print">
            {sheets.map((sheet) => (
              <section key={sheet.name}>
                <h1>{sheet.name}</h1>
                <b>
                  {printing.school} · {printing.year} · Term {printing.term}
                  {printing.attendanceFrom && ' · Attendance from ' + printing.attendanceFrom}
                </b>
                <p>
                  {printing.status} · As of {printing.asOf} · {printing.generated}
                </p>
                <Table sheet={sheet} />
              </section>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
