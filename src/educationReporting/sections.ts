import type { State } from '../data.ts';
import { assignedClassIdsForTeacher } from '../services/teacherService.ts';
import { quantity, staffFields, validDay, type Inputs } from './inputs.ts';
import type { Area, Issue, Results, Sheet } from './types.ts';

export const packages = {
  'Census & EMIS': ['School', 'Enrolment', 'Staff', 'Textbooks', 'Infrastructure'],
  'All reports': [
    'School',
    'Enrolment',
    'Staff',
    'Textbooks',
    'Infrastructure',
    'Attendance',
    'Academics',
    'Improvement',
  ],
  Enrolment: ['Enrolment'],
  'Teacher statistics': ['Staff'],
  Inventories: ['Textbooks', 'Infrastructure'],
  Attendance: ['Attendance'],
  'Academic performance': ['Academics'],
  'School improvement': ['Improvement'],
} satisfies Record<string, Area[]>;
export type Pack = keyof typeof packages;
const sum = (values: (number | null)[]) =>
  values.some((n) => n === null) ? null : values.reduce<number>((a, n) => a + n!, 0);
const rate = (a: number, b: number | null) => (b ? Math.round((a * 100) / b) / 100 : null);
const staffKeys = Object.keys(staffFields) as (keyof Inputs['staff'])[];
const normalize = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');

