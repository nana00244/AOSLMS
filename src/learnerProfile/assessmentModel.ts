import { courseworkSubjectId, studentGrades, type State, type Student } from '../data';
import { grade, validMarks, validSubmission, paperFor, version } from '../bece/bank';
import { topics } from '../bece/model';
import type { Attempt } from '../bece/types';

export type GradeRow = {
  year: string;
  classId: string;
  term: number;
  subject: string;
  sba: number | null;
  exam: number | null;
  studentId: string;
};
export type AssessmentProps = {
  state: State;
  student: Student;
  attempts: Attempt[];
  years: GradeRow[];
  subjects?: string[];
  currentTermOnly?: boolean;
};

const canRead = (subject: string, scope?: string[]) =>
  !scope ||
  scope.some(
    (s) =>
      s === subject ||
      s === courseworkSubjectId(subject) ||
      courseworkSubjectId(s) === courseworkSubjectId(subject),
  );
const component = (n: number | null) =>
  n !== null && Number.isFinite(n) && n >= 0 && n <= 50 ? n : null;
function row(grade: GradeRow) {
  const sba = component(grade.sba),
    exam = component(grade.exam);
  return { ...grade, sba, exam, total: sba !== null && exam !== null ? sba + exam : null };
}

// Untagged legacy coursework belongs to the active register only. Never project it into every prior term.
export function assessmentHistory({
  state,
  student,
  years,
  subjects,
  currentTermOnly,
}: Omit<AssessmentProps, 'attempts'>) {
  const { year, term } = state.settings;
  const active = Array.from({ length: currentTermOnly ? 1 : term }, (_, i) => term - i).flatMap(
    (t) => {
      const source =
        t === term
          ? state
          : {
              ...state,
              settings: { ...state.settings, term: t },
              assignments: state.assignments.filter((a) => !!a.term),
            };
      return studentGrades(source, student)
        .filter((g) => canRead(g.subject, subjects))
        .map((g) =>
          row({
            studentId: student.id,
            year,
            classId: student.classId,
            term: t,
            subject: g.subject,
            sba: g.hasSba ? g.sba : null,
            exam: g.hasExam ? g.exam : null,
          }),
        );
    },
  );
  const older = currentTermOnly
    ? []
    : years
        .filter(
          (r) => r.year !== year && r.studentId === student.id && canRead(r.subject, subjects),
        )
        .map(row);
  return [...active, ...older].sort((a, b) => b.year.localeCompare(a.year) || b.term - a.term);
}

export function courseworkItems(state: State, student: Student, subject: string, term: number) {
  return state.assignments
    .filter(
      (a) =>
        a.subject === subject &&
        (!a.term
          ? term === state.settings.term
          : a.term === String(term) || a.term === 'Term ' + term),
    )
    .flatMap((a) => {
      const submission = state.submissions.find(
        (s) => s.assignmentId === a.id && s.studentId === student.id,
      );
      const saved = a.scores?.[student.id];
      const slots = a.slots?.length
        ? a.slots
        : [{ slotKey: 'Score', title: a.title, maxPoints: a.points }];
      return slots.flatMap((slot, i) => {
        const record = a.slotScores?.[student.id]?.[slot.slotKey];
        const score = record ? record.score : i === 0 ? (saved?.score ?? submission?.score) : null;
        const max = record?.maxPoints ?? slot.maxPoints ?? a.points;
        const flag = record?.feedbackType;
        const feedback =
          record?.feedbackReason || (i === 0 ? saved?.feedback || submission?.feedback : '');
        const scored = score != null && Number.isFinite(score) && Number.isFinite(max) && max > 0;
        const status =
          flag === 'absent'
            ? 'Absent'
            : flag === 'not_submitted'
              ? 'Not submitted'
              : scored
                ? score +
                  ' / ' +
                  max +
                  (flag === 'late' || (i === 0 && submission?.isLate) ? ' · Late' : '')
                : i === 0 && submission
                  ? 'Submitted · Awaiting mark'
                  : null;
        if (!status && !feedback) return [];
        return [
          {
            id: a.id + '|' + slot.slotKey,
            title: slot.title === a.title ? a.title : a.title + ' · ' + slot.title,
            status: status ?? 'No mark',
            feedback,
            category: a.category,
            due: a.due,
          },
        ];
      });
    });
}

export function beceEvidence(student: Student, attempts: Attempt[], subjects?: string[]) {
  const own = attempts
    .filter(
      (a) =>
        a.studentId === student.id &&
        a.classId === student.classId &&
        canRead(a.subject, subjects) &&
        Number.isFinite(Date.parse(a.submittedAt)),
    )
    .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
  const current: Attempt[] = [];
  const history = own.map((a) => {
    const valid = a.version === version && validSubmission(a);
    let score = 'Earlier paper or incomplete record',
      pending = false;
    let topic = '';
    if (valid && a.mode === 'written') {
      const task = paperFor(a.subject)!.written[a.written[0].index];
      topic = task[0];
      pending = !a.marks;
      score = !a.marks
        ? 'Awaiting marking'
        : validMarks(a.subject, a.written, a.marks)
          ? a.marks[0] + ' / ' + task[2]
          : 'Check written mark';
    } else if (valid) {
      current.push(a);
      const n = grade(a);
      score =
        n + ' / ' + a.questions.length + ' · ' + Math.round((100 * n) / a.questions.length) + '%';
      if (a.mode === 'drill') topic = paperFor(a.subject)!.objective[a.questions[0]][0];
    }
    return {
      id: a.id,
      classId: a.classId,
      subject: a.subject,
      submittedAt: a.submittedAt,
      mode: a.mode,
      score,
      valid,
      pending,
      topic,
      feedback: a.feedback,
    };
  });
  return { history, byTopic: topics(current) };
}
