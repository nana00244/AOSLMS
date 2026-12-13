import { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  History as HistoryIcon,
  Building2,
  ChartNoAxesCombined,
  Download,
  FileCheck2,
  School,
  Users,
  Upload,
  ChevronRight,
} from 'lucide-react';
import { Button, PageHeader } from '../components/ui';
import { download, useStore } from '../store';
import {
  emptyInputs,
  periodIssue,
  resume,
  serialize,
  type Inputs,
} from '../educationReporting/inputs';
import { metrics } from '../educationReporting/metrics';
import { report, sections, type Pack } from '../educationReporting/sections';
import type { Area } from '../educationReporting/types';
import { Period, Profile, Staff, Inventory, Improvement, Table } from '../educationReporting/Forms';
import { Review } from '../educationReporting/Review';
import { reportingApi } from '../educationReporting/cloud';
import { History } from '../educationReporting/History';
import { useReportingDraft } from '../educationReporting/useReportingDraft';
import { SyncBar } from '../educationReporting/SyncBar';
import { YearInputs } from '../educationReporting/YearInputs';
import '../educationReporting/reporting.css';

const tabs = [
  ['School & period', School],
  ['Staff', Users],
  ['Inventory', BookOpen],
  ['Improvement', ChartNoAxesCombined],
  ['Review & export', FileCheck2],
  ['History', HistoryIcon],
] as const;
const areas: Record<Area, number> = {
  School: 0,
  Staff: 1,
  Textbooks: 2,
  Infrastructure: 2,
  Improvement: 3,
  Enrolment: 0,
  Attendance: 0,
  Academics: 0,
};

