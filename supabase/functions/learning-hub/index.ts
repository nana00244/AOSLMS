import { researchRequest } from './research.ts';
import { authenticate, json, serveApi, readJson, errorResponse } from '../_shared/http.ts';
import type { HubLesson } from '../../../src/learningHub/types.ts';
import catalog from './lesson-catalog.json' with { type: 'json' };
import { gradePractice, learnerLesson, manages, profileUser, requestSchema } from './rules.ts';

import { examReview, outcomes } from './outcomes.ts';
import { studyRequest, studyActions } from './study.ts';
import { profileRequest } from './profile.ts';
import { dashboardRequest } from './dashboard.ts';
import { reviewRequest } from './reviews.ts';
import { plannerRequest } from './planner.ts';
import { paperIndicators } from '../../../src/recovery/paper.ts';
import bank from './adaptive.ts';
import type { NaccaQuestion } from '../../../src/nacca/types.ts';
import { evaluateAnswer } from '../../../src/nacca/answerChecker.ts';
import { indicatorLessonId } from '../../../src/learningHub/indicatorLessonId.ts';
const indicators = new Map(bank.indicators.map((i) => [indicatorLessonId(i.subject, i.code), i]));
const recoveryIndicators = new Map([
  ...indicators,
  ...paperIndicators.map(
    (i) => [indicatorLessonId(i.subject, i.code), { code: i.code, subject: i.subject }] as const,
  ),
]);
const questions = new Map(bank.questions.map((q) => [q.id, q]));
const catalogBytes = Uint8Array.from(atob(catalog), (char) => char.charCodeAt(0));
const catalogStream = new Blob([catalogBytes])
  .stream()
  .pipeThrough(new DecompressionStream('gzip'));
const hubLessons: HubLesson[] = await new Response(catalogStream).json();

const assignmentView = (r: any) => ({
  id: r.id,
  lessonId: r.lesson_id,
  classId: r.class_id,
  studentIds: r.student_ids,
  dueDate: r.due_date,
  createdBy: r.created_by,
  createdAt: r.created_at,
});
const activityView = (r: any) => ({
  id: r.id,
  lessonId: r.lesson_id,
  studentId: r.student_id,
  assignmentId: r.assignment_id,
  createdAt: r.created_at,
  ...(r.attempt_count === undefined
    ? {}
    : { attemptCount: r.attempt_count, scoreSum: r.score_sum }),
  ...(r.score === undefined ? {} : { score: r.score, correct: r.correct, total: r.total }),
});

// Read every page explicitly: PostgREST's default row limit must not silently truncate analytics.
async function rows(query: () => any) {
  const all: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const result = await query().range(offset, offset + 999);
    if (result.error) throw result.error;
    all.push(...result.data);
    if (result.data.length < 1000) return all;
  }
}

