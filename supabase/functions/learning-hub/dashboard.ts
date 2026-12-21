import type { SupabaseClient } from '@supabase/supabase-js';
import type { User } from '../../../src/data.ts';
import {
  handoverRoom,
  type Enrolment,
  profileAccess,
} from '../../../src/learnerProfile/permissions.ts';
import { json } from '../_shared/http.ts';
import { carriedPlan, planView } from './study.ts';
import { learnerSkills, openSince } from '../../../src/learnerProfile/skillsModel.ts';
import type { HubAttempt } from '../../../src/learningHub/types.ts';

type Pupil = Enrolment & { id: string; classId: string; status: string };

// Reuse the profile's subject permissions, but only schedule work for the current class.
// The caller cannot choose the roster or supply a list of pupils.
export async function dashboardRequest(
  client: SupabaseClient,
  user: User,
  roster: Pupil[],
  skills: Map<string, { subject: string }>,
  rows: (query: () => unknown) => Promise<any[]>,
  taught: import('../../../src/interventions/decisions.ts').Taught[] = [],
) {
  if (!user.active || !['Teacher', 'Administrator'].includes(user.role))
    return json({ error: 'Teaching staff access required.' }, 403);
  const pupils = roster
    .filter((s) => s.status === 'Active' && profileAccess(user, s.classId))
    .map(({ id, classId }) => ({ id, classId }));
  const rooms = new Map(pupils.map((p) => [p.id, p.classId]));
  const members = new Map(roster.filter((s) => rooms.has(s.id)).map((s) => [s.id, s]));
  const allowed = (r: any) => {
    const room = handoverRoom(members.get(r.student_id), r.class_id);
    return !!room && !!r.subject && profileAccess(user, room, r.subject);
  };
  const plans = [],
    family = [],
    attempts = [],
    gapStarts = [];
  const asOf = new Date().toISOString();
  async function collect(batch: string[]) {
    const read = (table: string, columns: string) =>
      rows(() => client.from(table).select(columns).in('student_id', batch).order('id'));
    const base = 'id,student_id,class_id,subject,document';
    const [support, entries, practice] = await Promise.all([
      read('learning_support_plans', base + ',updated_at,corrections'),
      read('learner_family_entries', base),
      read(
        'learning_hub_attempts',
        'id,student_id,lesson_id,assignment_id,correct,total,score,created_at',
      ),
    ]);
    const visiblePlans = support.filter(allowed).flatMap<ReturnType<typeof planView>>((r) => {
      const d = r.document;
      if (skills.get(d?.skillId)?.subject !== r.subject) return [];
      // Refresh reminder identity after a correction, without downloading private reasons.
      const room = rooms.get(r.student_id)!;
      if (room !== r.class_id && d.kind === 'decision') return [];
      const plan = {
        ...carriedPlan(r, room),
        corrections: [],
        correctedAt: r.corrections?.at(-1)?.at,
      };
      if (d.kind === 'withdrawn')
        return [{ ...plan, document: { kind: d.kind, skillId: d.skillId, previous: d.previous } }];
      if (d.kind === 'decision') return [plan];
      if (d.kind === 'check')
        return [{ ...plan, document: { kind: d.kind, skillId: d.skillId, result: d.result } }];
      if (d.kind !== 'support' || typeof d.lesson !== 'string' || typeof d.reviewedBy !== 'string')
        return [];
      // Neither lesson drafts nor teacher names belong in the offline queue.
      const {
        kind,
        skillId,
        baseline,
        reviewedOn,
        reassessOn,
        retainOn,
        deliveredOn,
        reassessment,
        retention,
      } = d;
      return [
        {
          ...plan,
          document: {
            kind,
            skillId,
            baseline,
            reviewedOn,
            reassessOn,
            retainOn,
            deliveredOn,
            reassessment,
            retention,
            ownerId: room === r.class_id ? d.ownerId : undefined,
            teachOn: d.teachOn,
            lesson: '',
            reviewedBy: '',
          },
        },
      ];
    });
    const visibleEntries = entries.filter(allowed).flatMap((r) => {
      const d = r.document;
      if (
        !d ||
        (!['Activity', 'Response'].includes(d.kind) && !d.delivery) ||
        d.id !== r.id ||
        d.studentId !== r.student_id ||
        d.classId !== r.class_id ||
        d.subject !== r.subject
      )
        return [];
      const { id, studentId, classId, year, subject, skillId, planId, kind, date, due, replyTo } =
        d;
      return [
        {
          id,
          studentId,
          classId: rooms.get(studentId)!,
          year,
          subject,
          skillId,
          planId,
          kind,
          date,
          due,
          replyTo,
          ...(d.callOn && r.class_id === rooms.get(studentId) ? { callOn: d.callOn } : {}),
          ...(d.delivery ? { delivery: d.delivery, channel: d.channel } : {}),
        },
      ];
    });
    // Calculate the age before reducing the history to a single result for the client.
    const latest = new Map<string, HubAttempt>();
    const history = new Map<string, HubAttempt[]>();
    for (const r of practice) {
      const room = rooms.get(r.student_id),
        skill = skills.get(r.lesson_id);
      if (
        !room ||
        !skill ||
        !profileAccess(user, room, skill.subject) ||
        !(Date.parse(r.created_at) <= Date.parse(asOf)) ||
        !Number.isInteger(r.correct) ||
        !Number.isInteger(r.total) ||
        r.total < 1 ||
        r.correct < 0 ||
        r.correct > r.total
      )
        continue;
      const key = JSON.stringify([r.student_id, r.lesson_id]);
      const attempt: HubAttempt = {
        id: r.id,
        studentId: r.student_id,
        lessonId: r.lesson_id,
        assignmentId: r.assignment_id,
        createdAt: r.created_at,
        correct: r.correct,
        total: r.total,
        score: r.score,
      };
      const previous = latest.get(key);
      if (!previous || Date.parse(previous.createdAt) < Date.parse(attempt.createdAt))
        latest.set(key, attempt);
      const list = history.get(r.student_id) ?? [];
      list.push(attempt);
      history.set(r.student_id, list);
    }
    const starts = batch.flatMap((id) => {
      const records = learnerSkills(
        { id },
        visiblePlans.filter((p) => p.studentId === id),
        history.get(id) ?? [],
        asOf.slice(0, 10),
      );
      return records.flatMap((row) => {
        const since = openSince(row);
        return since ? [{ studentId: id, skillId: row.skill.id, since }] : [];
      });
    });
    return {
      plans: visiblePlans,
      family: visibleEntries,
      attempts: Array.from(latest.values()),
      gapStarts: starts,
    };
  }
  for (let i = 0; i < pupils.length; i += 96) {
    const jobs = [];
    for (let j = i; j < Math.min(i + 96, pupils.length); j += 32)
      jobs.push(collect(pupils.slice(j, j + 32).map((p) => p.id)));
    for (const batch of await Promise.all(jobs)) {
      plans.push(...batch.plans);
      family.push(...batch.family);
      attempts.push(...batch.attempts);
      gapStarts.push(...batch.gapStarts);
    }
  }
  return json({ asOf, pupils, plans, family, attempts, gapStarts, taught });
}
