import { z } from 'zod';
import type { Lesson } from './types.ts';
const required = (limit: number) => z.string().trim().min(1).max(limit);
const label = required(200);
const text = z.string().trim().max(4000);
const term = z.number().int().min(1).max(3);
const id = z.string().uuid();
const updatedAt = z.string().datetime({ offset: true });
const question = z
  .object({
    id: label,
    prompt: required(3000),
    options: z.array(required(1000)).max(6),
    answer: required(3000),
    rubric: z
      .array(
        z.object({ description: required(500), marks: z.number().int().min(1).max(100) }).strict(),
      )
      .min(1)
      .max(8),
  })
  .strict()
  .refine(
    (q) =>
      !q.options.length ||
      (q.options.length > 1 &&
        q.options.includes(q.answer) &&
        new Set(q.options).size === q.options.length),
    'Choose a valid answer among distinct choices.',
  );
const originalNotes = z
  .object({
    objective: required(4000),
    starter: text,
    teaching: text,
    materials: text,
    support: text,
    core: text,
    extension: text,
    plenary: text,
  })
  .strict();
const twoDayNotes = originalNotes.extend({
  topic: text,
  focus: text,
  performance: text,
  competencies: text,
  keywords: text,
  objectives: text,
  firstFocus: text,
  secondFocus: text,
  board: text,
  secondBoard: text,
  secondStarter: text,
  secondTeaching: text,
  secondPlenary: text,
  secondSupport: text,
  secondCore: text,
  secondExtension: text,
});
export type TwoDayNotes = z.infer<typeof twoDayNotes>;
export const diagrams = [
  'Concept map',
  'Worked steps',
  'Data chart',
  'Keyboard',
  'Fraction strips',
  'Number line',
  'Clock',
  'Shapes',
  'Computer',
  'Computer memory',
  'Plant',
  'Water cycle',
  'Story sequence',
  'Timeline',
  'Colour wheel',
] as const;
const httpsUrl = z
  .string()
  .trim()
  .url()
  .max(2000)
  .refine((value) => {
    try {
      const u = new URL(value);
      return u.protocol === 'https:' && !u.username && !u.password;
    } catch {
      return false;
    }
  }, 'Provide an HTTPS link without credentials.');
const jpeg = z
  .string()
  .max(60000)
  .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/);
export const lessonSource = z.object({ title: label, url: httpsUrl }).strict();
export const researchText = z
  .object({
    explanation: required(650),
    example: required(450),
    activity: required(420),
    question: required(300),
    answer: required(360),
    keywords: z.array(required(50)).min(2).max(4),
  })
  .strict();
export const readingSchema = researchText.extend({
  sources: z.array(lessonSource).min(1).max(3),
  video: z
    .object({ id: z.string().regex(/^[a-zA-Z0-9_-]{11}$/), title: label })
    .strict()
    .optional(),
  image: z
    .object({ photo: jpeg, credit: required(380), url: httpsUrl })
    .strict()
    .optional(),
});
export type Reading = z.infer<typeof readingSchema>;
const visual = z
  .object({
    kind: z.enum(diagrams),
    caption: text,
    terms: text,
    chart: z
      .object({
        type: z.enum(['Bar', 'Line', 'Pie']),
        title: label,
        series: z.array(label).min(1).max(2),
        rows: z
          .array(
            z
              .object({
                name: label,
                values: z.array(z.number().int().min(0).max(100000)).min(1).max(2),
              })
              .strict(),
          )
          .min(2)
          .max(6),
      })
      .strict()
      .refine(
        (c) =>
          (c.type === 'Bar' || c.series.length === 1) &&
          c.rows.every((r) => r.values.length === c.series.length) &&
          c.rows.some((r) => r.values.some((v) => v > 0)),
      )
      .optional(),
    photo: jpeg.optional(),
  })
  .strict()
  .refine((v) => v.kind !== 'Data chart' || !!v.chart, 'Provide the chart data.');
export type Visual = z.infer<typeof visual>;
const example = z.object({ task: text, method: text, answer: text, practice: text }).strict();
const aid = z
  .object({ example: example.optional(), visual: visual.optional() })
  .strict()
  .refine(
    (a) => !!a.example || (!!a.visual && a.visual.kind !== 'Worked steps'),
    'Include an example or a standalone illustration.',
  );
export type TeachingAid = z.infer<typeof aid>;
export const maxSupplements = 5;
const day = originalNotes.omit({ objective: true, materials: true }).extend({
  focus: text,
  board: text,
  skillId: label.optional(),
  visual: visual.optional(),
  example: example.optional(),
  reading: readingSchema.optional(),
  supplements: z.array(aid).min(1).max(maxSupplements).optional(),
  additions: z
    .array(z.object({ title: z.string().trim().max(200), body: text }).strict())
    .max(10)
    .optional(),
});
const weeklyNotes = twoDayNotes
  .pick({
    objective: true,
    materials: true,
    topic: true,
    focus: true,
    performance: true,
    competencies: true,
    keywords: true,
    objectives: true,
  })
  .extend({ objectives: z.string().trim().max(12000), days: z.array(day).min(1).max(5) });
