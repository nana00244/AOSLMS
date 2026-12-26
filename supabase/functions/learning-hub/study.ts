import { reviews } from './outcomes.ts';
import { formOf } from '../../../src/bece/forms.ts';
import { handoverRoom, type Enrolment } from '../../../src/learnerProfile/permissions.ts';
import { review, feedback } from '../../../src/recovery/review.ts';
import { mappingSchema, beceSubject, evidenceSource } from '../../../src/recovery/mapping.ts';
import { decisionSchema } from '../../../src/interventions/decisions.ts';
import { validResult, reasons, schoolDay } from '../../../src/recovery/outcomes.ts';
import {
  paperIndicators,
  paperQuestions,
  transferId,
  transferCount,
} from '../../../src/recovery/paper.ts';
import { supplementalChecks } from '../../../src/recovery/supplement.ts';
import { indicatorLessonId } from '../../../src/learningHub/indicatorLessonId.ts';
import bank from './adaptive.ts';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { json } from '../_shared/http.ts';
import { manages, profileUser } from './rules.ts';
import type { User } from '../../../src/data.ts';
import { paperFor, grade, validMarks, validSubmission, version } from '../../../src/bece/bank.ts';

export const studyActions = new Set([
  'plans',
  'save-plan',
  'bece-history',
  'bece-mark',
  'bece-submit',
]);
const id = z.string().uuid();
const worksheetSkills = new Map(
  bank.questions.map((q) => [q.id, indicatorLessonId(q.subject, q.indicator_code)]),
);
for (const indicator of bank.indicators) {
  const key = indicatorLessonId(indicator.subject, indicator.code);
  for (let n = 0; n < transferCount; n++) worksheetSkills.set(transferId(key, n), key);
  for (const q of supplementalChecks({ ...indicator, level: '' }))
    worksheetSkills.set(q.id, indicatorLessonId(indicator.subject, indicator.code));
}
for (const i of paperIndicators)
  for (const q of paperQuestions(i))
    worksheetSkills.set(q.id, indicatorLessonId(i.subject, i.code));
const text = z.string().trim().min(1).max(200);
const instant = z.string().datetime({ offset: true });
const result = z
  .object({
    date: z.iso.date(),
    recordedAt: instant,
    correct: z.number().int().nonnegative(),
    total: z.number().int().positive().max(1000000),
    itemIds: z.array(text).min(1).max(5).optional(),
    mapping: mappingSchema.optional(),
    feedback: feedback.optional(),
    formVersion: z.literal(1).optional(),
    missedIds: z.array(text).max(5).optional(),
  })
  .passthrough()
  .refine(validResult);
