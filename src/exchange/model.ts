import { z } from 'zod';
export const kinds = ['network', 'education', 'emis', 'accounting'] as const;
export type Kind = (typeof kinds)[number];
export const titles: Record<Kind, string> = {
  network: 'School network',
  education: 'Education services',
  emis: 'Census & EMIS',
  accounting: 'Accounting',
};
export const ref = z.string().regex(/^[a-z]{20}$/);
export const origin = z
  .string()
  .regex(/^https:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/)
  .refine((value) => {
    try {
      return new URL(value).origin === value && !value.includes('..');
    } catch {
      return false;
    }
  });
const count = z.number().int().min(0).max(100000000);
export const period = z
  .strictObject({
    year: z.string().trim().min(1).max(80),
    term: z.number().int().min(1).max(3),
    from: z.iso.date(),
    asOf: z.iso.date(),
  })
  .refine((p) => p.from <= p.asOf && Date.parse(p.asOf) - Date.parse(p.from) <= 366 * 86400000);
export type Period = z.infer<typeof period>;
export const school = z.strictObject({
  version: z.literal(1),
  project: ref,
  site: origin,
  school: z.string().trim().min(1).max(150),
  period,
});
export const network = school
  .extend({
    scope: z.literal('network'),
    learners: count.min(10).nullable(),
    attendance: z
      .strictObject({ attended: count, recorded: count.min(10) })
      .refine((a) => a.attended <= a.recorded)
      .nullable(),
    performance: z
      .strictObject({ points: z.number().min(0).max(1e10), results: count.min(10) })
      .refine((a) => a.points <= 100 * a.results)
      .nullable(),
  })
  .refine((r) => r.learners !== null || (!r.attendance && !r.performance));
export const envelope = z.strictObject({
  id: z.uuid(),
  issuedAt: z.iso.datetime({ offset: true }),
  report: network,
});
export type NetworkReport = z.infer<typeof envelope>;
export type Member = { project: string; school_name: string; site: string; active: boolean };
export type Grant = {
  id: string;
  scope: Kind;
  recipient: string;
  issued_at: string;
  expires_at: string;
  revoked_at: string | null;
  last_read: string | null;
  read_count: number;
  issued_by: string;
  revoked_by: string | null;
};
export type Overview = {
  project: string;
  members: Member[];
  reports: NetworkReport[];
  grants: Grant[];
  archives: { id: string; school_year: string; term: number; as_of: string; pack: string }[];
};
export const periodKey = (p: Period) => JSON.stringify([p.year, p.term, p.from, p.asOf]);
export const periodLabel = (p: Period) =>
  p.year + ' · Term ' + p.term + ' · ' + p.from + ' to ' + p.asOf;
export function consolidate(reports: NetworkReport[], members: Member[], key: string) {
  const enabled = new Set(members.filter((m) => m.active).map((m) => m.project));
  const latest = new Map<string, NetworkReport>();
  for (const entry of reports) {
    const r = entry.report;
    if (!enabled.has(r.project) || periodKey(r.period) !== key) continue;
    const prior = latest.get(r.project);
    if (!prior || Date.parse(prior.issuedAt) < Date.parse(entry.issuedAt))
      latest.set(r.project, entry);
  }
  const rows = [...latest.values()].sort((a, b) => a.report.school.localeCompare(b.report.school));
  let learners = 0,
    schools = 0,
    attended = 0,
    recorded = 0,
    points = 0,
    results = 0,
    registers = 0,
    assessments = 0;
  for (const { report: r } of rows) {
    if (r.learners != null) {
      learners += r.learners;
      schools++;
    }
    if (r.attendance) {
      attended += r.attendance.attended;
      recorded += r.attendance.recorded;
      registers++;
    }
    if (r.performance) {
      points += r.performance.points;
      results += r.performance.results;
      assessments++;
    }
  }
  return {
    rows,
    learners: schools ? learners : null,
    schools,
    registers,
    assessments,
    attendance: registers >= 3 ? (100 * attended) / recorded : null,
    mean: assessments >= 3 ? points / results : null,
  };
}
export const percent = (n: number | null) => (n === null ? '—' : n.toFixed(1) + '%');
export function networkCsv(data: ReturnType<typeof consolidate>) {
  const escape = (v: unknown) => {
    const text = String(v ?? '');
    return (
      '"' +
      (/^[\s\p{Cc}\p{Cf}]*[=+@＝＋－＠-]/u.test(text) ? "'" : '') +
      text.replaceAll('"', '""') +
      '"'
    );
  };
  return [
    [
      'School',
      'Academic year',
      'Term',
      'From',
      'Through',
      'Learners',
      'Attendance',
      'Mean',
      'Issued UTC',
    ],
    ...data.rows.map(({ report: r, issuedAt }) => [
      r.school,
      r.period.year,
      r.period.term,
      r.period.from,
      r.period.asOf,
      r.learners,
      r.attendance ? percent((100 * r.attendance.attended) / r.attendance.recorded) : '',
      r.performance ? percent(r.performance.points / r.performance.results) : '',
      issuedAt,
    ]),
    [
      'Included schools combined',
      '',
      '',
      '',
      '',
      data.learners,
      percent(data.attendance),
      percent(data.mean),
      '',
    ],
  ]
    .map((row) => row.map(escape).join(','))
    .join('\r\n');
}
