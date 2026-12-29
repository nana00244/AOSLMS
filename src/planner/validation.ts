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
const day = originalNotes
  .omit({ objective: true, materials: true })
  .extend({ focus: text, board: text });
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
  .extend({ days: z.array(day).min(1).max(5) });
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
            url: z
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
              }, 'Provide an HTTPS link without credentials.'),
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
    (l) => JSON.stringify(l).length <= 150000,
    'This lesson is too large. Split it into two lessons.',
  );
export const requestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('planner-list'), year: label, term }).strict(),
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
export function ready(l: Lesson) {
  return (
    l.questions.length > 0 &&
    Object.values(l.notes).every((value) =>
      Array.isArray(value)
        ? value.length > 0 && value.every((day: Day) => Object.values(day).every((s) => s.trim()))
        : !!value.trim(),
    )
  );
}
