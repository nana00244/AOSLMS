import { z } from 'zod';
export const activities = [
  'Class exercise',
  'Homework',
  'Class test',
  'Quiz',
  'End-of-term examination',
  'Practical assessment',
  'Teacher observation',
  'BECE mock',
] as const;
const text = z.string().trim().min(1).max(200);
export const mappingSchema = z.strictObject({
  activity: z.enum(activities),
  title: text,
  criterion: text,
  year: text.optional(),
  assignmentId: text.optional(),
  slot: text.optional(),
  attemptId: z.uuid().optional(),
  questions: z.array(z.number().int().min(0).max(199)).min(1).max(40).optional(),
});
export type Mapping = z.infer<typeof mappingSchema>;
export function evidenceSource(r: { mapping?: Mapping }) {
  return r.mapping?.activity ?? 'Diagnostic';
}
export const beceSubject = (s: string) =>
  s === 'Ghanaian Language (Twi)' ? 'Ghanaian Language' : s;