export type Day = z.infer<typeof day>;
export type WeeklyNotes = z.infer<typeof weeklyNotes>;
export const lessonSchema = z
  .object({
    classId: label,
    subject: label,
    year: label,
    term,
    week: z.number().int().min(1).max(52),
    date: z.iso.date(),
    minutes: z.number().int().min(5).max(300),
    skillId: label,
    notes: z.union([weeklyNotes, twoDayNotes, originalNotes]),
    resources: z
      .array(
        z
          .object({
            title: label,
            url: httpsUrl,
          })
          .strict(),
      )
      .max(12),
    questions: z.array(question).max(30),
  })
  .strict()
  .refine(
    (l) => new Set(l.questions.map((q) => q.id)).size === l.questions.length,
    'Remove repeated questions.',
  )
  .refine(
    (l) => JSON.stringify(l).length <= 480000,
    'This lesson is too large. Split it into two lessons.',
  );

export const termSchemeSchema = z
  .object({
    start: z.iso.date().refine((d) => d <= '9998-12-31'),
    level: label,
    minutes: z.number().int().min(5).max(300),
    periods: z.number().int().min(1).max(5),
    weeks: z
      .array(
        z
          .object({
            kind: z.enum(['Teaching', 'Revision', 'Assessment', 'Break']),
            slots: z.array(z.string().trim().max(200)).min(1).max(5),
            remarks: z.string().max(500),
          })
          .strict(),
      )
      .min(1)
      .max(52),
  })
  .strict();
export type TermScheme = z.infer<typeof termSchemeSchema>;
export type SavedScheme = {
  scheme: TermScheme;
  updatedAt: string;
  id: string;
  owner: string;
  author: string;
  classId: string;
  subject: string;
  year: string;
  term: number;
  status: 'draft' | 'submitted' | 'returned' | 'approved';
  reviewer: string;
  reviewedAt?: string;
  planIds: string[];
  comments: { author: string; body: string; at: string }[];
};
const version = z.object({ id, updatedAt }).strict();
const reviewRequest = z
  .object({
    action: z.literal('planner-review'),
    transition: z.enum(['submit', 'withdraw', 'comment', 'approve', 'return']),
    items: z
      .array(version.extend({ plans: z.array(version).min(1).max(500) }))
      .min(1)
      .max(50),
    feedback: z.string().trim().max(1500).optional(),
  })
  .strict();
export type ReviewRequest = z.infer<typeof reviewRequest>;
const schemeRequest = z
  .object({
    action: z.literal('planner-scheme'),
    year: label,
    term,
    classId: label,
    subject: label,
    scheme: termSchemeSchema.optional(),
    updatedAt: updatedAt.optional(),
  })
  .strict();
export type SchemeRequest = z.infer<typeof schemeRequest>;
export const requestSchema = z.discriminatedUnion('action', [
  schemeRequest,
  reviewRequest,
  z
    .object({
      action: z.literal('planner-list'),
      year: label,
      term,
      withSchemes: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('planner-save'),
      id: id.optional(),
      updatedAt: updatedAt.optional(),
      lesson: lessonSchema,
    })
    .strict()
    .refine((x) => !!x.id === !!x.updatedAt),
  z
    .object({
      action: z.literal('planner-change'),
      id,
      updatedAt,
      transition: z.enum([
        'submit',
        'review-comment',
        'withdraw',
        'approve',
        'return',
        'teach',
        'share',
        'unshare',
        'delete',
        'comment',
      ]),
      feedback: z.string().trim().max(1500).optional(),
      taughtOn: z.iso.date().optional(),
    })
    .strict(),
]);
function completeAid({ example, visual }: TeachingAid) {
  return (
    (!example || Object.values(example).every((v) => v.trim())) &&
    (!visual || (!!visual.caption.trim() && (visual.kind !== 'Data chart' || !!visual.chart)))
  );
}
export function ready(l: Lesson) {
  if (!l.questions.length) return false;
  const notes = l.notes;
  if (!('days' in notes)) return Object.values(notes).every((v) => v.trim());
  const { days, ...common } = notes;
  return (
    Object.values(common).every((v) => v.trim()) &&
    days.length > 0 &&
    days.every(
      ({ visual, example, supplements, reading, additions, ...fields }) =>
        Object.values(fields).every((v) => v.trim()) &&
        completeAid({ example, visual }) &&
        (!supplements || supplements.every(completeAid)) &&
        (!additions || additions.every((a) => a.title.trim() && a.body.trim())),
    )
  );
}
