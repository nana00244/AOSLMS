import { beforeAll, expect, it, vi } from 'vitest';
import { createLesson, copyLesson, coverage, combine } from './model';
import { skillById } from '../recovery/content';
import { lessonSchema } from './validation';
import type { Plan } from './types';
const mocks = vi.hoisted(() => ({ authenticate: vi.fn() }));
let handler: (r: Request) => Promise<Response>;
vi.mock('../../supabase/functions/_shared/http.ts', async () => ({
  ...(await import('../../supabase/functions/_shared/security')),
  serveApi: (h: typeof handler) => {
    handler = h;
  },
  authenticate: mocks.authenticate,
}));
beforeAll(async () => {
  const path = '../../supabase/functions/learning-hub/index.ts';
  await import(/* @vite-ignore */ path);
});
const lesson = createLesson(
  { classId: 'B7', subject: 'Mathematics', term: 1, year: '2026/2027' },
  skillById.get('b7-math-fractions')!,
  2,
  '2026-01-05',
);
function school() {
  const rows = new Map<string, any>();
  let count = 0;
  const rpc = vi.fn(async () => ({ error: null }));
  const client = {
    rpc,
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      let fields: any,
        insert = false,
        remove = false;
      const matches = () =>
        [...rows.values()].filter((r) => Object.entries(filters).every(([k, v]) => r[k] === v));
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => {
          filters[k] = v;
          return q;
        },
        or: () => q,
        order: () => q,
        range: () => ({ data: matches() }),
        then: (resolve: (v: unknown) => void) =>
          resolve({
            data: table === 'workspace_entries' ? [{ value: 'B7' }, { value: 'B8' }] : [],
          }),
        insert: (f: unknown) => {
          fields = f;
          insert = true;
          return q;
        },
        update: (f: unknown) => {
          fields = f;
          return q;
        },
        delete: () => {
          remove = true;
          return q;
        },
        single: () => q.maybeSingle(),
        maybeSingle: () => {
          const r = insert
            ? { id: crypto.randomUUID(), status: 'draft', comments: [], shared: false }
            : matches()[0];
          if (!r) return { data: null };
          if (remove) rows.delete(r.id);
          else if (fields) {
            Object.assign(r, fields, { updated_at: new Date(Date.now() + count++).toISOString() });
            rows.set(r.id, r);
          }
          return { data: r };
        },
      };
      return q;
    },
  };
  async function send(id: string, body: unknown) {
    mocks.authenticate.mockResolvedValue({
      client,
      profile: {
        id,
        role: id.startsWith('head') ? 'Administrator' : id === 'pupil' ? 'Student' : 'Teacher',
        active: true,
        full_name: id,
        classes: [id === 'peer' ? 'B8' : 'B7'],
        class_allowed_subjects: id === 'wrong' ? { B7: ['Science'] } : undefined,
      },
    });
    return handler(
      new Request('https://example.org', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  }
  const list = (who: string) => send(who, { action: 'planner-list', term: 1, year: lesson.year });
  const change = (who: string, p: Plan, transition: string, extras = {}) =>
    send(who, {
      action: 'planner-change',
      id: p.id,
      updatedAt: p.updatedAt,
      transition,
      ...extras,
    });
  return { rows, send, list, change, rpc };
}
it('prevents self approval, direct publishing, forged teacher subjects and unsafe links', async () => {
  const { send, list, change } = school();
  const body = { action: 'planner-save', lesson };
  expect((await list('pupil')).status).toBe(403);
  expect((await send('wrong', body)).status).toBe(403);
  expect(
    (await send('teacher', { ...body, lesson: { ...lesson, status: 'approved' } })).status,
  ).toBe(400);
  expect(
    (await send('teacher', { ...body, lesson: { ...lesson, skillId: 'b7-science-matter' } }))
      .status,
  ).toBe(403);
  expect(
    (
      await send('teacher', {
        ...body,
        lesson: { ...lesson, resources: [{ title: 'Link', url: 'javascript:alert(1)' }] },
      })
    ).status,
  ).toBe(400);
  if (!('days' in lesson.notes)) throw Error('Expected a weekly lesson');
  const days = [lesson.notes.days[0], { ...lesson.notes.days[1], skillId: 'b7-science-matter' }];
  expect(
    (await send('teacher', { ...body, lesson: { ...lesson, notes: { ...lesson.notes, days } } }))
      .status,
  ).toBe(403);
  const p = await (await send('head', body)).json();
  expect((await change('head', p, 'share')).status).toBe(403);
  const submitted = await (await change('head', p, 'submit')).json();
  expect((await change('head', submitted, 'approve')).status).toBe(403);
  expect((await change('head2', submitted, 'approve')).status).toBe(200);
});
it('requires review, protects revisions and separates shared discussion from private feedback', async () => {
  const { send, list, change } = school();
  const p: Plan = await (await send('teacher', { action: 'planner-save', lesson })).json();
  expect(p.status).toBe('draft');
  expect(await (await list('head')).json()).toEqual([]);
  expect((await change('teacher', p, 'teach', { taughtOn: lesson.date })).status).toBe(403);
  const s = await (await change('teacher', p, 'submit')).json();
  expect((await change('teacher', p, 'withdraw')).status).toBe(409);
  expect((await change('head', s, 'return')).status).toBe(400);
  const returned = await (
    await change('head', s, 'return', { feedback: 'Adapt the starter' })
  ).json();
  expect(returned.status).toBe('returned');
  const updated = await (
    await send('teacher', {
      action: 'planner-save',
      lesson: copyLesson(returned, returned),
      id: p.id,
      updatedAt: returned.updatedAt,
    })
  ).json();
  const revised = await (await change('teacher', updated, 'submit')).json();
  const approved = await (
    await change('head', revised, 'approve', { feedback: 'Private note' })
  ).json();
  expect(approved.reviewer).toBe('head');
  expect(
    (
      await send('teacher', {
        action: 'planner-save',
        lesson,
        id: p.id,
        updatedAt: approved.updatedAt,
      })
    ).status,
  ).toBe(403);
  expect(await (await list('peer')).json()).toEqual([]);
  const shared = await (await change('teacher', approved, 'share')).json();
  expect(await (await list('wrong')).json()).toEqual([]);
  const [peer] = await (await list('peer')).json();
  expect(peer.feedback).toBe('');
  expect(lessonSchema.safeParse(copyLesson(peer, { ...lesson, classId: 'B8' })).success).toBe(true);
  expect((await change('peer', shared, 'delete')).status).toBe(403);
  const comment = await (
    await change('peer', peer, 'comment', { feedback: 'Try paper strips' })
  ).json();
  expect(comment.comments[0].author).toBe('peer');
  const taught = await (
    await change('teacher', comment, 'teach', { taughtOn: new Date().toISOString().slice(0, 10) })
  ).json();
  expect(taught.status).toBe('taught');
  expect(coverage([taught, approved, p])).toEqual({ planned: 1, taught: 1, percent: 100 });
  expect(combine([p])).toEqual([]);
  expect(combine([taught, approved])).toHaveLength(lesson.questions.length);
  await change('teacher', taught, 'unshare');
  expect(await (await list('peer')).json()).toEqual([]);
});

it('keeps term schemes private, versioned and separate from reviewable lessons', async () => {
  const { send, list, rows } = school();
  const read = {
    action: 'planner-scheme',
    classId: 'B7',
    subject: 'Mathematics',
    year: lesson.year,
    term: 1,
  };
  const week = {
    kind: 'Teaching',
    slots: [lesson.skillId, 'b7-math-add-fractions'],
    remarks: 'Pair work',
  };
  const scheme = { weeks: [week], level: 'B7', start: lesson.date, minutes: 45, periods: 2 };
  const put = { ...read, scheme };
  expect((await send('wrong', put)).status).toBe(403);
  expect((await send('pupil', read)).status).toBe(403);
  expect(
    (
      await send('teacher', {
        ...read,
        scheme: { ...scheme, weeks: [{ ...week, slots: ['b7-science-matter'] }] },
      })
    ).status,
  ).toBe(403);
  expect(
    (await send('teacher', { ...read, scheme: { ...scheme, weeks: Array(53).fill(week) } })).status,
  ).toBe(400);
  const saved = await (await send('teacher', put)).json();
  expect(saved.scheme).toEqual(scheme);
  expect(await (await send('teacher', read)).json()).toEqual(saved);
  expect(await (await send('teacher', { ...read, term: 2 })).json()).toBeNull();
  expect(await (await send('another', read)).json()).toBeNull();
  expect(await (await list('teacher')).json()).toEqual([]);
  expect((await send('teacher', put)).status).toBe(409);
  const id = Array.from(rows.keys())[0];
  expect(
    (
      await send('teacher', {
        action: 'planner-change',
        id,
        updatedAt: saved.updatedAt,
        transition: 'submit',
      })
    ).status,
  ).toBe(403);
  const update = { ...put, updatedAt: saved.updatedAt, scheme: { ...scheme, minutes: 50 } };
  expect((await send('teacher', update)).status).toBe(200);
  expect((await send('teacher', update)).status).toBe(409);
  expect(rows.size).toBe(1);
});

it('authorises complete term submissions and keeps pending lessons together', async () => {
  const { send, rows, rpc, change } = school();
  const ctx = { classId: 'B7', subject: lesson.subject, term: 1, year: lesson.year };
  const put = {
    action: 'planner-scheme',
    ...ctx,
    scheme: {
      level: 'B7',
      start: lesson.date,
      minutes: 60,
      periods: 2,
      weeks: [
        { kind: 'Teaching', slots: [lesson.skillId], remarks: '' },
        { kind: 'Teaching', slots: [lesson.skillId], remarks: '' },
      ],
    },
  };
  const s = await (await send('teacher', put)).json();
  const version = ({ id, updatedAt }: Plan) => ({ id, updatedAt });
  const p = await (await send('teacher', { action: 'planner-save', lesson })).json();
  const item = { ...version(s), plans: [version(p)] };
  const body = { action: 'planner-review', transition: 'submit', items: [item] };
  expect((await send('teacher', body)).status).toBe(400);
  const first = await (
    await send('teacher', { action: 'planner-save', lesson: { ...lesson, week: 1 } })
  ).json();
  expect((await send('teacher', body)).status).toBe(409);
  item.plans.push(version(first));
  expect((await send('another', body)).status).toBe(403);
  expect((await send('teacher', { ...body, transition: 'approve' })).status).toBe(403);
  expect((await send('head', { ...body, transition: 'comment' })).status).toBe(400);
  expect((await send('pupil', body)).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
  expect((await send('teacher', body)).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith(
    'review_teaching_terms',
    expect.objectContaining({ p_admin: false, p_actor: 'teacher', p_action: 'submit' }),
  );
  const read = { action: 'planner-list', term: 1, year: lesson.year, withSchemes: true };
  expect((await (await send('head', read)).json()).schemes).toHaveLength(0);
  rows.get(s.id).status = 'submitted';
  rows.get(p.id).review_scheme_id = s.id;
  rows.get(p.id).status = 'submitted';
  expect((await change('teacher', p, 'withdraw')).status).toBe(403);
  expect((await change('head', p, 'approve')).status).toBe(403);
  expect((await send('teacher', { ...put, updatedAt: s.updatedAt })).status).toBe(403);
  expect((await (await send('head', read)).json()).schemes).toHaveLength(1);
  expect((await (await send('another', read)).json()).schemes).toHaveLength(0);
  expect((await send('head', { ...body, transition: 'approve' })).status).toBe(200);
  expect(rpc).toHaveBeenLastCalledWith(
    'review_teaching_terms',
    expect.objectContaining({ p_admin: true, p_actor: 'head', p_action: 'approve' }),
  );
});

it('lets another administrator comment privately without deciding a submitted lesson', async () => {
  const { send, change } = school();
  const p = await (await send('teacher', { action: 'planner-save', lesson })).json();
  const s = await (await change('teacher', p, 'submit')).json();
  expect((await change('teacher', s, 'review-comment', { feedback: 'Self' })).status).toBe(403);
  expect((await change('head', s, 'review-comment')).status).toBe(400);
  const commented = await (
    await change('head', s, 'review-comment', { feedback: 'Please check the examples.' })
  ).json();
  expect(commented.status).toBe('submitted');
  expect(commented.comments).toEqual([]);
  expect(commented.feedback).toContain('Please check the examples.');
  const approved = await (await change('head', commented, 'approve')).json();
  expect(approved.feedback).toContain('Please check the examples.');
});

it('saves extra teaching material only on the author’s current editable revision', async () => {
  const { send, change } = school();
  const p: Plan = await (await send('teacher', { action: 'planner-save', lesson })).json();
  const next = structuredClone(lesson);
  if (!('days' in next.notes)) throw Error('Expected weekly notes');
  const extra = {
    example: {
      task: 'Share 8 counters equally between 2 groups.',
      method: 'Deal in pairs.',
      answer: 'Four each',
      practice: 'Check by adding.',
    },
  };
  next.notes.days[0].supplements = [extra];
  const body = { action: 'planner-save', lesson: next, id: p.id, updatedAt: p.updatedAt };
  expect((await send('peer', body)).status).toBe(403);
  expect((await send('teacher', { ...body, updatedAt: '2020-01-01T00:00:00Z' })).status).toBe(409);
  const saved = await (await send('teacher', body)).json();
  expect(saved.notes.days[0].supplements).toEqual([extra]);
  const submitted = await (await change('teacher', saved, 'submit')).json();
  expect((await send('teacher', { ...body, updatedAt: submitted.updatedAt })).status).toBe(403);
});
