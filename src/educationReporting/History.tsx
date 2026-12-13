import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { ArrowLeft, Download, FileSpreadsheet, Printer, RefreshCw } from 'lucide-react';
import { Button } from '../components/ui';
import { download } from '../store';
import type { Snapshot, HistoryItem } from './cloud';
import type { Context, Sheet } from './types';
import { Table } from './Forms';
import { csvText, workbook } from './export';

export function saveBook(name: string, sheets: Sheet[], ctx: Context) {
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

export function PrintPackage({ sheets, context }: { sheets: Sheet[]; context: Context }) {
  return createPortal(
    <div className="gh-print">
      {sheets.map((sheet) => (
        <section key={sheet.name}>
          <h1>{sheet.name}</h1>
          <b>
            {context.school} · {context.year} · Term {context.term}
            {context.attendanceFrom && ' · Attendance from ' + context.attendanceFrom}
          </b>
          <p>
            {context.status} · As of {context.asOf} · {context.generated}
          </p>
          <Table sheet={sheet} />
        </section>
      ))}
    </div>,
    document.body,
  );
}

// Preserve the original figures, review status and timestamp across every export.
function SavedReport({ snapshot, item }: { snapshot: Snapshot; item: HistoryItem }) {
  const { sheets, context, pack } = snapshot;
  const [selected, select] = useState('');
  const [printing, print] = useState(false);
  const [error, fail] = useState('');
  const current =
    sheets.find((s) => s.name === selected) ??
    sheets.find((s) => s.name === 'Census summary') ??
    sheets[1] ??
    sheets[0];

  function output(kind: 'excel' | 'csv' | 'print') {
    fail('');
    const name = [
      'aos',
      kind === 'csv' ? current.name : pack,
      'term',
      context.term,
      context.asOf,
      item.id.slice(0, 8),
      item.reviewed ? 'reviewed' : 'draft',
    ]
      .join('-')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    try {
      if (kind === 'excel') saveBook(name, sheets, context);
      if (kind === 'csv')
        download(name + '.csv', csvText(current, context), 'text/csv;charset=utf-8');
      if (kind === 'print') {
        flushSync(() => print(true));
        try {
          window.print();
        } finally {
          print(false);
        }
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not prepare this export.');
    }
  }

  return (
    <>
      <div className="gh-callout">
        <h3>
          {pack} · {context.year} · Term {context.term}
        </h3>
        <p>
          {context.school} · As of {context.asOf}
        </p>
        <p>{context.status}</p>
        <p>
          Generated {context.generated} · Workspace revision {snapshot.revision}
        </p>
        <small>
          This copy is read-only. Changes to current school records leave these figures unchanged.
        </small>
      </div>
      <div className="gh-actions">
        <Button onClick={() => output('excel')}>
          <FileSpreadsheet size={17} />
          Download saved workbook
        </Button>
        <Button variant="secondary" onClick={() => output('print')}>
          <Printer size={16} />
          Print package
        </Button>
      </div>
      <div className="gh-row">
        <label>
          Saved worksheet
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
      {error && <div role="alert">{error}</div>}
      <Table sheet={current} />
      {printing && <PrintPackage sheets={sheets} context={context} />}
    </>
  );
}

type Props = {
  list: (offset: number) => Promise<HistoryItem[]>;
  load: (id: string) => Promise<Snapshot>;
  online: boolean;
};
const pageSize = 20;
const savedAt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Accra',
  dateStyle: 'medium',
  timeStyle: 'medium',
});