serveApi(async (request) => {
  if (request.method === 'OPTIONS') return json({});
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const { client, profile, authUser } = await authenticate(request, 'learning-hub');
    const user = profileUser(profile);
    if (!['Administrator', 'Teacher', 'Student'].includes(user.role))
      return json({ error: 'Learning Hub access is unavailable for this role' }, 403);
    const raw = await readJson(request, 1024 * 1024);
    const school = authUser?.app_metadata?.aos_school;
    if (raw?.action === 'lesson-research')
      return await researchRequest(user, raw, recoveryIndicators);
    if (raw?.action === 'exam-forms') return await examReview(user, school, raw);
    if (raw?.action === 'impact-history') return await outcomes(user, school, raw, client);
    if (raw?.action === 'save-impact' && user.role !== 'Administrator')
      return json({ error: 'Administrator required.' }, 403);
    if (raw?.action === 'intervention-reviews') return await reviewRequest(client, user, raw);
    if (raw?.action === 'learner-profile' || raw?.action === 'family-entry')
      return await profileRequest(client, user, raw, recoveryIndicators);
    if (
      raw &&
      typeof raw === 'object' &&
      'action' in raw &&
      String(raw.action).startsWith('planner-')
    )
      return await plannerRequest(client, user, raw, recoveryIndicators);
    // The hub only needs enrolment. Reconstructing the entire workspace also loads every
    // grade and attachment and can time out before a learner can open an assignment.
    const roster: (import('../../../src/learnerProfile/permissions.ts').Enrolment & {
      id: string;
      status: string;
    })[] = await rows(() =>
      client
        .from('workspace_entries')
        .select(
          'id:value->>id,classId:value->>classId,status:value->>status,classHistory:value->classHistory',
        )
        .eq('section', 'students')
        .order('entry_key'),
    );
    if (raw?.action === 'intervention-dashboard' || raw?.action === 'save-impact') {
      if (!user.active || !['Teacher', 'Administrator'].includes(user.role))
        return json({ error: 'Teaching staff access required.' }, 403);
      const lessons = await rows(() =>
        client
          .from('teaching_plans')
          .select('id,class_id,subject,school_year,term,taught_on,document')
          .eq('status', 'taught')
          .order('id'),
      );
      const taught = lessons
        .filter(
          (r) =>
            r.taught_on &&
            manages(user, r.class_id, r.subject) &&
            recoveryIndicators.get(r.document?.skillId)?.subject === r.subject,
        )
        .map((r) => ({
          classId: r.class_id,
          subject: r.subject,
          year: r.school_year,
          term: r.term,
          date: r.taught_on,
          skillId: r.document.skillId,
        }));
      const result = await dashboardRequest(client, user, roster, recoveryIndicators, rows, taught);
      return raw.action === 'save-impact'
        ? await outcomes(user, school, raw, client, result)
        : result;
    }
    const rosterById = new Map(roster.map((s) => [s.id, s]));
    const student = roster.find((s) => s.id === user.studentId);
    if (user.role === 'Student' && !student)
      return json({ error: 'Your account must be linked to an existing student record' }, 403);
    if (raw && typeof raw === 'object' && 'action' in raw && studyActions.has(String(raw.action)))
      return await studyRequest(client, user, rosterById, raw, recoveryIndicators, school);
    const input = requestSchema.parse(raw);
    const [custom, assignments] = await Promise.all([
      rows(() => client.from('learning_hub_lessons').select('*').order('id')),
      rows(() => client.from('learning_hub_assignments').select('*').order('id')),
    ]);
    const lessons: HubLesson[] = [
      ...hubLessons,
      ...custom.map((l) => ({ ...l.document, id: l.id })),
    ];
    const lessonById = new Map(lessons.map((l) => [l.id, l]));
    const visibleAssignments = assignments.filter((a) => {
      const lesson = lessonById.get(a.lesson_id) ?? indicators.get(a.lesson_id);
      if (!lesson) return false;
      return user.role === 'Student'
        ? a.student_ids.includes(student!.id) && a.class_id === student!.classId
        : manages(user, a.class_id, lesson.subject);
    });
    const builtinIds = new Set(hubLessons.map((l) => l.id));
    const assignedLessonIds = new Set(visibleAssignments.map((a) => a.lesson_id));
    const visibleAssignmentIds = new Set(visibleAssignments.map((a) => a.id));
    const visibleLessons = lessons.filter(
      (l) =>
        builtinIds.has(l.id) ||
        user.role === 'Administrator' ||
        (user.role === 'Teacher' &&
          custom.some((c) => c.id === l.id && c.created_by === user.id)) ||
        assignedLessonIds.has(l.id),
    );
    const visibleLessonIds = new Set(visibleLessons.map((l) => l.id));
    if (input.action === 'load') {
      const visibleActivity = (r: any) => {
        const lesson = lessonById.get(r.lesson_id);
        const owner = rosterById.get(r.student_id);
        const subject = lesson?.subject ?? indicators.get(r.lesson_id)?.subject;
        if (
          !owner ||
          !subject ||
          (!visibleLessonIds.has(r.lesson_id) && !indicators.has(r.lesson_id))
        )
          return false;
        if (r.assignment_id && !visibleAssignmentIds.has(r.assignment_id)) return false;
        return user.role === 'Student'
          ? r.student_id === student!.id
          : manages(user, owner.classId, subject);
      };
      // Derive scope from the authenticated roster only. A client cannot supply pupil IDs.
      const attempts: ReturnType<typeof activityView>[] = [];
      const readings: ReturnType<typeof activityView>[] = [];
      const collect = (page: { attempts: any[]; readings: any[] }) => {
        for (const row of page.attempts) if (visibleActivity(row)) attempts.push(activityView(row));
        for (const row of page.readings) if (visibleActivity(row)) readings.push(activityView(row));
      };
      const byClass = new Map<string, string[]>();
      for (const pupil of roster) {
        if (user.role === 'Student' && pupil.id !== student!.id) continue;
        if (user.role === 'Teacher' && !user.classes.includes(pupil.classId)) continue;
        const ids = byClass.get(pupil.classId) ?? [];
        ids.push(pupil.id);
        byClass.set(pupil.classId, ids);
      }
      const work: (() => Promise<void>)[] = [];
      for (const [classId, ids] of byClass) {
        const compact = input.summary && user.role !== 'Student';
        const allowed = compact
          ? [...new Set([...visibleLessonIds, ...indicators.keys()])].filter((id) =>
              manages(user, classId, (lessonById.get(id) ?? indicators.get(id))!.subject),
            )
          : [];
        for (let start = 0; start < ids.length; start += 32) {
          const batch = ids.slice(start, start + 32);
          work.push(async () => {
            if (compact) {
              if (!allowed.length) return;
              const { data, error } = await client.rpc('hub_activity_summary', {
                pupil_ids: batch,
                lesson_ids: allowed,
                assignment_ids: [...visibleAssignmentIds],
              });
              if (error) throw error;
              collect(data);
            } else {
              // Keep full personal history and backwards compatibility with older installed apps.
              const scoped = (table: string) =>
                rows(() => client.from(table).select('*').in('student_id', batch).order('id'));
              const [attempts, readings] = await Promise.all([
                scoped('learning_hub_attempts'),
                scoped('learning_hub_readings'),
              ]);
              collect({ attempts, readings });
            }
          });
        }
      }
      for (let i = 0; i < work.length; i += 3)
        await Promise.all(work.slice(i, i + 3).map((task) => task()));
      // Updated clients already ship the built-in lessons for offline use.
      const requestedLessons = input.summary
        ? visibleLessons.filter((l) => !builtinIds.has(l.id))
        : visibleLessons;
      return json({
        lessons: user.role === 'Student' ? requestedLessons.map(learnerLesson) : requestedLessons,
        assignments: visibleAssignments.map((a) =>
          assignmentView({
            ...a,
            student_ids:
              user.role === 'Student'
                ? [student!.id]
                : a.student_ids.filter((id: string) => {
                    const pupil = rosterById.get(id);
                    return (
                      pupil &&
                      manages(
                        user,
                        pupil.classId,
                        (lessonById.get(a.lesson_id) ?? indicators.get(a.lesson_id))!.subject,
                      )
                    );
                  }),
          }),
        ),
        attempts,
        readings,
      });
    }
    if (input.action === 'create-lesson') {
      if (
        user.role !== 'Administrator' &&
        !(
          user.role === 'Teacher' &&
          user.classes.some((classId) => manages(user, classId, input.lesson.subject))
        )
      )
        return json(
          { error: 'Only authorized teaching staff can create lessons for this subject' },
          403,
        );
      const result = await client
        .from('learning_hub_lessons')
        .insert({ document: input.lesson, created_by: user.id })
        .select('*')
        .single();
      if (result.error) throw result.error;
      return json({ ...result.data.document, id: result.data.id }, 201);
    }
    if (input.action === 'submit-adaptive') {
      const indicator = indicators.get(input.lessonId);
      if (user.role !== 'Student' || !student || !indicator)
        return json({ error: 'Practice unavailable' }, 403);
      if (
        input.assignmentId &&
        !visibleAssignments.some(
          (a) => a.id === input.assignmentId && a.lesson_id === input.lessonId,
        )
      )
        return json({ error: 'Assignment unavailable' }, 403);
      const ids = new Set<string>();
      let correct = 0;
      for (const response of input.responses) {
        const q = questions.get(response.questionId);
        if (
          !q ||
          q.subject !== indicator.subject ||
          q.indicator_code !== indicator.code ||
          !['mcq', 'numeric', 'short_answer'].includes(q.type) ||
          ids.has(q.id)
        )
          return json({ error: 'Invalid practice question' }, 400);
        ids.add(q.id);
        const question = {
          ...q,
          options: q.optionCount ? Array(q.optionCount).fill('') : undefined,
        } as NaccaQuestion;
        // A skipped question has no answer fields. It still counts towards the denominator.
        const graded = evaluateAnswer(question, response);
        if (
          !graded.valid &&
          (response.selectedOption !== undefined ||
            response.numericInput !== undefined ||
            response.shortAnswerInput !== undefined)
        )
          return json({ error: 'Invalid practice response' }, 400);
        if (graded.isCorrect) correct++;
      }
      const total = ids.size;
      const saved = await client.from('learning_hub_attempts').upsert(
        {
          id: input.attemptId,
          student_id: student.id,
          lesson_id: input.lessonId,
          assignment_id: input.assignmentId ?? null,
          created_at: input.completedAt,
          correct,
          total,
          score: Math.round((correct * 100) / total),
        },
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (saved.error) throw saved.error;
      const row = await client
        .from('learning_hub_attempts')
        .select('*')
        .eq('id', input.attemptId)
        .eq('student_id', student.id)
        .eq('lesson_id', input.lessonId)
        .single();
      if (row.error) throw row.error;
      if (row.data.assignment_id !== (input.assignmentId ?? null) || row.data.total !== total)
        return json({ error: 'Attempt details do not match the previous submission.' }, 409);
      return json(activityView(row.data));
    }
    const lesson = visibleLessons.find((l) => l.id === input.lessonId);
    const indicator = indicators.get(input.lessonId);
    const activitySubject = lesson?.subject ?? indicator?.subject;
    if (!activitySubject) return json({ error: 'Lesson unavailable' }, 404);
    if (input.action === 'assign') {
      if (!manages(user, input.classId, activitySubject))
        return json({ error: 'You cannot assign this subject to this class' }, 403);
      const classStudents = roster.filter(
        (s) => s.classId === input.classId && (!input.operationId || s.status === 'Active'),
      );
      const studentIds = [...new Set(input.studentIds || classStudents.map((s) => s.id))];
      if (!studentIds.length || studentIds.some((id) => !classStudents.some((s) => s.id === id)))
        return json({ error: 'Choose students enrolled in the selected class' }, 400);
      const result = await client
        .from('learning_hub_assignments')
        .insert({
          ...(input.operationId ? { id: input.operationId } : {}),
          lesson_id: input.lessonId,
          class_id: input.classId,
          student_ids: studentIds,
          due_date: input.dueDate,
          created_by: user.id,
        })
        .select('*')
        .single();
      if (result.error?.code === '23505' && input.operationId) {
        const { data: prior, error } = await client
          .from('learning_hub_assignments')
          .select('*')
          .eq('id', input.operationId)
          .eq('created_by', user.id)
          .maybeSingle();
        if (error) throw error;
        if (
          !prior ||
          prior.lesson_id !== input.lessonId ||
          prior.class_id !== input.classId ||
          prior.due_date !== input.dueDate ||
          JSON.stringify(prior.student_ids) !== JSON.stringify(studentIds)
        )
          return json({ error: 'Assignment differs from the existing record.' }, 409);
        return json(assignmentView(prior));
      }
      if (result.error) throw result.error;
      return json(assignmentView(result.data), 201);
    }
    if (user.role !== 'Student' || !student)
      return json({ error: 'Only a student can record their own learning progress' }, 403);
    if (
      input.assignmentId &&
      !visibleAssignments.some(
        (a) =>
          a.id === input.assignmentId &&
          a.lesson_id === input.lessonId &&
          a.student_ids.includes(student.id),
      )
    )
      return json({ error: 'This assignment is not assigned to you' }, 403);
    const base = {
      lesson_id: input.lessonId,
      student_id: student.id,
      assignment_id: input.assignmentId || null,
    };
    if (input.action === 'complete-reading') {
      const result = await client.from('learning_hub_readings').upsert(base, {
        onConflict: 'student_id,lesson_id,assignment_id',
        ignoreDuplicates: true,
      });
      if (result.error) throw result.error;
      let query = client
        .from('learning_hub_readings')
        .select('*')
        .eq('student_id', student.id)
        .eq('lesson_id', input.lessonId);
      query = input.assignmentId
        ? query.eq('assignment_id', input.assignmentId)
        : query.is('assignment_id', null);
      const saved = await query.single();
      if (saved.error) throw saved.error;
      return json(activityView(saved.data));
    }
    if (!lesson) return json({ error: 'Use indicator practice for this lesson' }, 400);
    const graded = gradePractice(lesson, input.answers);
    const saved = await client
      .from('learning_hub_attempts')
      .insert({ ...base, score: graded.score, correct: graded.correct, total: graded.total })
      .select('*')
      .single();
    if (saved.error) throw saved.error;
    return json({ attempt: activityView(saved.data), feedback: graded.feedback }, 201);
  } catch (error) {
    return errorResponse(error, 'Learning request failed');
  }
});
