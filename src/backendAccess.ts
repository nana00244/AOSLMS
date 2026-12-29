import { classOnDate, preserveTransfer } from './registerRoster.ts';
import { buildReportMetrics, type ReportMetrics } from './reportMetrics.ts';
import {
  courseworkAssessment,
  gradeKey,
  courseworkSubjectId,
  type State,
  type User,
} from './data.ts';
import { emptyState } from './emptyState.ts';
import { normalizeTeachingAccess } from './accountRules.ts';
import { removeStudents } from './studentRecords.ts';
import { isCertificateIssuedBy } from './services/certificateService.ts';

import { skillLabels } from './recovery/outcomes.ts';
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function assertActiveUser(user: User): void {
  if (!user.active) throw new Error('Account is inactive');
  if (!['Administrator', 'Teacher', 'Student', 'Accountant'].includes(user.role))
    throw new Error('Account role is not supported');
}
function isCurrentTerm(state: State, key: string, value: any): boolean {
  if (!['resources', 'assignments'].includes(key) || value?.term == null || value.term === '')
    return true;
  return [String(state.settings.term), `Term ${state.settings.term}`].includes(String(value.term));
}
const finance = new Set([
  'payments',
  'expenses',
  'payroll',
  'fees',
  'studentConcessions',
  'studentBills',
]);
const academic = new Set([
  'assignments',
  'submissions',
  'attendance',
  'grades',
  'remarks',
  'classSignatures',
  'conduct',
  'verified',
  'resources',
  'periods',
  'certificates',
  'messages',
]);
const maps = new Set([
  'attendance',
  'grades',
  'remarks',
  'classSignatures',
  'conduct',
  'fees',
  'studentConcessions',
  'studentBills',
]);
export function canSignClass(user: User | undefined, classId: string): boolean {
  return (
    !!user?.active &&
    user.role === 'Teacher' &&
    user.classes.includes(classId) &&
    user.classAllowedSubjects?.[classId] === undefined
  );
}
export function canTeach(user: User, classId: string, subject?: string): boolean {
  if (user.role !== 'Teacher' || !user.classes.includes(classId)) return false;
  const subjects = user.classAllowedSubjects?.[classId];
  return (
    subjects === undefined ||
    (subject
      ? subjects.includes(subject) || subjects.includes(courseworkSubjectId(subject))
      : subjects.length > 0)
  );
}
function studentId(key: string, id: string, value: any): string {
  if (key === 'students') return id;
  if (key === 'attendance') return id.split('|')[2];
  if (['grades', 'remarks', 'conduct', 'verified'].includes(key)) return id.split('|')[0];
  if (key === 'studentConcessions') return id;
  return value?.studentId;
}
function classScope(state: State, key: string, id: string, value: any): string[] {
  if (key === 'fees' || key === 'classSignatures') return [id];
  if (key === 'resources')
    return value?.targetClassIds?.length ? value.targetClassIds : [value?.classId || ''];
  const sid = studentId(key, id, value);
  if (sid) {
    const pupil = state.students.find((s) => s.id === sid);
    if (key === 'attendance' && pupil) return [classOnDate(pupil, id.split('|')[0])];
    return [pupil?.classId || ''];
  }
  return [value?.classId || ''];
}
function subjectScope(state: State, key: string, id: string, value: any): string | undefined {
  if (key === 'grades') {
    // Report grades are shared across the class for the active term. Assignments
    // and submissions still require the assigned subject.
    const [, term, ...subject] = id.split('|');
    return term === String(state.settings.term) ? undefined : subject.join('|');
  }
  if (key === 'submissions')
    return state.assignments.find((a) => a.id === value?.assignmentId)?.subject;
  return value?.subject;
}
function readable(state: State, user: User, key: string, id: string, value: any): boolean {
  if (user.role === 'Administrator') return true;
  if (key === 'settings' || key === 'classes') return true;
  if (key === 'users') return id === user.id;
  if (key === 'teacherAssignments') return value.teacherUserId === user.id;
  if (key === 'logs') return false;
  if (key === 'certificates' && value.recipientType === 'teacher')
    return user.role === 'Teacher' && value.recipientUserId === user.id;
  // Teachers manage the school's entire library, including past terms.
  if (key === 'resources' && user.role === 'Teacher') return true;
  if (!isCurrentTerm(state, key, value)) return false;
  if (user.role === 'Accountant') return finance.has(key) || key === 'students';
  if (user.role === 'Teacher') {
    if (finance.has(key)) return false;
    if (
      key === 'messages' &&
      (['all', 'All', 'All classes', ''].includes(value.classId) ||
        value.targetClassIds?.includes('all'))
    )
      return true;
    return classScope(state, key, id, value).some((c) =>
      canTeach(user, c, subjectScope(state, key, id, value)),
    );
  }
  const sid = studentId(key, id, value);
  if (sid) return !!user.studentId && sid === user.studentId;
  const ownClass = state.students.find((s) => s.id === user.studentId)?.classId;
  if (key === 'classSignatures')
    return id === ownClass && state.verified.some((key) => key.startsWith(`${user.studentId}|`));
  if (!ownClass || !['assignments', 'resources', 'messages', 'periods', 'fees'].includes(key))
    return false;
  return classScope(state, key, id, value).some(
    (c) => c === ownClass || ['all', 'All', 'All classes', ''].includes(c),
  );
}
function entries(key: string, value: any): [string, any][] {
  if (key === 'settings' || key === 'classes' || key === 'version') return [['singleton', value]];
  if (maps.has(key)) return Object.entries(value || {});
  if (!Array.isArray(value)) {
    throw new Error(
      `Invalid workspace data: ${key} must be a list. Reload the page and try again.`,
    );
  }
  return value.map((row: any) => [typeof row === 'string' ? row : row.id, row]);
}
function materialize(key: string, rows: Map<string, any>): any {
  if (key === 'settings' || key === 'classes' || key === 'version') return rows.get('singleton');
  return maps.has(key) ? Object.fromEntries(rows) : [...rows.values()];
}
const derivedFields = new Set([
  'reportCoursework',
  'formerRegisterStudents',
  'verifiedReportMetrics',
]);