const document = z
  .discriminatedUnion('kind', [
    decisionSchema,
    z.object({ kind: z.literal('check'), skillId: text, result }).strict(),
    z
      .object({
        kind: z.literal('support'),
        review: review.optional(),
        skillId: text,
        ownerId: id.optional(),
        teachOn: z.iso.date().optional(),
        moves: z
          .array(
            z.strictObject({
              stage: z.enum(['Teach', 'Reassessment', 'Retention']),
              from: z.iso.date(),
              to: z.iso.date(),
              on: z.iso.date(),
              by: id,
              reason: z.enum(reasons),
            }),
          )
          .min(1)
          .optional(),
        baseline: result,
        reviewedOn: z.iso.date(),
        reviewedBy: text,
        lesson: z.string().trim().min(1).max(12000),
        reassessOn: z.iso.date(),
        retainOn: z.iso.date(),
        deliveredOn: z.iso.date().optional(),
        reassessment: result.optional(),
        retention: result.optional(),
      })
      .strict(),
  ])
  .refine((d) => JSON.stringify(d).length < 16000);
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('plans') }).strict(),
  z
    .object({
      action: z.literal('save-plan'),
      operationId: id.optional(),
      reason: z.string().trim().min(3).max(500).optional(),
      plan: z
        .object({
          id,
          studentId: text,
          classId: text,
          subject: text,
          document,
          updatedAt: instant.optional(),
        })
        .strict(),
    })
    .strict(),
  z.object({ action: z.literal('bece-history') }).strict(),
  z
    .object({
      action: z.literal('bece-submit'),
      attempt: z
        .object({
          id,
          subject: text,
          version: text,
          mode: z.enum(['mock', 'drill', 'written']),
          conditions: z
            .strictObject({
              started: z.number().int().positive(),
              completed: z.number().int().positive(),
              deadline: z.number().int().positive().optional(),
              extra: z.boolean(),
              resumed: z.boolean(),
              offline: z.boolean(),
              clockChanged: z.boolean(),
            })
            .optional(),
          questions: z.array(z.number().int().min(0).max(199)).max(40),
          answers: z.array(z.number().int().min(0).max(3).nullable()).max(40),
          written: z
            .array(
              z
                .object({
                  index: z.number().int().min(0),
                  response: z.string().trim().min(1).max(8000),
                })
                .strict(),
            )
            .max(1),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('bece-mark'),
      id,
      marks: z.array(z.number().int().nonnegative()).length(1),
      feedback: z.string().trim().max(1500),
      markedAt: instant.optional(),
      moderate: z.boolean().optional(),
    })
    .strict(),
]);
export const carriedPlan = (row: any, room: string) => {
  const plan = planView(row);
  return row.class_id === room
    ? plan
    : { ...plan, originClass: row.class_id, classId: room, corrections: [] };
};
export const planView = (row: any) => ({
  id: row.id,
  classId: row.class_id,
  studentId: row.student_id,
  subject: row.subject,
  document: row.document,
  updatedAt: row.updated_at,
  corrections: row.corrections ?? [],
});
export const attemptView = (row: any) => ({
  ...row.document,
  id: row.id,
  classId: row.class_id,
  studentId: row.student_id,
  subject: row.subject,
  submittedAt: row.submitted_at,
  marks: row.marks ?? undefined,
  feedback: row.feedback ?? undefined,
  markedAt: row.marked_at ?? undefined,
});
const forbidden = () => json({ error: 'You do not have access to this record.' }, 403);
const conflict = () => json({ error: 'This record has changed. Reload before trying again.' }, 409);
export async function studyRequest(
  client: SupabaseClient,
  user: User,
  roster: Map<string, Enrolment & { status?: string }>,
  raw: unknown,
  skills: Map<string, { subject: string }>,
  school?: string,
) {
  const input = schema.parse(raw);
  const student = user.role === 'Student';
  const allowed = (row: any) =>
    roster.get(row.student_id)?.classId === row.class_id &&
    manages(user, row.class_id, row.subject);
  if (!user.active) return forbidden();
  if (input.action === 'plans' || input.action === 'bece-history') {
    const plans = input.action === 'plans';
    if ((student && plans) || (student && !user.studentId)) return forbidden();
    const output = [];
    for (let i = 0; ; i += 500) {
      let query = client
        .from(plans ? 'learning_support_plans' : 'bece_attempts')
        .select('*')
        .order(plans ? 'updated_at' : 'submitted_at', { ascending: false })
        .order('id');
      if (student) query = query.eq('student_id', user.studentId!);
      else if (user.role === 'Teacher') {
        if (!user.classes.length) return json([]);
        const rooms = new Set(user.classes);
        if (plans)
          for (const pupil of roster.values())
            if (user.classes.includes(pupil.classId))
              for (const move of pupil.classHistory ?? []) rooms.add(move.from);
        query = query.in('class_id', [...rooms]);
      }
      const { data, error } = await query.range(i, i + 499);
      if (error) throw error;
      for (const row of data) {
        if (plans) {
          const pupil = roster.get(row.student_id),
            room = handoverRoom(pupil, row.class_id);
          if (
            room &&
            manages(user, room, row.subject) &&
            (room === row.class_id || row.document.kind !== 'decision')
          )
            output.push(carriedPlan(row, room));
        } else if (student ? row.student_id === user.studentId : allowed(row))
          output.push(attemptView(row));
      }
      if (data.length < 500) return json(output);
    }
  }
  if (input.action === 'bece-submit') {
    const s = input.attempt;
    const pupil = user.studentId && roster.get(user.studentId);
    if (!student || !pupil) return forbidden();
    if (!validSubmission(s))
      return json({ error: 'Invalid practice paper or version. Start a new paper.' }, 400);
    const { id, subject, ...responses } = s;
    const reviewFlags: string[] = [];
    if (s.mode === 'mock') {
      const status = (await reviews(school, subject))[formOf(s.questions[0])];
      if (status.flagged) reviewFlags.push('Form flagged by school');
      else if (status.approvals < 2) reviewFlags.push('Provisional form');
    }
    const c = s.conditions;
    if (!c) reviewFlags.push('Time unverified');
    else {
      if (c.resumed) reviewFlags.push('Resumed');
      if (c.offline) reviewFlags.push('Offline finish');
      if (c.clockChanged || c.completed < c.started || c.completed > Date.now() + 60000)
        reviewFlags.push('Check device clock');
      if (Date.now() - c.completed > 120000) reviewFlags.push('Delayed upload');
      if (s.mode === 'mock') {
        if (c.extra) reviewFlags.push('Extra time');
        const duration = paperFor(subject)!.minutes * 60000 * (c.extra ? 1.5 : 1);
        if (
          !c.deadline ||
          Math.abs(c.deadline - c.started - duration) > 2000 ||
          c.completed > c.deadline + 2000
        )
          reviewFlags.push('Check time limit');
      }
    }
    const { error } = await client.from('bece_attempts').upsert(
      {
        id,
        student_id: user.studentId,
        class_id: pupil.classId,
        subject,
        document: { ...responses, reviewFlags, correct: grade(s) },
      },
      { onConflict: 'id', ignoreDuplicates: true },
    );
    if (error) throw error;
    const saved = await client
      .from('bece_attempts')
      .select('*')
      .eq('id', id)
      .eq('student_id', user.studentId!)
      .single();
    if (saved.error) throw saved.error;
    if (saved.data.student_id !== user.studentId) return forbidden();
    return json(attemptView(saved.data));
  }
  if (student) return forbidden();
  if (input.action === 'save-plan') {
    const p = input.plan;
    const d = p.document;
    const row = { id: p.id, class_id: p.classId, student_id: p.studentId, subject: p.subject };
    if (
      roster.get(p.studentId)?.status !== 'Active' ||
      !allowed(row) ||
      skills.get(d.skillId)?.subject !== p.subject
    )
      return forbidden();
    const checks =
      d.kind === 'check' ? [d.result] : d.kind === 'decision' ? [] : [d.reassessment, d.retention];
    if (checks.some((r) => r?.itemIds?.some((item) => worksheetSkills.get(item) !== d.skillId)))
      return json(
        { error: 'The worksheet items do not match the selected curriculum indicator.' },
        400,
      );
    const today = new Date().toISOString().slice(0, 10);
    if (
      d.kind === 'support' &&
      d.review?.priorId &&
      (d.review.priorId === d.skillId || skills.get(d.review.priorId)?.subject !== p.subject)
    )
      return forbidden();
    if (d.kind === 'check' && d.result.feedback) return forbidden();
    if (d.kind === 'check' && d.result.mapping) {
      const m = d.result.mapping;
      if (m.assignmentId || m.slot || m.year || d.result.itemIds || d.result.missedIds)
        return forbidden();
      if (m.activity === 'BECE mock') {
        if (!m.attemptId || !m.questions || input.reason || p.updatedAt) return forbidden();
        const attempt = await client
          .from('bece_attempts')
          .select('*')
          .eq('id', m.attemptId)
          .eq('student_id', p.studentId)
          .eq('class_id', p.classId)
          .maybeSingle();
        if (attempt.error) throw attempt.error;
        const a = attempt.data && attemptView(attempt.data);
        if (
          !a ||
          beceSubject(a.subject) !== p.subject ||
          !manages(user, p.classId, a.subject) ||
          a.mode !== 'mock' ||
          a.reviewFlags?.includes('Form flagged by school') ||
          a.version !== version ||
          a.submittedAt.slice(0, 10) !== d.result.date ||
          new Set(m.questions).size !== m.questions.length ||
          m.questions.some(
            (i) => !a.questions.includes(i) || a.answers[a.questions.indexOf(i)] == null,
          ) ||
          m.questions.length !== d.result.total ||
          m.questions.filter((i) => a.answers[a.questions.indexOf(i)] === 0).length !==
            d.result.correct
        )
          return forbidden();
      } else if (m.attemptId || m.questions) return forbidden();
    }
    if (d.kind === 'support' && (d.reassessment?.mapping || d.retention?.mapping))
      return forbidden();
    if (d.kind === 'decision') {
      if (
        !id.safeParse(d.ownerId).success ||
        d.start > d.review ||
        !schoolDay(d.start) ||
        !schoolDay(d.review) ||
        (d.purpose !== 'Baseline' && !d.evidenceAt) ||
        (d.purpose === 'Mastery') !==
          ['Mastery confirmed', 'More evidence needed'].includes(d.route) ||
        (d.purpose === 'Handover') !== (d.route === 'Transfer support') ||
        (d.purpose === 'Handover' && (user.role !== 'Administrator' || user.id === d.ownerId)) ||
        (d.purpose === 'Mastery' && d.ownerId !== user.id) ||
        (d.purpose === 'Baseline') !== (d.route === 'Baseline check')
      )
        return json({ error: 'Check the evidence, route and school dates.' }, 400);
      if (d.ownerId !== user.id) {
        if (user.role !== 'Administrator') return forbidden();
        const owner = await client
          .from('profiles')
          .select('id,role,full_name,active,classes,class_allowed_subjects')
          .eq('id', d.ownerId)
          .maybeSingle();
        if (owner.error) throw owner.error;
        if (
          !owner.data ||
          owner.data.role !== 'Teacher' ||
          !manages(profileUser(owner.data), p.classId, p.subject)
        )
          return forbidden();
      }
    }
    if (
      d.kind === 'support' &&
      ((d.teachOn && (d.teachOn < d.reviewedOn || d.teachOn >= d.reassessOn)) ||
        d.moves?.some(
          (m) =>
            m.on > today ||
            m.to <= m.from ||
            m.to <= m.on ||
            !schoolDay(m.to) ||
            (m.reason === 'Learner absent' && m.on < m.from),
        ))
    )
      return json({ error: 'Check the lesson and rescheduling dates.' }, 400);
    if (d.kind === 'check' && d.result.date > today)
      return json({ error: 'Use a diagnostic date up to today.' }, 400);
    if (
      d.kind === 'support' &&
      (d.reviewedOn > today ||
        d.baseline.date > d.reviewedOn ||
        d.baseline.studentId !== p.studentId ||
        d.baseline.skillId !== d.skillId ||
        ![
          'Diagnostic',
          'Learning Hub',
          'Retention',
          'Reassessment',
          evidenceSource(d.baseline),
        ].includes(String(d.baseline.source)) ||
        d.reassessOn <= d.reviewedOn ||
        (d.deliveredOn &&
          (d.deliveredOn < d.reviewedOn ||
            d.deliveredOn > today ||
            d.deliveredOn >= d.reassessOn)) ||
        Date.parse(d.retainOn) - Date.parse(d.reassessment?.date ?? d.reassessOn) < 14 * 86400000 ||
        (d.reassessment &&
          (!d.deliveredOn || d.reassessment.date < d.reassessOn || d.reassessment.date > today)) ||
        (d.retention &&
          (!d.reassessment || d.retention.date < d.retainOn || d.retention.date > today)))
    )
      return json({ error: 'Check the intervention dates and sequence.' }, 400);
    const { data, error } = await client.rpc('save_recovery_evidence', {
      actor: user.id,
      operation: input.operationId ?? crypto.randomUUID(),
      entry: p,
      reason: input.reason ?? null,
    });
    if (error?.code === '23505' || error?.code === 'PT409') return conflict();
    if (error) throw error;
    return json(carriedPlan(data, p.classId));
  }
  const record = await client.from('bece_attempts').select('*').eq('id', input.id).maybeSingle();
  if (record.error) throw record.error;
  const r = record.data;
  if (!r || !allowed(r)) return forbidden();
  if (r.document.version !== version || !validMarks(r.subject, r.document.written, input.marks))
    return json({ error: 'Check the marking scheme and maximum score.' }, 400);
  if (r.document.moderation) return conflict();
  if (input.moderate) {
    if (!r.marks || !r.marked_by || r.marked_by === user.id || !input.feedback || !input.markedAt)
      return json(
        { error: 'Moderation needs a different teacher, an existing mark and written feedback.' },
        403,
      );
  } else if (r.marks && r.marked_by && r.marked_by !== user.id)
    return json({ error: 'Use second marking to review another teacher’s mark.' }, 403);
  let query = client
    .from('bece_attempts')
    .update({
      ...(input.moderate
        ? {
            document: {
              ...r.document,
              moderation: { prior: r.marks, feedback: r.feedback ?? '', markedAt: r.marked_at },
            },
          }
        : {}),
      marks: input.marks,
      feedback: input.feedback,
      marked_at: new Date().toISOString(),
      marked_by: user.id,
    })
    .eq('id', input.id);
  query = input.markedAt ? query.eq('marked_at', input.markedAt) : query.is('marked_at', null);
  const { data, error } = await query.select('*').maybeSingle();
  if (error) throw error;
  return data ? json(attemptView(data)) : conflict();
}