export function History({ list, load, online }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [offset, page] = useState(0);
  const [attempt, retry] = useState(0);
  const [rows, setRows] = useState<HistoryItem[]>([]);
  const [item, select] = useState<HistoryItem>();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, fail] = useState('');
  const [loading, busy] = useState(false);
  const fetchList = useEffectEvent(list);
  const fetchCopy = useEffectEvent(load);

  useEffect(() => {
    if (!online || snapshot) return;
    let active = true;
    async function read() {
      busy(true);
      fail('');
      try {
        if (item) {
          const data = await fetchCopy(item.id);
          if (
            !data.sheets.length ||
            data.pack !== item.pack ||
            data.context.year !== item.year ||
            data.context.term !== item.term ||
            data.context.asOf !== item.asOf
          )
            throw new Error('The saved report does not match its history entry.');
          if (active) setSnapshot(data);
        } else {
          const data = await fetchList(offset);
          if (active) setRows(data);
        }
      } catch {
        if (active)
          fail(item ? 'Could not open this saved report.' : 'Could not load report history.');
      } finally {
        if (active) busy(false);
      }
    }
    void read();
    return () => {
      active = false;
    };
  }, [offset, attempt, online, item, snapshot]);

  function show(next?: HistoryItem, start = offset) {
    select(next);
    setSnapshot(undefined);
    fail('');
    if (start !== offset) setRows([]);
    page(start);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'center' });
    });
  }

  return (
    <section className="gh-card gh-stack" aria-labelledby="gh-history">
      <div className="gh-row">
        <h2 id="gh-history" tabIndex={-1} ref={heading}>
          Report history
        </h2>
        {item ? (
          <Button variant="secondary" onClick={() => show()}>
            <ArrowLeft size={16} />
            Back to history
          </Button>
        ) : (
          <Button
            variant="secondary"
            disabled={!online || loading}
            onClick={() => {
              show(undefined, 0);
              retry((v) => v + 1);
            }}
          >
            <RefreshCw size={16} />
            Refresh history
          </Button>
        )}
      </div>
      {!online && (
        <p role="status">
          {snapshot
            ? 'Offline. You can still export this open report.'
            : 'Reconnect to browse saved reports.'}
        </p>
      )}
      {online && loading && (
        <p role="status">{item ? 'Opening saved report…' : 'Loading report history…'}</p>
      )}
      {online && error && (
        <div className="gh-row" role="alert">
          {error}
          <Button variant="secondary" onClick={() => retry((v) => v + 1)}>
            Try again
          </Button>
        </div>
      )}
      {item ? (
        snapshot && <SavedReport snapshot={snapshot} item={item} />
      ) : (
        <>
          <p>Saved reports from all academic years, newest first. Times are shown in Ghana time.</p>
          {!loading && online && !error && !rows.length && (
            <p role="status">
              {offset
                ? 'There are no older reports.'
                : 'No saved reports yet. Save a package from Review & export to see it here.'}
            </p>
          )}
          {rows.length > 0 && (
            <div role="list">
              {rows.map((r, i) => (
                <div key={r.id} role="listitem" className="gh-line gh-row">
                  <div id={'gh-entry-' + i}>
                    <h3>
                      {r.pack} · {r.reviewed ? 'Reviewed' : 'Draft'}
                    </h3>
                    <p>
                      {r.year} · Term {r.term} · As of {r.asOf}
                    </p>
                    <small>
                      Saved{' '}
                      <time dateTime={r.createdAt}>{savedAt.format(new Date(r.createdAt))}</time>
                    </small>
                  </div>
                  <Button
                    variant="secondary"
                    disabled={!online || loading}
                    aria-describedby={'gh-entry-' + i}
                    onClick={() => show(r)}
                  >
                    Open report
                  </Button>
                </div>
              ))}
            </div>
          )}
          {(offset > 0 || rows.length === pageSize) && (
            <div className="gh-row">
              <Button
                variant="secondary"
                disabled={!online || loading || !offset}
                onClick={() => show(undefined, offset - pageSize)}
              >
                Newer reports
              </Button>
              <b>Page {offset / pageSize + 1}</b>
              <Button
                variant="secondary"
                disabled={!online || loading || rows.length < pageSize}
                onClick={() => show(undefined, offset + pageSize)}
              >
                Older reports
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