export default function EducationReporting() {
  const { user, data } = useStore();
  if (!user?.active || user.role !== 'Administrator')
    return <p>School administrator access required.</p>;
  const key = JSON.stringify([user.id, data.settings.year]);
  return <Workspace key={key} owner={user.id} />;
}
function Workspace({ owner }: { owner: string }) {
  const { data, workspaceRevision, pendingCount, connected, storageError, notify } = useStore();
  const { name: school, year } = data.settings;
  const api = useMemo(() => reportingApi(owner, year), [owner, year]);
  const cloud = useReportingDraft(owner, data, connected, api);
  const {
    draft: { inputs: d },
    set,
  } = cloud;
  const [error, fail] = useState('');
  const [tab, select] = useState(0);
  const [pack, choose] = useState<Pack>('Census & EMIS');
  const input = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const { term, from, asOf } = d;
  const patch = (part: Partial<Inputs>) => set({ ...d, ...part });
  function go(i: number) {
    select(i);
    fail('');
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }));
  }
  function review(p: Pack) {
    choose(p);
    go(4);
  }
  function save() {
    try {
      download(
        'aos-report-inputs-' + year.replace(/[^0-9]/g, '') + '.json',
        serialize(data.settings, d),
        'application/json',
      );
    } catch {
      fail('Check the school details and input lengths before saving.');
    }
  }
  async function restore(file: File) {
    try {
      if (file.size > 2000000) throw Error('This draft file is too large.');
      const next = resume(data.settings, await file.text());
      if (
        !confirm(
          'Replace the shared reporting inputs for this school year? Reports will be recalculated from the current school records.',
        )
      )
        return;
      set(next);
      go(0);
      notify('Reporting inputs restored. Review the new figures before exporting.');
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not open the selected file.');
    }
  }
  const invalid = periodIssue(d);
  const figures = useMemo(
    () => (invalid ? null : metrics(data, { term, from, asOf })),
    [data, term, from, asOf, invalid],
  );
  const analysis = useMemo(() => figures && sections(data, d, figures), [data, d, figures]);
  const sync = !connected
    ? 'Reconnect and refresh school records before reviewing.'
    : pendingCount || storageError
      ? 'Resolve pending school saves before reviewing.'
      : '';
  const result = useMemo(
    () => analysis && report(pack, analysis, d, sync, workspaceRevision),
    [analysis, d, pack, sync, workspaceRevision],
  );
  const currentIssues = analysis?.issues.filter((i) => areas[i.area] === tab) ?? [];
  const format = (n: number | null) => (n === null ? '—' : n + '%');
  return (
    <div className="gh gh-stack" ref={top}>
      <PageHeader
        title="Ghana reporting"
        description={'Annual School Census and EMIS preparation · ' + school + ' · ' + year}
        actions={
          <>
            <Button variant="secondary" onClick={save}>
              <Download size={16} />
              Save inputs
            </Button>
            <Button variant="secondary" onClick={() => input.current?.click()}>
              <Upload size={16} />
              Open inputs
            </Button>
            <input
              type="file"
              hidden
              ref={input}
              accept=".json,application/json"
              aria-label="Open reporting file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void restore(f);
              }}
            />
          </>
        }
      />
      {tab !== 5 && (
        <SyncBar
          cloud={cloud}
          online={connected}
          identity={data.settings}
          reset={() => {
            if (
              confirm(
                'Clear the shared inputs and inventory for ' +
                  year +
                  ' for all administrators? Saved historical reports and school records will remain.',
              )
            ) {
              set(emptyInputs(data));
              go(0);
            }
          }}
        />
      )}
      {error && <div role="alert">{error}</div>}
      <nav className="gh-tabs" aria-label="Reporting sections">
        {tabs.map(([label, Icon], i) => (
          <button key={label} aria-pressed={tab === i} onClick={() => go(i)}>
            <Icon size={16} />
            {label}
          </button>
        ))}
      </nav>
      {tab === 5 ? (
        <>
          <History list={api.list} load={api.load} online={connected} />
          <YearInputs
            identity={data.settings}
            read={api.read}
            online={connected && cloud.loaded && !cloud.conflict}
            copy={({ books, noBooks, assets }) => {
              patch({ books, noBooks, assets });
              go(2);
            }}
          />
        </>
      ) : tab === 0 || invalid ? (
        <section className="gh-card gh-stack">
          <div>
            <h2>Reporting period</h2>
            <p>
              The reference date sets the age and admission cut-off and ends the attendance range.
              AOS uses current classes and active status, and the selected term’s recorded results.
            </p>
          </div>
          <Period d={d} patch={patch} />
          {invalid && <p role="alert">{invalid}</p>}
        </section>
      ) : (
        <div className="gh-row">
          <b>
            Term {term} · {from} to {asOf}
          </b>
          <Button variant="ghost" onClick={() => go(0)}>
            Change period
          </Button>
        </div>
      )}
      {tab !== 5 && figures && analysis && result && (
        <>
          {tab === 0 && (
            <>
              <div className="gh-stats">
                {(
                  [
                    ['Enrolment', 'Active learners', figures.total],
                    ['Teacher statistics', 'Teachers on register', analysis.teachers ?? '—'],
                    ['Attendance', 'Recorded attendance', format(figures.attendanceRate)],
                    ['Academic performance', 'Mean subject score', format(figures.academicMean)],
                  ] as const
                ).map(([p, label, value]) => (
                  <button key={p} onClick={() => review(p)}>
                    <span>{label}</span>
                    <b>{value}</b>
                    <ChevronRight size={18} />
                  </button>
                ))}
              </div>
              <div className="gh-row gh-callout">
                <div>
                  <h2>
                    <Building2 size={19} /> Annual School Census
                  </h2>
                  <p>Combine enrolment, staff, textbooks and facilities into a school workbook.</p>
                </div>
                <Button onClick={() => review('Census & EMIS')}>Preview census workbook</Button>
              </div>
              <Profile d={d} patch={patch} />
              {(['Enrolment', 'Attendance', 'Academics'] as const).map((area, i) => (
                <details key={area} className="gh-card">
                  <summary>
                    {area === 'Academics' ? 'Academic performance' : area} ·{' '}
                    {analysis.groups[area].length} sheets
                  </summary>
                  <div className="gh-stack">
                    {analysis.groups[area].map((sheet) => (
                      <div key={sheet.name} className="gh-stack">
                        <h3>{sheet.name}</h3>
                        <Table sheet={sheet} />
                      </div>
                    ))}
                    <Button
                      variant="secondary"
                      onClick={() =>
                        review((['Enrolment', 'Attendance', 'Academic performance'] as const)[i])
                      }
                    >
                      Review {area.toLowerCase()} export
                    </Button>
                  </div>
                </details>
              ))}
            </>
          )}
          {tab === 1 && <Staff d={d} patch={patch} accounts={analysis.groups.Staff[1]} />}
          {tab === 2 && <Inventory d={d} patch={patch} classes={data.classes} />}
          {tab === 3 && <Improvement d={d} patch={patch} baselines={analysis.baselines} />}
          {tab === 4 && (
            <Review
              result={result}
              pack={pack}
              choose={choose}
              context={{ school, year, term, asOf }}
              go={(area) => go(areas[area])}
              canArchive={
                !sync && cloud.loaded && !cloud.conflict && workspaceRevision !== undefined
              }
              archive={async (snapshot, reviewed) => {
                if (workspaceRevision === undefined) throw Error('Workspace unavailable');
                try {
                  await api.archive({ ...snapshot, revision: workspaceRevision }, d, reviewed);
                } catch (e) {
                  notify('Report save unconfirmed. Check History, refresh records and retry.');
                  throw e;
                }
                notify('Report saved in History.');
              }}
            />
          )}
          {tab !== 4 && (
            <>
              {!!currentIssues.length && (
                <section className="gh-card">
                  <h3>Items to check</h3>
                  <ul>
                    {currentIssues.map((i, j) => (
                      <li key={j}>
                        <strong data-level={i.severity}>{i.area}</strong> · {i.message}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <div className="gh-row">
                <Button
                  variant="secondary"
                  onClick={() =>
                    review(
                      (
                        [
                          'Census & EMIS',
                          'Teacher statistics',
                          'Inventories',
                          'School improvement',
                        ] as const
                      )[tab],
                    )
                  }
                >
                  Review this export
                </Button>
                <Button onClick={() => (tab === 3 ? review('All reports') : go(tab + 1))}>
                  Next · {tabs[tab + 1][0]}
                  <ChevronRight size={16} />
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
