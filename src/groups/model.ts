import { z } from 'zod';
import { isWeekday } from '../schoolDays.ts';
import { regions } from '../educationReporting/inputs.ts';
import { network, type NetworkReport, type Period } from '../exchange/model.ts';
import config from '../school-site.json' with { type: 'json' };
export { regions };
export const subjects = [
  'English Language',
  'Mathematics',
  'Science',
  'Social Studies',
  'Ghanaian Language',
  'Computing',
  'Creative Arts',
  'Religious and Moral Education',
  'French',
  'Career Technology',
  'History',
  'Physical Education',
] as const;
export const statuses = ['Present', 'Late', 'Absent', 'Excused'] as const;
export const name = z.string().trim().min(2).max(100);
const classes = z
  .array(z.string().trim().min(1).max(60))
  .min(1)
  .max(100)
  .refine(
    (list) => new Set(list.map((s) => s.toLowerCase())).size === list.length,
    'Remove repeated class names.',
  );
export const setup = z.strictObject({
  name,
  region: z.enum(regions),
  district: name,
  address: name,
  contact: name,
  email: z.email().max(150),
  phone: z
    .string()
    .trim()
    .regex(/^(?:0|\+233)\d{9}$/, 'Enter a Ghana phone number, for example 0240000000.'),
  year: z
    .string()
    .regex(/^20\d\d\/20\d\d$/)
    .refine(
      (y) => Number(y.slice(0, 4)) + 1 === Number(y.slice(5)),
      'Enter consecutive school years.',
    ),
  term: z.number().int().min(1).max(3),
  classes,
});
export type Setup = z.infer<typeof setup>;
const today = () => new Date().toISOString().slice(0, 10);
export const pupil = z.strictObject({
  id: z.uuid(),
  name,
  room: z.string().min(1).max(60),
  admission: z.string().trim().min(1).max(50),
});
export const records = z.strictObject({
  pupils: z.array(pupil).max(5000),
  register: z.record(z.string(), z.enum(statuses)),
  marks: z.record(z.string(), z.number().finite().min(0).max(100)),
});
export type Records = z.infer<typeof records>;
export type Campus = {
  deleting?: boolean;
  reset_revision?: number;
  adminReady?: boolean;
  slug?: string;
  id: string;
  project: string;
  name: string;
  active: boolean;
  revision: number;
  learners: number;
  changed_at: string;
} & ({ kind: 'linked'; setup: { site: string } } | { kind: 'hosted'; setup: Setup });
export type Workspace = Extract<Campus, { kind: 'hosted' }> & { records: Records };
export type Home = {
  canSponsor: boolean;
  name: string;
  role: 'Owner' | 'Proprietor' | 'Campus lead';
  id: string;
  campuses: Campus[];
  reports: NetworkReport[];
  outcomes?: import('../interventions/impact.ts').TermImpact[];
  access: {
    new_group: boolean;
    id: string;
    campus_id: string | null;
    label: string;
    issued_at: string;
    expires_at: string;
    claimed_at: string | null;
    revoked_at: string | null;
  }[];
  events: { event: string; subject: string; at: string }[];
};
export function verifyRecords(next: Records, s: Setup, previous?: Records) {
  const ids = new Set(next.pupils.map((p) => p.id));
  if (
    ids.size !== next.pupils.length ||
    new Set(next.pupils.map((p) => p.admission.toLowerCase())).size !== ids.size
  )
    throw Error('Use a unique admission number for every learner.');
  if (next.pupils.some((p) => !s.classes.includes(p.room)))
    throw Error('Keep classes with enrolled learners or move their learners first.');
  if (previous?.pupils.some((p) => !ids.has(p.id)))
    throw Error('A saved learner cannot be removed here.');
  if (previous)
    for (const section of ['register', 'marks'] as const) {
      const before = previous[section],
        after = next[section];
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (before[key] !== after[key] && Number(key.split('|')[1]) !== s.term)
          throw Error('Only records in the current term can be changed.');
      }
    }
  for (const [type, values] of [
    ['attendance', next.register],
    ['marks', next.marks],
  ] as const) {
    for (const k of Object.keys(values)) {
      const [id, term, field, ...extra] = k.split('|');
      if (
        extra.length ||
        !ids.has(id) ||
        !['1', '2', '3'].includes(term) ||
        (type === 'attendance'
          ? !isWeekday(field) || field > today()
          : !subjects.some((x) => x === field))
      )
        throw Error('Review the learner, term and ' + type + ' entries.');
    }
  }
}
export function summary(w: Workspace, p: Period) {
  if (w.setup.year !== p.year || p.asOf > today())
    throw Error('Choose a valid period in this school year, ending by today.');
  const attendees = new Set<string>(),
    assessed = new Set<string>();
  let recorded = 0,
    attended = 0,
    points = 0,
    results = 0;
  for (const [k, v] of Object.entries(w.records.register)) {
    const [id, term, day] = k.split('|');
    if (Number(term) !== p.term || day < p.from || day > p.asOf) continue;
    recorded++;
    attendees.add(id);
    if (v === 'Present' || v === 'Late') attended++;
  }
  for (const [k, v] of Object.entries(w.records.marks)) {
    const [id, term] = k.split('|');
    if (Number(term) !== p.term) continue;
    assessed.add(id);
    results++;
    points += v;
  }
  return network.parse({
    scope: 'network',
    version: 1,
    project: w.project,
    school: w.name,
    site: config.site,
    period: p,
    learners: w.records.pupils.length >= 10 ? w.records.pupils.length : null,
    attendance: attendees.size >= 10 ? { attended, recorded } : null,
    performance: assessed.size >= 10 ? { points: Math.round(points * 100) / 100, results } : null,
  });
}
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,31}$/);
export const address = (u: string) => username.parse(u) + '@groups.aoslms.invalid';
