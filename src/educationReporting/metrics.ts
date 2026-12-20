import { classOnDate } from '../registerRoster.ts';
import { classSubjects, studentGrades, type State, type Student } from '../data.ts';
import { isWeekday } from '../schoolDays.ts';
import type { Issue, Results, Scope, Sheet } from './types.ts';

const percent = (value: number, total: number) =>
  total ? Math.round((value * 10000) / total) / 100 : null;
const mean = (sum: number, total: number) => (total ? Math.round((sum * 100) / total) / 100 : null);
function date(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function ageOn(dob: string, asOf: string) {
  return (
    Number(asOf.slice(0, 4)) - Number(dob.slice(0, 4)) - (asOf.slice(5) < dob.slice(5) ? 1 : 0)
  );
}
type SexCounts = [male: number, female: number, unknown: number];
function sexIndex(gender: string) {
  switch (gender?.trim().toLowerCase()) {
    case 'male':
    case 'm':
      return 0;
    case 'female':
    case 'f':
      return 1;
    default:
      return 2;
  }
}
type Roster = Map<string, Student[]>;
function enrolment(state: State, scope: Scope, issues: Issue[]) {
  const roster: Roster = new Map();
  const ids = new Map<string, number>();
  const excluded = { inactive: 0, graduated: 0, after: 0, invalid: 0 };
  let badClass = 0,
    badId = 0,
    badAge = 0,
    badDate = 0,
    missingAge = 0,
    missingDate = 0;
  for (const c of state.classes) {
    if (!c?.trim() || roster.has(c)) {
      badClass++;
      continue;
    }
    roster.set(c, []);
  }
  for (const s of state.students) ids.set(s.id, (ids.get(s.id) ?? 0) + 1);
  for (const s of state.students) {
    if (!s.id?.trim() || s.id.includes('|') || ids.get(s.id) !== 1) {
      badId++;
      excluded.invalid++;
      continue;
    }
    if (s.status === 'Inactive') {
      excluded.inactive++;
      continue;
    }
    if (s.status === 'Graduated') {
      excluded.graduated++;
      continue;
    }
    const members = roster.get(s.classId);
    if (!members || s.status !== 'Active') {
      excluded.invalid++;
      continue;
    }
    if (!s.enrolled) missingDate++;
    else if (!date(s.enrolled)) {
      badDate++;
      excluded.invalid++;
      continue;
    } else if (s.enrolled > scope.asOf) {
      excluded.after++;
      continue;
    }
    members.push(s);
  }
  const classes: Sheet = {
    name: 'Enrolment',
    note: 'Active learners in their current class at the cut-off, including missing admission dates. This cannot reconstruct transfers or earlier status changes.',
    headers: [
      'Class',
      'Male',
      'Female',
      'Unknown sex',
      'Enrolled',
      'Female % of all',
      'Unknown age',
      'Admission date missing',
    ],
    rows: [],
  };
  const ages: Sheet = {
    name: 'Age by class',
    note: 'Completed years at the cut-off. Unknown includes missing or invalid birth dates. Only observed ages are shown.',
    headers: ['Class', 'Age in years', 'Male', 'Female', 'Unknown sex', 'Enrolled'],
    rows: [],
  };
  const totals: SexCounts = [0, 0, 0];
  let total = 0;
  for (const [c, members] of roster) {
    const counts: SexCounts = [0, 0, 0];
    const ageCounts = new Map<number, SexCounts>();
    let unknown = 0,
      noEntry = 0;
    for (const s of members) {
      const sex = sexIndex(s.gender);
      counts[sex]++;
      totals[sex]++;
      if (!s.enrolled) noEntry++;
      let age = -1;
      if (!s.dob) missingAge++;
      else if (!date(s.dob) || s.dob > scope.asOf || (s.enrolled && s.dob > s.enrolled)) badAge++;
      else age = ageOn(s.dob, scope.asOf);
      if (age === -1) unknown++;
      const row: SexCounts = ageCounts.get(age) ?? [0, 0, 0];
      row[sex]++;
      ageCounts.set(age, row);
    }
    for (const [age, counts] of [...ageCounts].sort(([a], [b]) => a - b)) {
      ages.rows.push([c, age < 0 ? 'Unknown' : age, ...counts, counts[0] + counts[1] + counts[2]]);
    }
    total += members.length;
    classes.rows.push([
      c,
      ...counts,
      members.length,
      percent(counts[1], members.length),
      unknown,
      noEntry,
    ]);
  }
  classes.rows.push([
    'School total',
    ...totals,
    total,
    percent(totals[1], total),
    missingAge + badAge,
    missingDate,
  ]);
  const audit: Sheet = {
    name: 'Roster reconciliation',
    note: 'Each source row appears once. Invalid rows are excluded from the enrolment, attendance and academic calculations.',
    headers: ['Roster group', 'Records'],
    rows: [
      ['Included', total],
      ['Inactive', excluded.inactive],
      ['Graduated', excluded.graduated],
      ['Admitted after cut-off', excluded.after],
      ['Invalid or duplicate records', excluded.invalid],
      ['Source roster total', state.students.length],
    ],
  };
  const report = (message: string, severity: Issue['severity'] = 'warning') =>
    issues.push({ area: 'Enrolment', severity, message });
  if (badClass)
    report(badClass + ' class entries are blank or repeated. Check the class list.', 'error');
  if (badId)
    report(
      badId +
        ' records have a missing, invalid or repeated learner identifier. All conflicting records were excluded.',
      'error',
    );
  const unassigned = excluded.invalid - badId - badDate;
  if (unassigned)
    report(unassigned + ' records have an unknown class or status and were excluded.', 'error');
  if (badDate)
    report(badDate + ' invalid admission dates. Correct them to include these learners.', 'error');
  if (badAge)
    report(
      badAge +
        ' birth dates are invalid or later than admission or the cut-off. Ages are shown as unknown.',
      'error',
    );
  if (missingDate)
    report(
      missingDate +
        ' admission dates missing. These learners are included from the start of the reporting period.',
    );
  if (missingAge) report(missingAge + ' birth dates missing. Verify the unknown age count.');
  if (totals[2])
    report(totals[2] + ' missing or unrecognised sex entries. Verify the unknown count.');
  if (!total) report('No active learners meet the cut-off. Confirm the date and roster.');
  return { roster, total, sheets: [classes, ages, audit] };
}

// Count only actual register marks. Weekdays without any marks might be school closures.
function attendance(state: State, scope: Scope, roster: Roster, issues: Issue[]) {
  const marked = new Set<string>();
  const days = new Map<string, Set<string>>();
  const marks = new Map<string, Record<string, number>>();
  const eligible = new Map<string, Student>();
  for (const [c, members] of roster) {
    days.set(c, new Set());
    marks.set(c, { Present: 0, Late: 0, Absent: 0, Excused: 0 });
    for (const s of members) eligible.set(s.id, s);
  }
  let invalid = 0,
    weekend = 0,
    early = 0;
  for (const [key, status] of Object.entries(state.attendance)) {
    const [day, term, id, ...extra] = key.split('|');
    if (term !== String(scope.term)) continue;
    if (!date(day) || !id || extra.length) {
      invalid++;
      continue;
    }
    if (day < scope.from || day > scope.asOf) continue;
    const s = eligible.get(id);
    if (!s) continue;
    if (!isWeekday(day)) {
      weekend++;
      continue;
    }
    if (s.enrolled && day < s.enrolled) {
      early++;
      continue;
    }
    const room = classOnDate(s, day);
    const row = marks.get(room);
    if (!row) {
      invalid++;
      continue;
    }
    if (!Object.hasOwn(row, status)) {
      invalid++;
      continue;
    }
    row[status]++;
    marked.add(id);
    days.get(room)!.add(day);
  }
  const note =
    'Term ' +
    scope.term +
    ' · ' +
    scope.from +
    ' to ' +
    scope.asOf +
    '. Present and late divided by all recorded weekday statuses, including excused. Unmarked days are excluded. Check possible closures against the school calendar.';
  const sheet: Sheet = {
    name: 'Attendance',
    note,
    headers: [
      'Class',
      'Present',
      'Late',
      'Absent',
      'Excused',
      'Recorded',
      'Attendance %',
      'Unmarked on register days',
    ],
    rows: [],
  };
  const coverage: Sheet = {
    name: 'Register coverage',
    note: 'A register day has one or more valid marks in that class. Weekdays start with the first eligible admission in the period. Missing days can include holidays. Transfers take effect on the recorded transfer date.',
    headers: [
      'Class',
      'Eligible weekdays',
      'Register days',
      'Weekdays without register',
      'Expected marks on register days',
      'Missing marks',
    ],
    rows: [],
  };
  const all = { Present: 0, Late: 0, Absent: 0, Excused: 0, total: 0, missed: 0, emptyDays: 0 };
  const add = (c: string, row: Record<string, number>, missed: number) => {
    const { Present, Late, Absent, Excused } = row;
    const n = Present + Late + Absent + Excused;
    sheet.rows.push([c, Present, Late, Absent, Excused, n, percent(Present + Late, n), missed]);
    return n;
  };
  for (const c of roster.keys()) {
    const members = [...eligible.values()].filter(
      (s) => s.classId === c || s.classHistory?.some((move) => move.from === c),
    );
    const row = marks.get(c)!;
    const dates = days.get(c)!;
    const first = members.reduce((min, s) => {
      const admission = s.enrolled || scope.from;
      return admission < min ? admission : min;
    }, scope.asOf);
    const start = first < scope.from ? scope.from : first;
    const inClass = (day: string, s: Student) =>
      (!s.enrolled || s.enrolled <= day) && classOnDate(s, day) === c;
    let weekdays = members.length ? weekdayCount(start, scope.asOf) : 0;
    if (members.some((s) => s.classHistory?.length)) {
      weekdays = 0;
      for (let stamp = Date.parse(start); stamp <= Date.parse(scope.asOf); stamp += 86400000) {
        const day = new Date(stamp).toISOString().slice(0, 10);
        if (isWeekday(day) && members.some((s) => inClass(day, s))) weekdays++;
      }
    }
    let expected = 0;
    for (const d of dates) for (const s of members) if (inClass(d, s)) expected++;
    const missing = expected - row.Present - row.Late - row.Absent - row.Excused;
    all.total += add(c, row, missing);
    all.missed += missing;
    all.emptyDays += weekdays - dates.size;
    for (const k of ['Present', 'Late', 'Absent', 'Excused'] as const) all[k] += row[k];
    coverage.rows.push([c, weekdays, dates.size, weekdays - dates.size, expected, missing]);
  }
  add('School total', all, all.missed);
  const report = (message: string) =>
    issues.push({ area: 'Attendance', severity: 'warning', message });
  if (invalid)
    report(
      invalid + ' malformed term register entries excluded. Check dates and attendance statuses.',
    );
  if (weekend) report(weekend + ' weekend marks excluded.');
  if (early) report(early + ' marks before admission excluded.');
  if (all.missed)
    report(all.missed + ' missing marks on recorded class days. No absence was inferred.');
  if (!all.total) report('No valid register entries in this period. Attendance is unavailable.');
  else if (all.emptyDays)
    report(
      all.emptyDays +
        ' class weekdays have no register. Check holidays, closures and missing registers.',
    );
  return {
    sheets: [sheet, coverage],
    rate: percent(all.Present + all.Late, all.total),
    marked: marked.size,
    attended: all.Present + all.Late,
    recorded: all.total,
  };
}
function weekdayCount(from: string, to: string) {
  if (!date(from) || !date(to) || from > to) return 0;
  const length = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  const start = new Date(from).getUTCDay();
  let result = Math.floor(length / 7) * 5;
  for (let i = 0; i < length % 7; i++) if ((start + i) % 7 !== 0 && (start + i) % 7 !== 6) result++;
  return result;
}

function academics(state: State, scope: Scope, roster: Roster, issues: Issue[]) {
  const assessed = new Set<string>();
  const verified = new Set(state.verified);
  const classes: Sheet = {
    name: 'Academic performance',
    note:
      'Term ' +
      scope.term +
      ' gradebook for the selected roster. Means weight complete subject results equally, including unverified results. Grades have no historical cut-off. Verification counts refer to reports.',
    headers: [
      'Class',
      'Learners',
      'Verified reports',
      'Complete results',
      'Incomplete results',
      'Mean /100',
    ],
    rows: [],
  };
  const subjects: Sheet = {
    name: 'Subject performance',
    note: 'Complete results require both school-based assessment (SBA) and exam. The gradebook can assign zero for missing coursework when classmates have marks. Blank averages mean no complete results.',
    headers: [
      'Class',
      'Subject',
      'Complete',
      'Incomplete',
      'Mean SBA /50',
      'Mean exam /50',
      'Mean /100',
    ],
    rows: [],
  };
  let total = 0,
    complete = 0,
    missing = 0,
    certified = 0,
    count = 0,
    invalid = 0;
  for (const [c, members] of roster) {
    const scores = new Map(classSubjects(c).map((s) => [s, { sba: 0, exam: 0, n: 0 }]));
    // Limit the gradebook's repeated coursework scans to this class. Preserve its
    // full peer set for SBA scaling even when aggregating a smaller census cohort.
    const assignments = state.assignments.filter((a) => a.classId === c);
    const ids = new Set(assignments.map((a) => a.id));
    const selected = {
      ...state,
      settings: { ...state.settings, term: scope.term },
      students: state.students.filter((s) => s.classId === c),
      assignments,
      submissions: state.submissions.filter((s) => ids.has(s.assignmentId)),
    };
    let checked = 0;
    for (const s of members) {
      if (verified.has(s.id + '|' + scope.term)) checked++;
      for (const g of studentGrades(selected, s)) {
        if ([g.sba, g.exam].some((v) => !Number.isFinite(v) || v < 0 || v > 50)) {
          invalid++;
          continue;
        }
        if (!g.complete) continue;
        assessed.add(s.id);
        const row = scores.get(g.subject)!;
        row.sba += g.sba;
        row.exam += g.exam;
        row.n++;
      }
    }
    let sum = 0,
      n = 0;
    for (const [subject, row] of scores) {
      subjects.rows.push([
        c,
        subject,
        row.n,
        members.length - row.n,
        mean(row.sba, row.n),
        mean(row.exam, row.n),
        mean(row.sba + row.exam, row.n),
      ]);
      sum += row.sba + row.exam;
      n += row.n;
    }
    const partial = members.length * scores.size - n;
    classes.rows.push([c, members.length, checked, n, partial, mean(sum, n)]);
    total += sum;
    complete += n;
    missing += partial;
    certified += checked;
    count += members.length;
  }
  classes.rows.push(['School total', count, certified, complete, missing, mean(total, complete)]);
  if (invalid)
    issues.push({
      area: 'Academics',
      severity: 'error',
      message: invalid + ' results excluded because marks were outside the 0–50 component scale.',
    });
  if (missing)
    issues.push({
      area: 'Academics',
      severity: 'warning',
      message:
        missing + ' incomplete subject results omitted from averages. Check unentered components.',
    });
  if (certified < count)
    issues.push({
      area: 'Academics',
      severity: 'warning',
      message: `${count - certified} reports are unverified. Complete subject results still contribute to the mean.`,
    });
  return {
    sheets: [classes, subjects],
    average: mean(total, complete),
    assessed: assessed.size,
    complete,
    points: total,
  };
}

export function metrics(state: State, scope: Scope): Results {
  const issues: Issue[] = [];
  const { roster, total, sheets } = enrolment(state, scope, issues);
  const register = attendance(state, scope, roster, issues);
  const grades = academics(state, scope, roster, issues);
  return {
    enrolment: sheets,
    attendance: register.sheets,
    academics: grades.sheets,
    issues,
    total,
    byClass: Object.fromEntries([...roster].map(([c, members]) => [c, members.length])),
    attendanceRate: register.rate,
    academicMean: grades.average,
    coverage: {
      marked: register.marked,
      attended: register.attended,
      recorded: register.recorded,
      assessed: grades.assessed,
      complete: grades.complete,
      points: grades.points,
    },
  };
}
