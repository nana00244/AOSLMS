import { useState } from 'react';
import { flushSync } from 'react-dom';
import { CheckCircle2, Download, Printer, FileSpreadsheet, AlertTriangle } from 'lucide-react';
import { Button } from '../components/ui';
import { download } from '../store';
import type { Area, Context } from './types';
import { packages, type Pack, type report } from './sections';
import { Table } from './Forms';
import { csvText } from './export';
import { PrintPackage, saveBook } from './History';
import type { Snapshot } from './cloud';
import { reportStatus } from './snapshot';

function filename(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}
export function Review({
  result,
  pack,
  choose,
  context,
  go,
  canArchive,
  archive,
}: {
  result: ReturnType<typeof report>;
  pack: Pack;
  choose: (p: Pack) => void;
  context: Omit<Context, 'status' | 'generated'>;
  go: (a: Area) => void;
  canArchive: boolean;
  archive: (snapshot: Omit<Snapshot, 'revision'>, reviewed: boolean) => Promise<void>;
}) {
  const [approved, setApproved] = useState<typeof result>();
  const [selected, select] = useState('');
  const [printing, print] = useState<Context>();
  const [saving, busy] = useState(false);
  const [error, fail] = useState('');
  const { issues, sheets, errors } = result;
  const checked = approved === result && !errors;
  const current =
    sheets.find((s) => s.name === selected) ??
    sheets.find((s) => s.name === 'Census summary') ??
    sheets[1];
  function output(kind: 'excel' | 'csv' | 'print' | 'archive') {
    fail('');
    const status = reportStatus(checked, errors);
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
      if (canArchive && !saving) {
        busy(true);
        void archive({ context: ctx, pack, sheets }, checked)
          .catch(() => {
            fail(
              'History save was not confirmed. Check your connection and refresh school data before retrying.',
            );
          })
          .finally(() => busy(false));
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
          <Button disabled={!canArchive || saving} onClick={() => output('archive')}>
            {saving ? 'Saving report…' : 'Save to history'}
          </Button>
          <Button disabled={saving} onClick={() => output('excel')}>
            <FileSpreadsheet size={17} />
            {checked ? 'Download reviewed workbook' : 'Download draft workbook'}
          </Button>
          <Button variant="secondary" disabled={saving} onClick={() => output('print')}>
            <Printer size={16} />
            Print package
          </Button>
        </div>
        <small>
          {canArchive
            ? 'Saving, downloading or printing stores this complete package in school history. Identical copies are saved once.'
            : 'Local exports only. Reconnect and resolve pending school saves or conflicts to archive this report.'}
        </small>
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
          <Button variant="secondary" disabled={saving} onClick={() => output('csv')}>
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
      {printing && <PrintPackage sheets={sheets} context={printing} />}
    </>
  );
}
