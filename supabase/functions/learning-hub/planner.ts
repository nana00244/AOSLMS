import { readTopic } from '../../../src/planner/topicId.ts';
import { indicatorIds } from '../../../src/planner/types.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { User } from '../../../src/data.ts';
import {
  ready,
  requestSchema,
  termSchemeSchema,
  type SchemeRequest,
} from '../../../src/planner/validation.ts';
import type { Lesson, Plan } from '../../../src/planner/types.ts';
import { manages } from './rules.ts';
import { json } from '../_shared/http.ts';

interface Row {
  id: string;
  review_scheme_id?: string;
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
    reviewSchemeId: r.review_scheme_id ?? undefined,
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
// A stable UUID gives each teacher one private outline per course and term.
// The primary key also protects against two concurrent first saves.
async function schemeKey(owner: string, input: SchemeRequest) {
  const key = JSON.stringify([
    'term-scheme',
    owner,
    input.year,
    input.term,
    input.classId,
    input.subject,
  ]);
  const bytes = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)),
  );
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}
function isScheme(document: unknown) {
  return (
    !!document &&
    typeof document === 'object' &&
    'kind' in document &&
    document.kind === 'term-scheme'
  );
}
function schemeView(r: Row) {
  const doc = r.document as unknown as { scheme: unknown; planIds?: string[] };
  return {
    id: r.id,
    owner: r.owner_id,
    author: r.author,
    year: r.school_year,
    term: r.term,
    classId: r.class_id,
    subject: r.subject,
    status: r.status,
    updatedAt: r.updated_at,
    scheme: termSchemeSchema.parse(doc.scheme),
    planIds: doc.planIds ?? [],
    comments: r.comments,
    reviewer: r.reviewer ?? '',
    reviewedAt: r.reviewed_at ?? undefined,
  };
}
export async function plannerRequest(
  client: SupabaseClient,
  user: User,
  raw: unknown,
  skills: Map<string, { subject: string }>,
) {
  const valid = (id: string, subject: string) =>
    skills.get(id)?.subject === subject ||
    (!!readTopic(id) && Array.from(skills.values()).some((s) => s.subject === subject));
  if (!user.active || (!isHead(user) && user.role !== 'Teacher')) return denied();
  const input = requestSchema.parse(raw);
  const table = () => client.from('teaching_plans');

  if (input.action === 'planner-review') {
    const { transition, items } = input;
    const teacherAction = transition === 'submit' || transition === 'withdraw';
    if (!teacherAction && !isHead(user)) return denied();
    if (teacherAction && (items.length !== 1 || input.feedback)) return denied();
    if ((transition === 'return' || transition === 'comment') && !input.feedback)
      return bad('Enter private feedback first.');
    if (transition === 'submit') {
      const item = items[0];
      const { data: r, error } = await table().select('*').eq('id', item.id).maybeSingle();
      if (error) throw error;
      if (!r || !isScheme(r.document) || !owner(r, user) || !editable(r)) return denied();
      if (r.updated_at !== item.updatedAt) return stale();
      const scope = schemeView(r);
      const docs: Lesson[] = [];
      for (let i = 0; ; i += 100) {
        const { data, error } = await table()
          .select('*')
          .eq('owner_id', user.id)
          .eq('school_year', r.school_year)
          .eq('term', r.term)
          .eq('class_id', r.class_id)
          .eq('subject', r.subject)
          .order('id')
          .range(i, i + 99);
        if (error) throw error;
        for (const row of data) {
          if (isScheme(row.document) || row.document.week > scope.scheme.weeks.length) continue;
          if (!item.plans.some((v) => v.id === row.id && v.updatedAt === row.updated_at))
            return stale();
          if (!['approved', 'taught'].includes(row.status) && !ready(row.document))
            return bad('Complete the notes and assessment for week ' + row.document.week + '.');
          docs.push(row.document);
        }
        if (data.length < 100) break;
      }
      if (docs.length !== item.plans.length) return stale();
      if (
        scope.scheme.weeks.some(
          (w, i) =>
            ['Teaching', 'Revision'].includes(w.kind) && !docs.some((d) => d.week === i + 1),
        )
      )
        return bad('Save a lesson for every teaching and revision week.');
    }
    if (transition === 'withdraw') {
      const { data: r, error } = await table().select('*').eq('id', items[0].id).maybeSingle();
      if (error) throw error;
      if (!r || !isScheme(r.document) || !owner(r, user)) return denied();
    }
    const { error } = await client.rpc('review_teaching_terms', {
      p_actor: user.id,
      p_name: user.name || 'School staff',
      p_admin: isHead(user),
      p_action: transition,
      p_items: items,
      p_feedback: input.feedback ?? '',
    });
    if (error?.code === '42501') return denied();
    if (error?.code === '40001') return stale();
    if (error?.code === '22023') return bad('Check the term and weekly lessons.');
    if (error) throw error;
    return json({ updated: items.length });
  }
  if (input.action === 'planner-scheme') {
    const { classId, subject, year, term, scheme, updatedAt } = input;
    if (!manages(user, classId, subject)) return denied();
    const id = await schemeKey(user.id, input);
    const { data: prior, error: readError } = await table()
      .select('*')
      .eq('id', id)
      .eq('owner_id', user.id)
      .maybeSingle();
    if (readError) throw readError;
    if (prior && (!isScheme(prior.document) || (scheme && !editable(prior)))) return denied();
    const result = (row: typeof prior) => json(row ? schemeView(row) : null);
    if (!scheme) return result(prior);
    if (prior?.updated_at !== updatedAt) return stale();
    if (scheme.weeks.some((w) => w.slots.some((k) => k && !valid(k, subject)))) return denied();
    const classes = await client.from('workspace_entries').select('value').eq('section', 'classes');
    if (classes.error) throw classes.error;
    if (!classes.data.some((c) => c.value === classId))
      return bad('Select a current school class.');
    const document = { kind: 'term-scheme', scheme };
    const query = prior
      ? table()
          .update({ document, updated_at: new Date().toISOString() })
          .eq('id', id)
          .eq('owner_id', user.id)
          .eq('updated_at', prior.updated_at)
      : table().insert({
          id,
          owner_id: user.id,
          author: user.name || 'School staff',
          school_year: year,
          term,
          class_id: classId,
          subject,
          document,
        });
    const { data, error } = await query.select('*').maybeSingle();
    if (error?.code === '23505') return stale();
    if (error) throw error;
    return data ? result(data) : stale();
  }
  if (input.action === 'planner-list') {
    const plans: Plan[] = [];
    const schemes: ReturnType<typeof schemeView>[] = [];
    for (let i = 0; ; i += 100) {
      let q = table().select('*').eq('school_year', input.year).eq('term', input.term);
      if (!isHead(user)) q = q.or('owner_id.eq.' + user.id + ',shared.eq.true');
      const { data, error } = await q.order('id').range(i, i + 99);
      if (error) throw error;
      for (const r of data) {
        if (isScheme(r.document)) {
          if (input.withSchemes && (owner(r, user) || (isHead(user) && r.status === 'submitted')))
            schemes.push(schemeView(r));
        } else if (visible(r, user)) plans.push(view(r, user));
      }
      if (data.length < 100) return json(input.withSchemes ? { plans, schemes } : plans);
    }
  }
  const existing = input.id
    ? await table().select('*').eq('id', input.id).maybeSingle()
    : undefined;
  if (existing?.error) throw existing.error;
  const current: Row | undefined = existing?.data;
  if (input.id) {
    if (
      !current ||
      current.review_scheme_id ||
      isScheme(current.document) ||
      !visible(current, user)
    )
      return denied();
    if (current.updated_at !== input.updatedAt) return stale();
  }
  const now = new Date().toISOString();
  const actor = user.name || 'School staff';
  let patch: Record<string, unknown> = {};
  if (input.action === 'planner-save') {
    const l = input.lesson;
    if (
      !manages(user, l.classId, l.subject) ||
      indicatorIds(l).some((id) => !valid(id, l.subject)) ||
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
      case 'review-comment':
        if (!isHead(user) || mine || current.status !== 'submitted') return denied();
        if (!input.feedback) return bad('Enter a comment.');
        patch = {
          feedback: [current.feedback, actor + ' · ' + input.feedback]
            .filter(Boolean)
            .join('\n')
            .slice(-12000),
        };
        break;
      case 'approve':
      case 'return':
        if (!isHead(user) || mine || current.status !== 'submitted') return denied();
        if (input.transition === 'return' && !input.feedback)
          return bad('Explain which changes are needed.');
        patch = {
          status: input.transition === 'approve' ? 'approved' : 'returned',
          feedback: [current.feedback, input.feedback].filter(Boolean).join('\n').slice(-12000),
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