export function sections(state: State, d: Inputs, m: Results) {
  const issues: Issue[] = [...m.issues];
  const problem = (area: Area, message: string, severity: Issue['severity'] = 'error') =>
    issues.push({ area, message, severity });
  for (const [key, value] of Object.entries({
    region: d.region,
    district: d.district,
    ownership: d.ownership,
    'school level': d.level,
    'EMIS school code': d.code,
  })) {
    if (!value.trim()) problem('School', 'Enter the ' + key + ' from the school register.');
  }
  if (d.code.trim() && !/^[A-Za-z0-9][A-Za-z0-9 ./_-]*$/.test(d.code.trim()))
    problem('School', 'Check the school code. Use letters, digits, spaces or common separators.');
  if (!d.circuit.trim() || !d.locality.trim())
    problem('School', 'Confirm the circuit and locality with the district office.', 'warning');
  const missingIdentity = !state.settings.name.trim() || !state.settings.year.trim();
  if (missingIdentity) problem('School', 'Complete the school name and academic year in Settings.');
  if (m.attendanceRate === null)
    problem('Attendance', 'Select a term and period with recorded attendance before review.');
  if (m.academicMean === null)
    problem('Academics', 'At least one complete subject result is needed before review.');
  const accounts = new Map(
    state.users.filter((u) => u.active && u.role === 'Teacher').map((u) => [u.id, u]),
  );
  const assignments = [...accounts.values()].map((u) => assignedClassIdsForTeacher(state, u));
  const counts = staffKeys.map((k) => quantity(d.staff[k]));
  const [tf, tm, of, om, sf, sm] = counts;
  const trained = sum([tf, tm]),
    teachers = sum([tf, tm, of, om]),
    nonTeaching = sum([sf, sm]);
  if (counts.includes(null))
    problem(
      'Staff',
      'Complete all six staff counts with whole numbers. Enter 0 only for a confirmed zero.',
    );
  if (teachers !== null && teachers !== accounts.size)
    problem(
      'Staff',
      'Staff register and active teacher account totals differ. Check the headcount against the register.',
      'warning',
    );
  if (teachers === 0 && m.total)
    problem(
      'Staff',
      'There are enrolled learners but zero teachers. Verify this count.',
      'warning',
    );
  const staff: Sheet[] = [
    {
      name: 'Staff register',
      note: 'Entered from the staff register. Count each person once by primary role. Other teachers are those outside the trained category. Blank means unknown.',
      headers: ['Staff group', 'Women', 'Men', 'Total'],
      rows: [
        ['Trained teachers', tf, tm, trained],
        ['Other teachers', of, om, sum([of, om])],
        ['Teaching total', sum([tf, of]), sum([tm, om]), teachers],
        ['Non-teaching', sf, sm, nonTeaching],
        ['All staff', sum([tf, of, sf]), sum([tm, om, sm]), sum(counts)],
      ],
    },
    {
      name: 'Teacher accounts',
      note: 'Current active AOS teacher logins, for reconciliation only. One account may cover several classes. These are not payroll or staff register totals.',
      headers: ['Measure', 'Count'],
      rows: [
        ['Unique teacher accounts', accounts.size],
        ['Assigned to at least one class', assignments.filter((a) => a.length).length],
        ['No assigned class', assignments.filter((a) => !a.length).length],
        ...state.classes.map((c) => [c, assignments.filter((a) => a.includes(c)).length]),
      ],
    },
  ];
  const seen = new Set<string>();
  if (!d.books.length && !d.noBooks)
    problem(
      'Textbooks',
      'Enter stock by class and title, or confirm that the school has no textbooks.',
    );
  if (d.noBooks && d.books.length)
    problem('Textbooks', 'Remove the zero-stock confirmation or remove the stock rows.');
  const bookRows = d.books.map((b, i) => {
    const key = [b.classId, normalize(b.subject), normalize(b.title)].join('|');
    const usable = quantity(b.usable),
      damaged = quantity(b.damaged);
    const enrolled = Object.hasOwn(m.byClass, b.classId) ? m.byClass[b.classId] : null;
    if (
      !state.classes.includes(b.classId) ||
      !b.subject.trim() ||
      !b.title.trim() ||
      usable === null ||
      damaged === null
    )
      problem(
        'Textbooks',
        'Complete textbook row ' +
          (i + 1) +
          ' with a current class, subject, title and whole counts.',
      );
    if (seen.has(key))
      problem(
        'Textbooks',
        'Combine duplicate class, subject and title on textbook row ' + (i + 1) + '.',
      );
    seen.add(key);
    const gap = usable === null || enrolled === null ? null : Math.max(0, enrolled - usable);
    return [
      b.classId,
      b.subject.trim(),
      b.title.trim(),
      usable,
      damaged,
      sum([usable, damaged]),
      enrolled,
      gap,
    ];
  });
  const books = issues.some((i) => i.area === 'Textbooks' && i.severity === 'error')
    ? null
    : sum(d.books.map((b) => quantity(b.usable)));
  const textbook: Sheet = {
    name: 'Textbooks',
    note: 'Count each copy once. The planning gap assumes one usable copy per enrolled learner for each listed title. This is a school planning assumption.',
    headers: [
      'Class',
      'Subject',
      'Title or edition',
      'Usable',
      'Unusable',
      'Total',
      'Learners',
      'Planning gap',
    ],
    rows: bookRows,
  };
  if (d.noBooks && !d.books.length)
    textbook.rows.push(['School', 'All', 'Confirmed no stock', 0, 0, 0, m.total, null]);
  if (!d.assets.some((a) => a.item === 'Classrooms'))
    problem('Infrastructure', 'Include the classroom count, even if it is zero.');
  const assets = d.assets.map((a, i) => {
    const u = quantity(a.usable),
      damaged = quantity(a.damaged);
    if (u === null || damaged === null)
      problem('Infrastructure', 'Enter whole counts for facility row ' + (i + 1) + '.');
    if (d.assets.findIndex((b) => b.item === a.item) !== i)
      problem('Infrastructure', 'Combine duplicate entries for ' + a.item + '.');
    return [a.item, u, damaged, sum([u, damaged])];
  });
  const classrooms = issues.some((i) => i.area === 'Infrastructure')
    ? null
    : quantity(d.assets.find((a) => a.item === 'Classrooms')!.usable);
  if (classrooms === 0 && m.total)
    problem(
      'Infrastructure',
      'No usable classrooms recorded. Check temporary or shared space.',
      'warning',
    );
  const infrastructure: Sheet = {
    name: 'Infrastructure',
    note: 'Physical stock check. Count functional and out-of-service units separately. Omitted categories have not been counted. Accessible seats may overlap other toilet categories.',
    headers: ['Facility or unit', 'Functional', 'Out of service', 'Total'],
    rows: assets,
  };
  const baselines: Record<Inputs['actions'][number]['measure'], number | null> = {
    'Attendance rate (%)': m.attendanceRate,
    'Mean subject score (%)': m.academicMean,
    'Usable textbooks (copies)': books,
    'Usable classrooms (rooms)': classrooms,
    'Active enrolment (learners)': m.total,
  };
  if (!d.actions.length)
    problem('Improvement', 'Add at least one measurable action to the school improvement plan.');
  const actions = d.actions.map((a, i) => {
    const percent = a.measure.includes('%');
    const target = percent
      ? /^\d{1,3}(\.\d{1,2})?$/.test(a.target) && +a.target <= 100
        ? +a.target
        : null
      : quantity(a.target);
    const cost = /^\d{1,9}(\.\d{1,2})?$/.test(a.cost) ? +a.cost : null;
    const base = baselines[a.measure];
    if (base === null)
      problem(
        'Improvement',
        'No reliable baseline for action ' +
          (i + 1) +
          '. Check the source figures or choose another indicator.',
      );
    if (!a.owner.trim() || !a.action.trim() || !validDay(a.due) || cost === null || target === null)
      problem(
        'Improvement',
        'Complete action ' +
          (i + 1) +
          ' with a valid target, action, responsible role, date and budget.',
      );
    if (a.due < d.asOf && a.status !== 'Completed' && validDay(a.due))
      problem('Improvement', 'Action ' + (i + 1) + ' is overdue at the reference date.', 'warning');
    return [a.measure, base, target, a.action.trim(), a.owner.trim(), a.due, cost, a.status];
  });
  const improvement: Sheet = {
    name: 'Improvement plan',
    note: 'School-defined targets. Baselines recalculate from this report. Attendance uses recorded marks, and performance uses complete subject scores. Budget is in Ghana cedis.',
    headers: [
      'Indicator',
      'Baseline',
      'Target',
      'Action',
      'Responsible role',
      'Due',
      'Budget (GHS)',
      'Progress',
    ],
    rows: actions,
  };
  const school: Sheet = {
    name: 'School profile',
    note: 'School-provided details for Annual School Census and EMIS preparation. Compare fields with the current questionnaire. This file does not submit a return.',
    headers: ['Field', 'Value'],
    rows: [
      ['EMIS school code', d.code.trim()],
      ['Region', d.region],
      ['District', d.district.trim()],
      ['Circuit', d.circuit.trim()],
      ['Locality', d.locality.trim()],
      ['Ownership', d.ownership],
      ['School level / type', d.level.trim()],
    ],
  };
  const summary: Sheet = {
    name: 'Census summary',
    note: 'Current active roster filtered by enrolment date. Verify against the census-day register. Ratios have no value when the denominator is zero or unknown.',
    headers: ['Measure', 'Value', 'Source'],
    rows: [
      ['Active learners', m.total, 'AOS roster'],
      ['Teachers', teachers, 'Staff register'],
      ['Trained teachers', trained, 'Staff register'],
      ['Non-teaching staff', nonTeaching, 'Staff register'],
      ['Learners per teacher', rate(m.total, teachers), 'Calculated'],
      ['Usable textbooks', books, 'School inventory'],
      ['Functional classrooms', classrooms, 'School inventory'],
      ['Learners per functional classroom', rate(m.total, classrooms), 'Calculated'],
    ],
  };
  const groups: Record<Area, Sheet[]> = {
    School: [school, summary],
    Enrolment: m.enrolment,
    Staff: staff,
    Textbooks: [textbook],
    Infrastructure: [infrastructure],
    Attendance: m.attendance,
    Academics: m.academics,
    Improvement: [improvement],
  };
  return { groups, issues, baselines, teachers, books, classrooms, missingIdentity };
}

