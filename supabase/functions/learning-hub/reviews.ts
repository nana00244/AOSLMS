import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { User } from '../../../src/data.ts';
import { json } from '../_shared/http.ts';

const request = z
  .strictObject({
    action: z.literal('intervention-reviews'),
    role: z.enum(['Teacher', 'Administrator']),
    day: z.iso.date(),
    changes: z
      .array(
        z.strictObject({
          key: z.string().regex(/^[a-f0-9]{64}$/),
          reviewed: z.boolean(),
          at: z.int().nonnegative().max(8640000000000000),
        }),
      )
      .max(100),
  })
  .refine(({ day, changes }) => {
    const start = Date.parse(day);
    return (
      day <= new Date().toISOString().slice(0, 10) &&
      new Set(changes.map((c) => c.key)).size === changes.length &&
      changes.every((c) => c.at >= start && c.at < start + 86400000 && c.at <= Date.now() + 300000)
    );
  });

export async function reviewRequest(client: SupabaseClient, user: User, raw: unknown) {
  if (!user.active || !['Teacher', 'Administrator'].includes(user.role))
    return json({ error: 'Staff access required.' }, 403);
  const input = request.parse(raw);
  if (input.role !== user.role) return json({ error: 'Review access has changed.' }, 403);
  const { data, error } = await client.rpc('sync_intervention_reviews', {
    actor: user.id,
    scope_role: user.role,
    for_day: input.day,
    changes: input.changes,
  });
  if (error) throw error;
  return json({ day: input.day, states: data });
}