export function projectWorkspace(state: State, user: User): State {
  assertActiveUser(user);
  const result: any = emptyState();
  for (const [key, value] of Object.entries(state)) {
    if (key === 'version') continue;
    if (derivedFields.has(key)) continue;
    // Administrators see the entire map. Avoid building a Map and thousands of
    // temporary key/value pairs for the register on every portal load.
    if (user.role === 'Administrator' && maps.has(key)) {
      result[key] = value;
      continue;
    }
    result[key] = materialize(
      key,
      new Map(entries(key, value).filter(([id, row]) => readable(state, user, key, id, row))),
    );
  }
  if (user.role === 'Teacher') {
    const former = state.students
      .filter(
        (s) =>
          !canTeach(user, s.classId) && s.classHistory?.some((move) => canTeach(user, move.from)),
      )
      .map(({ id, name, classId, status, classHistory }) => ({
        id,
        name,
        classId,
        status,
        classHistory,
      }));
    if (former.length) result.formerRegisterStudents = former;
  }
  if (user.role === 'Teacher' && state.assignments.length) {
    // Derive only the missing report totals. Never send another subject's
    // assignment details, individual exercise marks or submission text.
    const totals: NonNullable<State['reportCoursework']> = {};
    for (const classId of user.classes) {
      if (!canTeach(user, classId) || !user.classAllowedSubjects?.[classId]) continue;
      const students = state.students.filter((p) => p.classId === classId);
      const hidden = state.assignments.filter(
        (a) =>
          a.classId === classId &&
          isCurrentTerm(state, 'assignments', a) &&
          !canTeach(user, classId, a.subject),
      );
      for (const subject of new Set(hidden.map((a) => a.subject))) {
        const assignments = hidden.filter((a) => a.subject === subject);
        const ids = new Set(assignments.map((a) => a.id));
        const submissions = state.submissions.filter((s) => ids.has(s.assignmentId));
        const scoped = { ...state, students, assignments, submissions };
        const counts = new Map();
        for (const pupil of students) {
          const { hasSba, sba, exam } = courseworkAssessment(
            scoped,
            pupil.id,
            classId,
            subject,
            state.settings.term,
            counts,
          );
          if (hasSba || exam != null)
            totals[gradeKey(pupil.id, state.settings.term, subject)] = { hasSba, sba, exam };
        }
      }
    }
    if (Object.keys(totals).length) result.reportCoursework = totals;
  }
  if (user.role === 'Student') {
    // Compute ranks before filtering out classmates, returning only this pupil's results.
    const pupil = state.students.find((student) => student.id === user.studentId);
    if (pupil && result.verified.length) {
      const reports: Record<string, ReportMetrics> = {};
      const students = state.students.filter((s) => s.classId === pupil.classId);
      const assignments = state.assignments.filter((a) => a.classId === pupil.classId);
      const ids = new Set(assignments.map((a) => a.id));
      const submissions = state.submissions.filter((s) => ids.has(s.assignmentId));
      for (const term of [1, 2, 3]) {
        const key = `${pupil.id}|${term}`;
        if (!result.verified.includes(key)) continue;
        const view = {
          ...state,
          students,
          assignments,
          submissions,
          settings: { ...state.settings, term },
        };
        const metrics = buildReportMetrics(view, [pupil.classId]).get(pupil.id);
        if (metrics) reports[key] = metrics;
      }
      result.verifiedReportMetrics = reports;
    }
    result.assignments = result.assignments.map((a: any) => ({
      ...a,
      skillLinks: undefined,
      scores: a.scores
        ? Object.fromEntries(Object.entries(a.scores).filter(([id]) => id === user.studentId))
        : undefined,
      slotScores: a.slotScores
        ? Object.fromEntries(Object.entries(a.slotScores).filter(([id]) => id === user.studentId))
        : undefined,
    }));
  }
  // Omit empty maps for older clients that only recognize the original collections.
  if (!Object.keys(result.classSignatures || {}).length) delete result.classSignatures;
  return result;
}

