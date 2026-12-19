import { useMemo, useState } from 'react';
import { classOnDate, registerRoster } from '../registerRoster';
import { termRegister } from '../attendanceSummary';
import { isWeekday, schoolDaysInMonth, previousSchoolDay } from '../schoolDays';
import { AttendanceImport } from '../components/AttendanceImport';
import {
  CheckCheck,
  Undo2,
  Save,
  Users,
  UserCheck,
  UserX,
  Clock3,
  Check,
  Printer,
} from 'lucide-react';
import { useStore } from '../store';
import { today, standing, type AttendanceStatus } from '../data';
import {
  PageHeader,
  Button,
  Card,
  Stat,
  SearchBox,
  Person,
  Tabs,
  Badge,
  Empty,
} from '../components/ui';
const statuses: AttendanceStatus[] = ['Present', 'Late', 'Absent', 'Excused'];
export function Attendance() {
  const { data, role, update, notify, allowedClasses } = useStore();
  const isAdministrator = role === 'Administrator';
  const [importing, setImporting] = useState(false);
  const [viewTerm, setViewTerm] = useState(data.settings.term);
  const [cls, setCls] = useState(allowedClasses[0]),
    [date, setDate] = useState(() => previousSchoolDay(today())),
    [q, setQ] = useState(''),
    [tab, setTab] = useState('Daily register'),
    [draft, setDraft] = useState<Record<string, AttendanceStatus>>({});
  const [saving, setSaving] = useState(false);
  const register = useMemo(
    () => termRegister(data, viewTerm),
    [data.students, data.formerRegisterStudents, data.attendance, data.settings.year, viewTerm],
  );
  const sessions = register.sessions.get(cls);
  const saved = sessions?.has(date);
  const savedDates = [...(sessions ?? [])].sort().reverse();
  const pupils = registerRoster(data);
  const roster = pupils.filter((s) => classOnDate(s, date) === cls && s.status === 'Active');
  const key = (id: string) => `${date}|${viewTerm}|${id}`;
  const status = (id: string) => draft[key(id)] || data.attendance[key(id)];
  const count = (s: AttendanceStatus) => roster.filter((p) => status(p.id) === s).length;
  const month = date.slice(0, 7);
  const days = schoolDaysInMonth(month);
  const displayed =
    tab === 'Daily register'
      ? roster
      : pupils.filter((s) =>
          days.some(
            (day) =>
              classOnDate(s, day) === cls &&
              (s.status === 'Active' || data.attendance[`${day}|${viewTerm}|${s.id}`]),
          ),
        );
  const shown = displayed.filter((s) => (s.name + s.id).toLowerCase().includes(q.toLowerCase()));
  const dirty = Object.keys(draft).length > 0;
  async function saveRegister(undo: boolean) {
    if (saving || !isWeekday(date) || !allowedClasses.includes(cls)) return;
    if (
      undo &&
      (!saved ||
        !window.confirm(
          `Undo the register for ${cls} on ${date} (Term ${viewTerm})? This removes all marks for this class on this date, including students hidden by search.`,
        ))
    )
      return;
    setSaving(true);
    try {
      const success = await update(
        (d) => {
          const attendance = { ...d.attendance };
          for (const pupil of registerRoster(d)) {
            if (classOnDate(pupil, date) !== cls) continue;
            const id = key(pupil.id);
            if (undo) delete attendance[id];
            else if (draft[id] && pupil.status === 'Active') attendance[id] = draft[id];
          }
          return { ...d, attendance };
        },
        `Attendance ${undo ? 'undone' : 'saved'} for ${cls}, ${date}, Term ${viewTerm}`,
      );
      if (success) {
        setDraft({});
        notify(
          undo
            ? 'Register undone. Report card counts updated.'
            : 'Attendance saved. Report card counts updated.',
        );
      }
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <PageHeader
        eyebrow="EVERY DAY COUNTS"
        title="Attendance register"
        description={`${cls} · Term ${viewTerm} · A good day begins with being here.`}
        actions={
          tab === 'Daily register' ? (
            <>
              <Button
                disabled={saving || !roster.length}
                variant="secondary"
                onClick={() => {
                  if (!isWeekday(date)) return;
                  setDraft((d) => ({
                    ...d,
                    ...Object.fromEntries(
                      roster.map((s) => [key(s.id), 'Present' as AttendanceStatus]),
                    ),
                  }));
                }}
              >
                <CheckCheck size={17} />
                Mark all present
              </Button>
              <Button onClick={() => saveRegister(false)} disabled={!dirty || saving}>
                <Save size={16} />
                Save register{dirty ? ' •' : ''}
              </Button>
            </>
          ) : (
            <Button onClick={() => window.print()}>
              <Printer size={16} />
              Print monthly register
            </Button>
          )
        }
      />
      <Tabs items={['Daily register', 'Monthly audit']} value={tab} onChange={setTab} />
      <div className="filter-bar">
        <Button
          variant="secondary"
          disabled={saving || dirty || !allowedClasses.length}
          onClick={() => setImporting(true)}
        >
          Import attendance CSV
        </Button>
        <Badge tone="blue">
          Term {viewTerm} · {sessions?.size ?? 0} saved{' '}
          {sessions?.size === 1 ? 'session' : 'sessions'}
        </Badge>
        <select
          style={{ minWidth: '11rem' }}
          aria-label="Saved register dates"
          value={saved ? date : ''}
          disabled={dirty || saving || !savedDates.length}
          onChange={(e) => setDate(e.target.value)}
        >
          <option value="" disabled>
            {savedDates.length ? 'Choose a saved date' : 'No saved dates'}
          </option>
          {savedDates.map((day) => (
            <option key={day} value={day}>
              {day} · Saved
            </option>
          ))}
        </select>
        <Button
          variant="danger"
          disabled={!saved || saving || dirty}
          onClick={() => saveRegister(true)}
        >
          <Undo2 size={17} /> Undo register
        </Button>
        <span role="status">
          {saved ? `${cls} · ${date} saved` : `No register saved for ${cls} on ${date}.`}
        </span>
        {dirty && (
          <>
            <span>Save or discard changes before switching registers.</span>
            <Button variant="ghost" disabled={saving} onClick={() => setDraft({})}>
              Discard changes
            </Button>
          </>
        )}
      </div>
      {importing && (
        <AttendanceImport
          onClose={() => setImporting(false)}
          onImported={(classId, importedMonth, term) => {
            setCls(classId);
            setViewTerm(term);
            setDate(schoolDaysInMonth(importedMonth)[0]);
            setTab('Monthly audit');
          }}
        />
      )}
      <div className="stats-grid">
        <Stat label="Students in class" value={roster.length} icon={<Users />} />
        <Stat label="Present" value={count('Present')} icon={<UserCheck />} tone="green" />
        <Stat label="Absent" value={count('Absent')} icon={<UserX />} tone="red" />
        <Stat
          label="Late / excused"
          value={count('Late') + count('Excused')}
          icon={<Clock3 />}
          tone="amber"
        />
      </div>
      <Card>
        <div className="filter-bar">
          <SearchBox value={q} onChange={setQ} placeholder="Search student name or ID..." />
          <select
            disabled={dirty || saving}
            aria-label="Attendance class"
            value={cls}
            onChange={(e) => setCls(e.target.value)}
          >
            {allowedClasses.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <input
            disabled={dirty || saving}
            aria-label="Attendance month"
            type="month"
            value={month}
            onChange={(e) => {
              const dates = schoolDaysInMonth(e.target.value);
              if (dates.length) setDate(dates[0]);
            }}
          />
          <select
            disabled={dirty || saving}
            aria-label="Attendance date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          >
            {days.map((day) => (
              <option key={day} value={day}>
                {new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                  timeZone: 'UTC',
                })}
                {sessions?.has(day) ? ' · Saved' : ''}
              </option>
            ))}
          </select>
          {isAdministrator ? (
            <select
              aria-label="Register term"
              disabled={dirty || saving}
              value={viewTerm}
              onChange={(e) => setViewTerm(Number(e.target.value))}
            >
              {[1, 2, 3].map((term) => (
                <option key={term} value={term}>
                  Term {term}
                </option>
              ))}
            </select>
          ) : (
            <select
              aria-label="Register term"
              value={data.settings.term}
              disabled
              title="Locked to active term set by administrator"
            >
              <option value={data.settings.term}>
                Term {data.settings.term} (Active · Locked)
              </option>
            </select>
          )}
        </div>
        {tab === 'Daily register' ? (
          <div className="attendance-list">
            <div className="attendance-heading">
              <span>STUDENT INFORMATION</span>
              <span>ATTENDANCE STATUS</span>
            </div>
            {shown.map((s) => (
              <div className="attendance-row" key={s.id}>
                <Person name={s.name} sub={s.id} />
                <div
                  className="status-options"
                  role="group"
                  aria-label={`Attendance for ${s.name}`}
                >
                  {statuses.map((st) => (
                    <button
                      disabled={saving}
                      aria-pressed={status(s.id) === st}
                      className={`status-option ${status(s.id) === st ? `selected ${st.toLowerCase()}` : ''}`}
                      key={st}
                      onClick={() => setDraft({ ...draft, [key(s.id)]: st })}
                    >
                      {status(s.id) === st && <Check size={15} />} {st}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {!shown.length && <Empty title="No students found" />}
          </div>
        ) : (
          <div className="print-area table-scroll monthly-register">
            <h2 className="print-only">
              {data.settings.name} · Monthly attendance · {month}
            </h2>
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  {days.map((d) => (
                    <th key={d}>{Number(d.slice(-2))}</th>
                  ))}
                  <th>P / L / A / E</th>
                  <th>Standing</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const values = days.map((d) =>
                    classOnDate(s, d) === cls
                      ? data.attendance[`${d}|${viewTerm}|${s.id}`]
                      : undefined,
                  );
                  const marked = values.filter(Boolean),
                    attended = marked.filter((v) => v === 'Present' || v === 'Late').length;
                  const percent = marked.length ? (attended / marked.length) * 100 : 0;
                  return (
                    <tr key={s.id}>
                      <td>{s.name}</td>
                      {values.map((v, i) => (
                        <td key={i}>
                          <span className={`attendance-letter ${(v || '').toLowerCase()}`}>
                            {v ? v[0] : '–'}
                          </span>
                        </td>
                      ))}
                      <td>
                        {statuses.map((st) => marked.filter((v) => v === st).length).join(' / ')}
                      </td>
                      <td>
                        <Badge tone={percent >= 85 ? 'green' : percent >= 75 ? 'amber' : 'red'}>
                          {marked.length ? standing(percent) : 'Unmarked'}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="print-caption">
              Monday–Friday only. P: Present · L: Late · A: Absent · E: Excused. Standing uses
              marked sessions; Present and Late count as attended.
            </p>
          </div>
        )}
        <div className="table-footer">
          <span>
            {dirty
              ? 'Unsaved changes — save the register to update report cards.'
              : 'Attendance records are up to date.'}
          </span>
          <Badge tone={dirty ? 'amber' : 'green'}>{dirty ? 'Changes pending' : 'Up to date'}</Badge>
        </div>
      </Card>
    </>
  );
}