export function report(
  selection: Pack,
  results: ReturnType<typeof sections>,
  d: Inputs,
  syncIssue: string,
  revision?: number,
) {
  const areas: Area[] = packages[selection];
  const needed = new Set(areas);
  if (areas.includes('Textbooks') || areas.includes('Attendance') || areas.includes('Academics'))
    needed.add('Enrolment');
  if (areas.includes('Improvement')) {
    for (const a of d.actions) {
      if (a.measure.includes('Attendance')) needed.add('Attendance');
      if (a.measure.includes('subject')) needed.add('Academics');
      if (a.measure.includes('textbooks')) needed.add('Textbooks');
      if (a.measure.includes('classrooms')) needed.add('Infrastructure');
    }
    if (
      [...needed].some((a) => ['Attendance', 'Academics', 'Textbooks'].includes(a)) ||
      d.actions.some((a) => a.measure.includes('enrolment'))
    )
      needed.add('Enrolment');
  }
  const issues = results.issues.filter((i) => needed.has(i.area));
  if (results.missingIdentity && !needed.has('School'))
    issues.unshift({
      area: 'School',
      severity: 'error',
      message: 'Complete the school name and academic year in Settings.',
    });
  if (syncIssue) issues.unshift({ area: 'School', severity: 'error', message: syncIssue });
  const review: Sheet = {
    name: 'Review checks',
    headers: ['Area', 'Level', 'Check'],
    note: 'Review all warnings and compare totals with school registers. Blank cells represent unknown or inapplicable figures. This is an AOS preparation file.',
    rows: issues.length
      ? issues.map((i) => [i.area, i.severity, i.message])
      : [
          [
            'All',
            'Checked',
            'No automated checks outstanding. Manual reconciliation is still required.',
          ],
        ],
  };
  const cover: Sheet = {
    name: 'Report details',
    note: 'AOS school working file. Check this report against current district and Ministry instructions before any manual submission. No government integration.',
    headers: ['Item', 'Detail'],
    rows: [
      ['Report', selection],
      ['Workspace revision', revision ?? null],
      [
        'Roster basis',
        'Current active learners, excluding known enrolments after the reference date. Class and status changes are not reconstructed historically.',
      ],
      ['Attendance from', needed.has('Attendance') ? d.from : null],
      ['Term results', 'Current recorded marks for the selected term, not historical snapshots.'],
      ['Staff and stock', 'Manual counts require physical verification.'],
      ['EMIS portal', 'https://home.moegh.com/'],
    ],
  };
  return {
    attendanceFrom: needed.has('Attendance') ? d.from : undefined,
    sheets: [cover, ...areas.flatMap((k) => results.groups[k]), review],
    issues,
    errors: issues.filter((i) => i.severity === 'error').length,
  };
}
