import { authenticate, json, serveApi, readJson, errorResponse } from '../_shared/http.ts';
import type { HubLesson } from '../../../src/learningHub/types.ts';
import catalog from './lesson-catalog.json' with { type: 'json' };
import { gradePractice, learnerLesson, manages, profileUser, requestSchema } from './rules.ts';

import bank from './adaptive-bank.json' with { type: 'json' };
import type { NaccaQuestion } from '../../../src/nacca/types.ts';
import { evaluateAnswer } from '../../../src/nacca/answerChecker.ts';
import { indicatorLessonId } from '../../../src/learningHub/indicatorLessonId.ts';
const indicators = new Map(bank.indicators.map((i) => [indicatorLessonId(i.subject, i.code), i]));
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
    if (all.length >= 100000)
      throw new Error('Learning history is too large to load. Contact the administrator.');
  }
}

serveApi(async (request) => {
  if (request.method === 'OPTIONS') return json({});
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const { client, profile } = await authenticate(request, 'learning-hub');
    const user = profileUser(profile);
    if (!['Administrator', 'Teacher', 'Student'].includes(user.role))
      return json({ error: 'Learning Hub access is unavailable for this role' }, 403);
    const input = requestSchema.parse(await readJson(request, 1024 * 1024));
    // The hub only needs enrolment. Reconstructing the entire workspace also loads every
    // grade and attachment and can time out before a learner can open an assignment.
    const roster: { id: string; classId: string }[] = await rows(() =>
      client
        .from('workspace_entries')
        .select('id:value->>id,classId:value->>classId')
        .eq('section', 'students')
        .order('entry_key'),
    );
    const student = roster.find((s) => s.id === user.studentId);
    if (user.role === 'Student' && !student)
      return json({ error: 'Your account must be linked to an existing student record' }, 403);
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
    const visibleLessons = lessons.filter(
      (l) =>
        hubLessons.some((b) => b.id === l.id) ||
        user.role === 'Administrator' ||
        (user.role === 'Teacher' &&
          custom.some((c) => c.id === l.id && c.created_by === user.id)) ||
        visibleAssignments.some((a) => a.lesson_id === l.id),
    );
    const visibleLessonIds = new Set(visibleLessons.map((l) => l.id));
    if (input.action === 'load') {
      const [attempts, readings] = await Promise.all([
        rows(() => client.from('learning_hub_attempts').select('*').order('id')),
        rows(() => client.from('learning_hub_readings').select('*').order('id')),
      ]);
      const visibleActivity = (r: any) => {
        const lesson = lessonById.get(r.lesson_id);
        const owner = roster.find((s) => s.id === r.student_id);
        const subject = lesson?.subject ?? indicators.get(r.lesson_id)?.subject;
        if (
          !owner ||
          !subject ||
          (!visibleLessonIds.has(r.lesson_id) && !indicators.has(r.lesson_id))
        )
          return false;
        if (r.assignment_id && !visibleAssignments.some((a) => a.id === r.assignment_id))
          return false;
        return user.role === 'Student'
          ? r.student_id === student!.id
          : manages(user, owner.classId, subject);
      };
      return json({
        lessons: user.role === 'Student' ? visibleLessons.map(learnerLesson) : visibleLessons,
        assignments: visibleAssignments.map((a) =>
          assignmentView({
            ...a,
            student_ids:
              user.role === 'Student'
                ? [student!.id]
                : a.student_ids.filter((id: string) =>
                    roster.some(
                      (s) =>
                        s.id === id &&
                        manages(
                          user,
                          s.classId,
                          (lessonById.get(a.lesson_id) ?? indicators.get(a.lesson_id))!.subject,
                        ),
                    ),
                  ),
          }),
        ),
        attempts: attempts.filter(visibleActivity).map(activityView),
        readings: readings.filter(visibleActivity).map(activityView),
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
        if (evaluateAnswer(question, response).isCorrect) correct++;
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
      return json(activityView(row.data));
    }
    const lesson = visibleLessons.find((l) => l.id === input.lessonId);
    const indicator = indicators.get(input.lessonId);
    const activitySubject = lesson?.subject ?? indicator?.subject;
    if (!activitySubject) return json({ error: 'Lesson unavailable' }, 404);
    if (input.action === 'assign') {
      if (!manages(user, input.classId, activitySubject))
        return json({ error: 'You cannot assign this subject to this class' }, 403);
      const classStudents = roster.filter((s) => s.classId === input.classId);
      const studentIds = [...new Set(input.studentIds || classStudents.map((s) => s.id))];
      if (!studentIds.length || studentIds.some((id) => !classStudents.some((s) => s.id === id)))
        return json({ error: 'Choose students enrolled in the selected class' }, 400);
      const result = await client
        .from('learning_hub_assignments')
        .insert({
          lesson_id: input.lessonId,
          class_id: input.classId,
          student_ids: studentIds,
          due_date: input.dueDate,
          created_by: user.id,
        })
        .select('*')
        .single();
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
