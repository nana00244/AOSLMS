import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { json, serviceClient } from '../_shared/http.ts';
import { schoolImpact } from '../../../src/interventions/impact.ts';
import { paperFor } from '../../../src/bece/bank.ts';
import { edition } from '../../../src/bece/forms.ts';
import type { User } from '../../../src/data.ts';
import { manages } from './rules.ts';

const scope = (school?: string) => school ?? '00000000-0000-0000-0000-000000000000';
const denied = () => json({ error: 'School access required.' }, 403);
export async function outcomes(
  user: User,
  school: string | undefined,
  raw: unknown,
  client: SupabaseClient,
  dashboard?: Response,
) {
  if (!user.active || user.role !== 'Administrator') return denied();
  const db = () => serviceClient().from('aos_learning_outcomes');
  if (dashboard) {
    const input = z
      .strictObject({
        action: z.literal('save-impact'),
        year: z.string().min(1).max(100),
        term: z.number().int().min(1).max(3),
        shared: z.boolean(),
        expected: z.record(z.string(), z.number().int().nonnegative()),
      })
      .parse(raw);
    const settings = await client
      .from('workspace_entries')
      .select('entry_key,value')
      .eq('section', 'settings')
      .in('entry_key', ['o:year', 'o:term']);
    if (settings.error) throw settings.error;
    const actual = Object.fromEntries(settings.data.map((r) => [r.entry_key, r.value]));
    const data = await dashboard.json();
    const metrics = schoolImpact(data);
    if (
      actual['o:year'] !== input.year ||
      Number(actual['o:term']) !== input.term ||
      Object.entries(metrics).some(([k, v]) => input.expected[k] !== v)
    )
      return json({ error: 'Records or term changed. Refresh and review the latest totals.' }, 409);
    if (input.shared && metrics.learners < 10)
      return json({ error: 'At least ten learners are required for group sharing.' }, 400);
    const save = await db().upsert(
      {
        school: scope(school),
        year: input.year,
        term: input.term,
        approved_by: user.id,
        published_at: data.asOf,
        metrics,
        shared: input.shared,
      },
      { onConflict: 'school,year,term' },
    );
    if (save.error) throw save.error;
  }
  const list = await db()
    .select('school,year,term,published_at,shared,metrics')
    .eq('school', scope(school))
    .order('published_at', { ascending: false })
    .limit(30);
  if (list.error) throw list.error;
  return json(list.data);
}
export async function examReview(user: User, school: string | undefined, raw: unknown) {
  if (!user.active) return denied();
  const input = z
    .strictObject({
      action: z.literal('exam-forms'),
      subject: z.string(),
      form: z.number().int().min(0).max(4).optional(),
      approved: z.boolean().optional(),
      edition: z.literal(edition),
    })
    .parse(raw);
  if (!paperFor(input.subject)) return denied();
  const db = () => serviceClient().from('aos_exam_reviews');
  if (input.form !== undefined) {
    if (
      input.approved === undefined ||
      !(
        user.role === 'Administrator' ||
        (user.role === 'Teacher' && user.classes.some((c) => manages(user, c, input.subject)))
      )
    )
      return denied();
    const save = await db().upsert(
      {
        school: scope(school),
        subject: input.subject,
        edition,
        form: input.form,
        approved: input.approved,
        reviewer: user.id,
        reviewed_at: new Date().toISOString(),
      },
      { onConflict: 'school,subject,edition,form,reviewer' },
    );
    if (save.error) throw save.error;
  }
  return json(await reviews(school, input.subject));
}
export async function reviews(school: string | undefined, subject: string) {
  const list = await serviceClient()
    .from('aos_exam_reviews')
    .select('form,approved')
    .eq('school', scope(school))
    .eq('edition', edition)
    .eq('subject', subject);
  if (list.error) throw list.error;
  return Array.from({ length: 5 }, (_, n) => {
    const rows = list.data.filter((r) => r.form === n);
    return {
      approvals: rows.filter((r) => r.approved).length,
      flagged: rows.some((r) => !r.approved),
    };
  });
}
