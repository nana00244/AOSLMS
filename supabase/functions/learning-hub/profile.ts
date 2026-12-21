import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { json } from '../_shared/http.ts';
import { classSubjects, type User } from '../../../src/data.ts';
import { familySchema, validReply } from '../../../src/learnerProfile/familyModel.ts';
import {
  handoverRoom,
  archivedMarks,
  profileAccess,
  visibleRecord,
} from '../../../src/learnerProfile/permissions.ts';
import { carriedPlan, planView, attemptView } from './study.ts';

const text = z.string().trim().min(1).max(200);
const request = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('learner-profile'), studentId: text, classId: text }),
  z.strictObject({ action: z.literal('family-entry'), entry: familySchema }),
]);
const denied = () =>
  json({ error: 'This learner or subject is outside your current assignment.' }, 403);
export async function profileRequest(
  client: SupabaseClient,
  user: User,
  raw: unknown,
  skills: Map<string, { subject: string }>,
) {
  const input = request.parse(raw);
  const { studentId, classId } = input.action === 'learner-profile' ? input : input.entry;
  if (!profileAccess(user, classId)) return denied();
  // Take the class and identity from the current roster even on an offline replay.
  const roster = await client
    .from('workspace_entries')
    .select('value')
    .eq('section', 'students')
    .eq('value->>id', studentId)
    .maybeSingle();
  if (roster.error) throw roster.error;
  if (!roster.data || roster.data.value.classId !== classId) return denied();
  const pupil = roster.data.value;
  const previous = (room: string) => room !== classId && !!handoverRoom(pupil, room);
  const journal = () => client.from('learner_family_entries');
  if (input.action === 'family-entry') {
    const e = input.entry;
    if (!profileAccess(user, classId, e.subject)) return denied();
    const settings = await client
      .from('workspace_entries')
      .select('value')
      .eq('section', 'settings')
      .eq('entry_key', 'o:year')
      .single();
    if (settings.error) throw settings.error;
    if (settings.data.value !== e.year)
      return json({ error: 'This entry belongs to another school year.' }, 409);
    if (
      e.callOn ||
      ((e.kind === 'Activity' || e.delivery) && ['Phone', 'SMS'].includes(e.channel))
    ) {
      const latest = (await history('learner_family_entries', 'created_at')).find(
        (r) => r.class_id === classId && r.document?.preference,
      );
      const consent = latest?.document.preference;
      if (
        !consent?.permission ||
        consent.access === 'No phone' ||
        (e.channel === 'SMS' && consent.access === 'Shared phone')
      )
        return denied();
    }
    if (e.replyTo || e.delivery) {
      const other = await journal()
        .select('document')
        .eq('id', e.replyTo ?? e.delivery!.activity)
        .eq('student_id', studentId)
        .maybeSingle();
      if (other.error) throw other.error;
      const original = other.data?.document;
      if (
        !original ||
        (!visibleRecord(user, studentId, classId, original) &&
          !(
            previous(original.classId) &&
            original.studentId === studentId &&
            profileAccess(user, classId, original.subject)
          )) ||
        (e.delivery && (original.year !== e.year || original.classId !== e.classId)) ||
        !validReply({ ...e, replyTo: e.replyTo ?? e.delivery?.activity }, original)
      )
        return denied();
    } else {
      if (
        e.skillId
          ? skills.get(e.skillId)?.subject !== e.subject
          : !classSubjects(classId).includes(e.subject) &&
            ![...skills.values()].some((s) => s.subject === e.subject)
      )
        return denied();
      if (e.planId) {
        const plan = await client
          .from('learning_support_plans')
          .select('document,class_id')
          .eq('id', e.planId)
          .eq('student_id', studentId)
          .eq('subject', e.subject)
          .maybeSingle();
        if (plan.error) throw plan.error;
        if (
          !handoverRoom(pupil, plan.data?.class_id) ||
          plan.data?.document?.kind !== 'support' ||
          plan.data.document.skillId !== e.skillId
        )
          return denied();
      }
    }
    const result = await journal().insert({
      id: e.id,
      student_id: studentId,
      class_id: classId,
      subject: e.subject,
      created_by: user.id,
      document: e,
    });
    if (result.error) {
      if (result.error.code !== '23505') throw result.error;
      const prior = await journal()
        .select('document')
        .eq('id', e.id)
        .eq('created_by', user.id)
        .maybeSingle();
      if (prior.error) throw prior.error;
      if (
        !prior.data ||
        JSON.stringify(familySchema.parse(prior.data.document)) !== JSON.stringify(e)
      )
        return json({ error: 'Entry already exists with different details.' }, 409);
    }
    return json(e);
  }
  async function history(table: string, date: string) {
    const all: any[] = [];
    for (let offset = 0; ; offset += 500) {
      const result = await client
        .from(table)
        .select('*')
        .eq('student_id', studentId)
        .order(date, { ascending: false })
        .order('id')
        .range(offset, offset + 499);
      if (result.error) throw result.error;
      all.push(...result.data);
      if (result.data.length < 500) return all;
    }
  }
  const [plans, bece, practice, family, archives] = await Promise.all([
    history('learning_support_plans', 'updated_at'),
    history('bece_attempts', 'submitted_at'),
    history('learning_hub_attempts', 'created_at'),
    history('learner_family_entries', 'created_at'),
    user.role === 'Administrator'
      ? client.rpc('learner_grade_sources', { actor: user.id, pupil: studentId })
      : { data: [], error: null },
  ]);
  if (archives.error) throw archives.error;
  const visible = (row: any) =>
    visibleRecord(user, studentId, classId, {
      studentId: row.student_id,
      classId: row.class_id,
      subject: row.subject,
    });
  return json({
    studentId,
    classId,
    plans: plans.flatMap((r) => {
      if (
        previous(r.class_id) &&
        r.student_id === studentId &&
        profileAccess(user, classId, r.subject)
      ) {
        if (r.document?.kind === 'decision') return [];
        return [carriedPlan(r, classId)];
      }
      return visible(r) ? [planView(r)] : [];
    }),
    recommendations: plans
      .filter(
        (r) =>
          r.student_id === studentId &&
          previous(r.class_id) &&
          profileAccess(user, classId, r.subject) &&
          r.document?.kind === 'decision',
      )
      .map((r) => ({
        subject: r.subject,
        skillId: r.document.skillId,
        from: r.class_id,
        reason: r.document.reason,
        route: r.document.route,
        year: r.document.year,
      })),
    bece: bece.filter(visible).map(attemptView),
    contact: family
      .filter((r) => r.class_id === classId && r.document?.preference)
      .map((r) => r.document)

      .map(({ preference, language, channel, id }) => ({ preference, language, channel, id }))[0],
    family: family.flatMap((r) => {
      if (
        previous(r.class_id) &&
        r.student_id === studentId &&
        profileAccess(user, classId, r.subject)
      ) {
        const d = r.document;
        if (
          d?.studentId !== studentId ||
          d.classId !== r.class_id ||
          d.subject !== r.subject ||
          d.kind === 'Conversation'
        )
          return [];
        return [{ ...d, originClass: r.class_id, classId }];
      }
      return visible(r) ? [r.document] : [];
    }),
    years: archivedMarks(studentId, archives.data ?? []),
    attempts: practice
      .filter((r) => {
        const skill = skills.get(r.lesson_id);
        return skill && profileAccess(user, classId, skill.subject);
      })
      .map((r) => ({
        id: r.id,
        lessonId: r.lesson_id,
        assignmentId: r.assignment_id,
        studentId,
        correct: r.correct,
        total: r.total,
        score: r.score,
        createdAt: r.created_at,
      })),
    asOf: new Date().toISOString(),
  });
}
