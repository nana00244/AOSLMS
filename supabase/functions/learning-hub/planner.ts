import { indicatorIds } from '../../../src/planner/types.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { User } from '../../../src/data.ts';
import { ready, requestSchema } from '../../../src/planner/validation.ts';
import type { Lesson, Plan } from '../../../src/planner/types.ts';
import { manages } from './rules.ts';
import { json } from '../_shared/http.ts';

interface Row {
  id: string;
  owner_id: string;
  author: string;
  school_year: string;
  term: number;
  class_id: string;
  subject: string;
  status: Plan['status'];
  document: Lesson;
  feedback: string | null;
  reviewer: string | null;
  reviewed_at: string | null;
  taught_on: string | null;
  shared: boolean;
  comments: Plan['comments'];
  updated_at: string;
}
const denied = () => json({ error: 'You cannot access this lesson or perform this action.' }, 403);
const stale = () =>
  json({ error: 'This lesson has changed. Refresh the planner before continuing.' }, 409);
const bad = (error: string) => json({ error }, 400);
const isHead = (u: User) => u.role === 'Administrator';
const owner = (r: Row, u: User) => r.owner_id === u.id && manages(u, r.class_id, r.subject);
const editable = (r: Row) => r.status === 'draft' || r.status === 'returned';
function visible(r: Row, u: User) {
  if (owner(r, u)) return true;
  if (isHead(u)) return r.status !== 'draft';
  return r.shared && u.classes.some((c) => manages(u, c, r.subject));
}
function view(r: Row, u: User): Plan {
  const privateView = isHead(u) || owner(r, u);
  return {
    ...r.document,
    id: r.id,
    owner: r.owner_id,
    author: r.author,
    status: r.status,
    updatedAt: r.updated_at,
    shared: r.shared,
    feedback: privateView ? (r.feedback ?? '') : '',
    reviewer: privateView ? (r.reviewer ?? '') : '',
    reviewedAt: privateView ? (r.reviewed_at ?? undefined) : undefined,
    taughtOn: r.taught_on ?? undefined,
    comments: r.shared || privateView ? r.comments : [],
  };
}
export async function plannerRequest(
  client: SupabaseClient,
  user: User,
  raw: unknown,
  skills: Map<string, { subject: string }>,
) {
  if (!user.active || (!isHead(user) && user.role !== 'Teacher')) return denied();
  const input = requestSchema.parse(raw);
  const table = () => client.from('teaching_plans');
  if (input.action === 'planner-list') {
    const plans: Plan[] = [];
    for (let i = 0; ; i += 100) {
      let q = table().select('*').eq('school_year', input.year).eq('term', input.term);
      if (!isHead(user)) q = q.or('owner_id.eq.' + user.id + ',shared.eq.true');
      const { data, error } = await q.order('id').range(i, i + 99);
      if (error) throw error;
      for (const r of data) if (visible(r, user)) plans.push(view(r, user));
      if (data.length < 100) return json(plans);
    }
  }
  const existing = input.id
    ? await table().select('*').eq('id', input.id).maybeSingle()
    : undefined;
  if (existing?.error) throw existing.error;
  const current: Row | undefined = existing?.data;
  if (input.id) {
    if (!current || !visible(current, user)) return denied();
    if (current.updated_at !== input.updatedAt) return stale();
  }
  const now = new Date().toISOString();
  const actor = user.name || 'School staff';
  let patch: Record<string, unknown> = {};
  if (input.action === 'planner-save') {
    const l = input.lesson;
    if (
      !manages(user, l.classId, l.subject) ||
      indicatorIds(l).some((id) => skills.get(id)?.subject !== l.subject) ||
      ('days' in l.notes && l.notes.days[0].skillId && l.notes.days[0].skillId !== l.skillId)
    )
      return denied();
    if (
      current &&
      (!owner(current, user) ||
        !editable(current) ||
        l.year !== current.school_year ||
        l.term !== current.term)
    )
      return denied();
    const classes = await client.from('workspace_entries').select('value').eq('section', 'classes');
    if (classes.error) throw classes.error;
    if (!classes.data.some((c) => c.value === l.classId))
      return bad('Select a current school class.');
    patch = {
      school_year: l.year,
      term: l.term,
      class_id: l.classId,
      subject: l.subject,
      document: l,
    };
    if (!current) {
      const { data, error } = await table()
        .insert({ ...patch, owner_id: user.id, author: actor })
        .select('*')
        .single();
      if (error) throw error;
      return json(view(data, user));
    }
  } else {
    if (!current) return denied();
    const mine = owner(current, user);
    switch (input.transition) {
      case 'submit':
        if (!mine || !editable(current)) return denied();
        if (!ready(current.document))
          return bad('Complete the lesson notes and include an assessment before submitting.');
        patch = { status: 'submitted' };
        break;
      case 'withdraw':
        if (!mine || current.status !== 'submitted') return denied();
        patch = { status: 'draft' };
        break;
      case 'approve':
      case 'return':
        if (!isHead(user) || mine || current.status !== 'submitted') return denied();
        if (input.transition === 'return' && !input.feedback)
          return bad('Explain which changes are needed.');
        patch = {
          status: input.transition === 'approve' ? 'approved' : 'returned',
          feedback: input.feedback ?? '',
          reviewer: actor,
          reviewer_id: user.id,
          reviewed_at: now,
        };
        break;
      case 'teach':
        if (!mine || current.status !== 'approved') return denied();
        if (
          !input.taughtOn ||
          input.taughtOn > now.slice(0, 10) ||
          input.taughtOn < current.reviewed_at!.slice(0, 10)
        )
          return bad('Choose a teaching date between approval and today.');
        patch = { status: 'taught', taught_on: input.taughtOn };
        break;
      case 'share':
      case 'unshare':
        if (!mine || !['approved', 'taught'].includes(current.status)) return denied();
        patch = { shared: input.transition === 'share' };
        break;
      case 'comment':
        if (!current.shared) return denied();
        if (!input.feedback || current.comments.length >= 50)
          return bad('Enter a comment. Each lesson accepts up to 50 comments.');
        patch = {
          comments: [...current.comments, { author: actor, body: input.feedback, at: now }],
        };
        break;
      case 'delete': {
        if (!mine || !editable(current)) return denied();
        const { error, data } = await table()
          .delete()
          .eq('id', current.id)
          .eq('updated_at', current.updated_at)
          .select('id')
          .maybeSingle();
        if (error) throw error;
        return data ? json({ deleted: current.id }) : stale();
      }
    }
  }
  // Every mutation, including a peer comment, must be based on the version actually reviewed.
  const { data, error } = await table()
    .update({ ...patch, updated_at: now })
    .eq('id', current.id)
    .eq('updated_at', current.updated_at)
    .select('*')
    .maybeSingle();
  if (error) throw error;
  return data ? json(view(data, user)) : stale();
}
