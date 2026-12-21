import { z } from 'zod';
export const feedback = z.enum(['Helpful', 'Needs adapting', 'Try a different method']);
export const review = z.strictObject({
  method: z.enum(['Explain aloud', 'Build and compare', 'Draw and show']),
  priorId: z.string().min(1).max(200).optional(),
  probe: z.string().trim().min(1).max(500),
  finding: z.enum(['Needs practice', 'Demonstrated', 'Check again', 'No prerequisite needed']),
  note: z.string().trim().min(3).max(400),
});
export type Review = z.infer<typeof review>;
export type Method = Review['method'];