export interface Change {
  collection: string;
  id: string;
  before?: any;
  after?: any;
}
export function changesBetween(before: State, after: State): Change[] {
  const changes: Change[] = [];
  for (const key of Object.keys(after)) {
    if (key === 'logs' || derivedFields.has(key)) continue;
    const oldRows = new Map(entries(key, (before as any)[key]));
    const newRows = new Map(entries(key, (after as any)[key]));
    for (const id of new Set([...oldRows.keys(), ...newRows.keys()])) {
      if (
        key === 'students' &&
        oldRows.has(id) &&
        newRows.has(id) &&
        oldRows.get(id).classId !== newRows.get(id).classId
      )
        newRows.set(id, preserveTransfer(oldRows.get(id), newRows.get(id), before.settings));
      if (!same(oldRows.get(id), newRows.get(id)))
        changes.push({ collection: key, id, before: oldRows.get(id), after: newRows.get(id) });
    }
  }
  return changes;
}

/** Enforces authorization on both the original and replacement record, before merging. */
export function applyChanges(state: State, user: User, changes: Change[]): State {
  assertActiveUser(user);
  if (!Array.isArray(changes) || changes.length > 10000) throw new Error('Invalid change set');
  const next = structuredClone(state);
  for (const change of changes) {
    const { collection: key, id, before } = change;
    let after = change.after;
    if (
      !Object.hasOwn(state, key) ||
      derivedFields.has(key) ||
      ['logs', 'version', 'teacherAssignments'].includes(key)
    )
      throw new Error('This record requires the account administration endpoint');
    // The cloned register is already indexed. Rebuilding it for each pupil
    // turns one class save into a full register copy per mark.
    const collection = (next as any)[key];
    const rows = maps.has(key) && collection ? null : new Map(entries(key, collection));
    const old = rows ? rows.get(id) : Object.hasOwn(collection, id) ? collection[id] : undefined;
    if (
      after?.storagePath &&
      after.storagePath !== old?.storagePath &&
      !after.storagePath.startsWith(`${user.id}/`)
    )
      throw new Error('You can only attach files uploaded by your account');
    if (
      key === 'classSignatures' &&
      (!state.classes.includes(id) || (user.role !== 'Administrator' && !canSignClass(user, id)))
    )
      throw new Error('Only the assigned class teacher may change this signature.');
    if (key === 'users') {
      const immutable = (u: any) => u && { ...u, classes: [], classAllowedSubjects: {} };
      if (
        user.role !== 'Administrator' ||
        !old ||
        !after ||
        !same(immutable(old), immutable(after))
      )
        throw new Error('This record requires the account administration endpoint');
      if (after.role === 'Teacher') {
        const access = normalizeTeachingAccess(
          after.classes,
          after.classAllowedSubjects || {},
          next.classes,
        );
        after.classes = access.classes;
        after.classAllowedSubjects = access.classAllowedSubjects;
      }
    }
    if (!same(old, before)) throw new Error('Conflict: records changed. Reload and try again.');
    if (
      after !== undefined &&
      !maps.has(key) &&
      !['settings', 'classes'].includes(key) &&
      (typeof after === 'string' ? after : after?.id) !== id
    )
      throw new Error('Record identity cannot be changed');
    if (key === 'resources' && after) {
      // Attribute new uploads to the authenticated user and preserve legacy authorship.
      after = {
        ...after,
        uploadedBy: old ? old.uploadedBy : user.id,
        uploadedByRole: old ? old.uploadedByRole : user.role,
      };
    }
    if (key === 'certificates') {
      const staffAward = old?.recipientType === 'teacher' || after?.recipientType === 'teacher';
      const teacherProfileIds = [
        user.id,
        ...(next.teacherAssignments || [])
          .filter((assignment) => assignment.teacherUserId === user.id)
          .map((assignment) => assignment.teacherId),
      ];
      if (staffAward && user.role !== 'Administrator')
        throw new Error('Only administrators may award or change teacher certificates');
      if (
        old &&
        user.role === 'Teacher' &&
        !teacherProfileIds.some((profileId) =>
          isCertificateIssuedBy(old, user.id, profileId, user.name),
        )
      )
        throw new Error('You may only change certificates you issued');
      if (old && after) {
        if (
          (old.recipientType || 'student') !== (after.recipientType || 'student') ||
          old.studentId !== after.studentId ||
          old.recipientUserId !== after.recipientUserId
        )
          throw new Error('An awarded certificate cannot change recipient');
        for (const field of [
          'teacherUserId',
          'issuedByUserId',
          'createdById',
          'teacherId',
          'issuedBy',
        ])
          if (old[field] !== after[field]) throw new Error('Certificate issuer cannot be changed');
      }
      if (after && !old) {
        if (!['Administrator', 'Teacher'].includes(user.role))
          throw new Error('Teaching permission required');
        const recipient =
          after.recipientType === 'teacher'
            ? next.users.find(
                (candidate) =>
                  candidate.id === after.recipientUserId &&
                  candidate.role === 'Teacher' &&
                  candidate.active,
              )
            : next.students.find((candidate) => candidate.id === after.studentId);
        if (
          !recipient ||
          (after.recipientType === 'teacher'
            ? after.studentId !== ''
            : after.recipientUserId !== undefined)
        )
          throw new Error('Choose a valid certificate recipient');
        for (const field of ['teacherUserId', 'issuedByUserId', 'createdById'])
          if (after[field] !== undefined && after[field] !== user.id)
            throw new Error('Certificate issuer must be your account');
        if (after.teacherId !== undefined && !teacherProfileIds.includes(after.teacherId))
          throw new Error('Certificate issuer must be your account');
        if (after.issuedBy !== undefined && after.issuedBy !== user.name)
          throw new Error('Certificate issuer must be your account');
        // Stamp the authenticated issuer even when an older client omits attribution.
        after = {
          ...after,
          teacherUserId: user.id,
          issuedByUserId: user.id,
          createdById: user.id,
          issuedBy: user.name,
        };
      }
    }
    if (user.role !== 'Administrator') {
      if (user.role === 'Accountant') {
        if (!finance.has(key)) throw new Error('Finance permission required');
      } else if (user.role === 'Teacher' && key === 'resources' && old) {
        if (after) {
          for (const field of ['classId', 'targetClassIds', 'subject', 'subjectId', 'term'])
            if (!same(old[field], after[field]))
              throw new Error('Only administrators may retarget existing resources');
        }
      } else if (user.role === 'Teacher') {
        if (!academic.has(key)) throw new Error('Teaching permission required');
        if (
          key === 'resources' &&
          after &&
          (!after.term || !canTeach(user, after.classId, after.subject))
        )
          throw new Error('Choose an assigned class and subject for the current term');
        if (key === 'assignments' && after) {
          for (const field of ['scores', 'slotScores']) {
            for (const [sid, score] of Object.entries(after[field] || {})) {
              if (
                !same(score, old?.[field]?.[sid]) &&
                !state.students.some((s) => s.id === sid && s.classId === after.classId)
              )
                throw new Error('Scores must belong to students in this class');
            }
          }
        }
        for (const row of [old, after].filter((v) => v !== undefined)) {
          if (!isCurrentTerm(state, key, row))
            throw new Error('Only current-term coursework may be changed');
          if (
            !classScope(state, key, id, row).every((c) =>
              canTeach(user, c, subjectScope(state, key, id, row)),
            )
          )
            throw new Error('Class or subject is not assigned to you');
        }
      } else {
        if (
          key !== 'submissions' ||
          !after ||
          after.studentId !== user.studentId ||
          (old && old.studentId !== user.studentId)
        )
          throw new Error('You may only submit your own work');
        const assignment = state.assignments.find((a) => a.id === after.assignmentId);
        const student = state.students.find((s) => s.id === user.studentId);
        if (
          !assignment ||
          !student ||
          assignment.classId !== student.classId ||
          (old && old.assignmentId !== after.assignmentId)
        )
          throw new Error('Assignment is not in your class');
        if (!isCurrentTerm(state, 'assignments', assignment))
          throw new Error('Only current-term coursework may be changed');
        if (
          old?.score !== undefined ||
          assignment.scores?.[user.studentId || '']?.score !== undefined ||
          after.score !== undefined ||
          after.feedback !== undefined
        )
          throw new Error('Students cannot grade submissions or edit graded work');
        after.date = new Date().toISOString();
      }
    }
    if (key === 'assignments' && after?.skillLinks) {
      for (const [slot, v] of Object.entries(after.skillLinks) as [
        string,
        { skillId: string; subject: string },
      ][]) {
        if (
          !after.slots?.some((s: any) => s.slotKey === slot) ||
          skillLabels.get(v.skillId)?.subject !== v.subject ||
          courseworkSubjectId(v.subject) !== courseworkSubjectId(after.subject) ||
          (user.role === 'Teacher' && !canTeach(user, after.classId, v.subject))
        )
          throw Error('Choose an available indicator for this class, score column and subject.');
      }
    }
    if (key === 'students' && old && after) after = preserveTransfer(old, after, state.settings);
    if (rows) {
      if (after === undefined) rows.delete(id);
      else rows.set(id, after);
      (next as any)[key] = materialize(key, rows);
    } else if (after === undefined) delete collection[id];
    else
      Object.defineProperty(collection, id, {
        value: after,
        enumerable: true,
        writable: true,
        configurable: true,
      });
  }
  const removed = state.students
    .filter((s) => !next.students.some((n) => n.id === s.id))
    .map((s) => s.id);
  return removed.length ? removeStudents(next, removed) : next;
}
