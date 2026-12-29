import { describe, expect, it } from 'vitest';
import { seed, studentGrades, gradeKey, type User } from './data';
import { applyChanges, changesBetween, projectWorkspace } from './backendAccess';
import { workspaceSchema } from './validation';
import {
  canManageResource,
  filterResources,
  type ResourceFilters,
} from './services/resourceService';
import { buildReportMetrics } from './reportMetrics';
import {
  readReportSignatures,
  storeReportSignatures,
} from '../supabase/functions/workspace/signatures';

const base = seed();
const first = base.students[0];
const other = base.students.find((s) => s.classId !== first.classId)!;
const student: User = {
  id: 'auth-student',
  name: 'Student',
  email: 's@example.test',
  role: 'Student',
  active: true,
  classes: [],
  studentId: first.id,
};
const teacher: User = {
  id: 'auth-teacher',
  name: 'Teacher',
  email: 't@example.test',
  role: 'Teacher',
  active: true,
  classes: [first.classId],
};
const accountant: User = { ...teacher, role: 'Accountant' };

describe('server-side workspace access', () => {
  it('checks successive register edits against the preceding mark without changing the source', () => {
    const id = '2026-01-05|1|' + first.id;
    const state = { ...base, attendance: {} };
    const mark = { collection: 'attendance', id, after: 'Present' };
    const next = applyChanges(state, teacher, [
      mark,
      { ...mark, before: 'Present', after: 'Late' },
    ]);
    expect(next.attendance[id]).toBe('Late');
    expect(state.attendance).toEqual({});
    expect(() => applyChanges(state, teacher, [mark, mark])).toThrow(/Conflict/);
    expect(
      applyChanges(next, teacher, [{ collection: 'attendance', id, before: 'Late' }]).attendance,
    ).toEqual({});
  });

  it('keeps signatures scoped to one class and allows only class teachers and administrators to write', () => {
    const image =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const change = { collection: 'classSignatures', id: first.classId, after: image };
    const subjectTeacher = {
      ...teacher,
      classAllowedSubjects: { [first.classId]: ['Mathematics'] },
    };
    const secondTeacher = { ...teacher, classes: [other.classId] };
    const one = applyChanges(base, teacher, [change]);
    expect(changesBetween(base, one)).toEqual([change]);
    expect(workspaceSchema.safeParse(one).success).toBe(true);
    for (const actor of [secondTeacher, subjectTeacher, student, accountant]) {
      expect(() => applyChanges(base, actor, [change])).toThrow('class teacher');
      expect(() =>
        applyChanges(one, actor, [{ ...change, before: image, after: undefined }]),
      ).toThrow('class teacher');
    }
    const both = applyChanges(one, secondTeacher, [{ ...change, id: other.classId }]);
    expect(projectWorkspace(both, teacher).classSignatures).toEqual({ [first.classId]: image });
    expect(projectWorkspace(both, accountant).classSignatures).toBeUndefined();
    expect(projectWorkspace(both, student).classSignatures).toBeUndefined();
    expect(
      projectWorkspace({ ...both, verified: [`${first.id}|2`] }, student).classSignatures,
    ).toEqual({ [first.classId]: image });
    const stored = storeReportSignatures(both);
    expect(readReportSignatures(stored).classSignatures).toEqual(both.classSignatures);
    expect(readReportSignatures(stored).settings).not.toHaveProperty('reportSignatures');
    expect(
      readReportSignatures({ ...stored, settings: { ...stored.settings, academicCycleId: 'next' } })
        .classSignatures,
    ).toEqual({});
    const cleared = applyChanges(both, teacher, [{ ...change, before: image, after: undefined }]);
    expect(cleared.classSignatures).toEqual({ [other.classId]: image });
    for (const invalid of [
      'https://example.test/file',
      'data:image/svg+xml;base64,QQ==',
      image + 'a'.repeat(320000),
    ]) {
      expect(
        workspaceSchema.safeParse({ ...one, classSignatures: { [first.classId]: invalid } })
          .success,
      ).toBe(false);
    }
  });
  it('fails closed for unknown roles instead of treating them as students', () => {
    const unknown = { ...student, role: 'Guest' } as unknown as User;
    expect(() => projectWorkspace(base, unknown)).toThrow('role');
    expect(() => applyChanges(base, unknown, [])).toThrow('role');
  });
  it('rejects replacing a record under a different identity', () => {
    const assignment = base.assignments.find((a) => a.classId === first.classId)!;
    expect(() =>
      applyChanges(base, teacher, [
        {
          collection: 'assignments',
          id: assignment.id,
          before: assignment,
          after: { ...assignment, id: 'different-id' },
        },
      ]),
    ).toThrow('identity');
  });
  it('rejects student submissions and teacher edits to hidden other-term coursework', () => {
    const state = structuredClone(base);
    state.settings.term = 1;
    const assignment = {
      ...base.assignments[0],
      id: 'hidden',
      classId: first.classId,
      term: 'Term 2',
    };
    state.assignments.push(assignment);
    expect(() =>
      applyChanges(state, student, [
        {
          collection: 'submissions',
          id: 'new',
          after: {
            id: 'new',
            assignmentId: assignment.id,
            studentId: first.id,
            text: 'Work',
            link: '',
            date: '',
          },
        },
      ]),
    ).toThrow('current-term');
    expect(() =>
      applyChanges(state, teacher, [
        {
          collection: 'assignments',
          id: assignment.id,
          before: assignment,
          after: { ...assignment, title: 'Changed' },
        },
      ]),
    ).toThrow('current-term');
    expect(() =>
      applyChanges(state, teacher, [
        {
          collection: 'assignments',
          id: assignment.id,
          before: assignment,
        },
      ]),
    ).toThrow('current-term');
    const admin: User = { ...teacher, role: 'Administrator' };
    expect(
      applyChanges(state, admin, [
        {
          collection: 'assignments',
          id: assignment.id,
          before: assignment,
          after: { ...assignment, title: 'Administrator edit' },
        },
      ]).assignments.find((a) => a.id === assignment.id)?.title,
    ).toBe('Administrator edit');
  });
  it('preserves historical coursework when a student transfers class', () => {
    const transferred = structuredClone(base);
    transferred.students[0].classId = other.classId;
    expect(workspaceSchema.safeParse(transferred).success).toBe(true);
  });
  it('returns only the student’s records and scores', () => {
    const view = projectWorkspace(base, student);
    expect(view.students.map((s) => s.id)).toEqual([first.id]);
    expect(view.payments.every((p) => p.studentId === first.id)).toBe(true);
    expect(view.expenses).toEqual([]);
    expect(view.payroll).toEqual([]);
    expect(view.logs).toEqual([]);
    expect(view.submissions.every((s) => s.studentId === first.id)).toBe(true);
    expect(
      view.assignments.every((a) => Object.keys(a.scores || {}).every((id) => id === first.id)),
    ).toBe(true);
  });
  it('returns only the pupil’s verified report with staff ranks and historical coursework', () => {
    const state = structuredClone(base);
    const peer = state.students.find((s) => s.classId === first.classId && s.id !== first.id)!;
    const key = `${first.id}|2`;
    state.settings.term = 1;
    state.verified = [key, `${peer.id}|1`];
    state.assignments = [first, peer].map((pupil, i) => ({
      ...base.assignments[0],
      id: `exercise-${i}`,
      classId: first.classId,
      subject: 'Mathematics',
      term: 'Term 2',
      category: 'Exercise',
      points: 15,
      scores: { [peer.id]: { score: 15 }, [pupil.id]: { score: 15 } },
      slots: undefined,
      slotScores: undefined,
    }));
    state.grades[gradeKey(first.id, 2, 'Mathematics')] = { sba: 45, exam: 30, remark: '' };
    const view = projectWorkspace(state, student);
    const staff = { ...state, settings: { ...state.settings, term: 2 } };
    const expected = buildReportMetrics(staff, [first.classId]).get(first.id);
    expect(view.assignments).toEqual([]);
    expect(view.verifiedReportMetrics).toEqual({ [key]: expected });
    expect(expected?.grades.find((g) => g.subject === 'Mathematics')).toMatchObject({
      sba: 5,
      exam: 30,
    });
    expect(changesBetween(view, { ...view, verifiedReportMetrics: {} })).toEqual([]);
    expect(() =>
      applyChanges(view, student, [{ collection: 'verifiedReportMetrics', id: key, after: {} }]),
    ).toThrow();
    state.verified = [`${peer.id}|1`];
    expect(projectWorkspace(state, student).verifiedReportMetrics).toBeUndefined();
  });
  it('does not expose financial records to teachers', () => {
    const view = projectWorkspace(base, teacher);
    expect(view.students.every((s) => s.classId === first.classId)).toBe(true);
    expect(view.payments).toEqual([]);
    expect(view.fees).toEqual({});
  });
  it('does not expose academic records to accountants', () => {
    const view = projectWorkspace(base, accountant);
    expect(view.assignments).toEqual([]);
    expect(view.grades).toEqual({});
    expect(view.students.length).toBe(base.students.length);
  });
  it('rejects financial mutations by students', () => {
    expect(() =>
      applyChanges(base, student, [
        { collection: 'fees', id: first.classId, before: base.fees[first.classId], after: {} },
      ]),
    ).toThrow();
  });
  it('checks replacement scope as well as the original scope', () => {
    const a = base.assignments.find((a) => a.classId === first.classId)!;
    expect(() =>
      applyChanges(base, teacher, [
        { collection: 'assignments', id: a.id, before: a, after: { ...a, classId: other.classId } },
      ]),
    ).toThrow('Class or subject');
  });
  it('shares current reports for assigned classes without granting other coursework access', () => {
    const restricted = { ...teacher, classAllowedSubjects: { [first.classId]: ['Mathematics'] } };
    const term = base.settings.term;
    const key = gradeKey(first.id, term, 'English Language');
    const assignment = {
      ...base.assignments[0],
      classId: first.classId,
      subject: 'English Language',
      term: String(term),
      category: 'Homework',
      scores: { [first.id]: { score: 10 } },
      points: 15,
    };
    const state = { ...base, assignments: [assignment] };
    const view = projectWorkspace(state, restricted);
    expect(view.assignments).toEqual([]);
    expect(view.grades[key]).toEqual(state.grades[key]);
    expect(view.reportCoursework?.[key]?.hasSba).toBe(true);
    expect(studentGrades(view, first)).toEqual(studentGrades(state, first));
    expect(changesBetween(view, view)).toEqual([]);
    const after = { sba: 48, exam: 45, remark: 'Good', reportSbaOverride: true };
    const saved = applyChanges(state, restricted, [
      { collection: 'grades', id: key, before: state.grades[key], after },
    ]);
    expect(studentGrades(saved, first).find((g) => g.subject === 'English Language')).toMatchObject(
      { sba: 48, exam: 45 },
    );
    for (const id of [
      gradeKey(other.id, term, 'English Language'),
      gradeKey(first.id, term === 1 ? 2 : 1, 'English Language'),
    ]) {
      expect(view.grades[id]).toBeUndefined();
      expect(() =>
        applyChanges(state, restricted, [
          { collection: 'grades', id, before: state.grades[id], after },
        ]),
      ).toThrow('Class or subject');
    }
    expect(() =>
      applyChanges(state, restricted, [
        {
          collection: 'assignments',
          id: assignment.id,
          before: assignment,
          after: { ...assignment, title: 'Changed' },
        },
      ]),
    ).toThrow('subject');
  });
  it('rejects self-grading even when the row belongs to the student', () => {
    const a = base.assignments.find((a) => a.classId === first.classId)!;
    expect(() =>
      applyChanges(base, student, [
        {
          collection: 'submissions',
          id: 'new',
          after: {
            id: 'new',
            assignmentId: a.id,
            studentId: first.id,
            text: '',
            link: '',
            date: '',
            score: 100,
          },
        },
      ]),
    ).toThrow('grade');
  });
  it('rejects stale data and blocked accounts', () => {
    expect(() =>
      applyChanges(base, teacher, [
        { collection: 'assignments', id: base.assignments[0].id, before: {}, after: {} },
      ]),
    ).toThrow('Conflict');
    expect(() => projectWorkspace(base, { ...student, active: false })).toThrow('inactive');
  });
  it('rejects account elevation through the workspace API', () => {
    expect(() =>
      applyChanges(base, student, [
        { collection: 'users', id: student.id, after: { ...student, role: 'Administrator' } },
      ]),
    ).toThrow('administration');
  });
  it('generates only changed records and excludes client audit entries', () => {
    const next = structuredClone(base);
    next.settings.name = 'Updated';
    next.logs = [];
    expect(changesBetween(base, next).map((c) => c.collection)).toEqual(['settings']);
  });
  it('keeps coursework and student resources in the active term while staff see the library', () => {
    const stateWithTerms = structuredClone(base);
    stateWithTerms.settings.term = 1;
    stateWithTerms.resources = [
      {
        id: 'res-t1',
        title: 'Term 1 Resource',
        category: 'Lecture Notes',
        subject: 'Mathematics',
        classId: first.classId,
        type: 'TXT',
        date: '2026-10-01',
        content: 'Notes',
        term: 1,
      },
      {
        id: 'res-t2',
        title: 'Term 2 Resource',
        category: 'Lecture Notes',
        subject: 'Mathematics',
        classId: first.classId,
        type: 'TXT',
        date: '2026-10-01',
        content: 'Notes',
        term: 2,
      },
    ];
    stateWithTerms.assignments = [
      {
        ...base.assignments[0],
        id: 'asgn-t1',
        classId: first.classId,
        term: 'Term 1',
      },
      {
        ...base.assignments[0],
        id: 'asgn-t2',
        classId: first.classId,
        term: 'Term 2',
      },
    ];

    const teacherView = projectWorkspace(stateWithTerms, teacher);
    expect(teacherView.resources.map((r) => r.id)).toEqual(['res-t1', 'res-t2']);
    expect(teacherView.assignments.map((a) => a.id)).toEqual(['asgn-t1']);

    const studentView = projectWorkspace(stateWithTerms, student);
    expect(studentView.resources.map((r) => r.id)).toEqual(['res-t1']);
    expect(studentView.assignments.map((a) => a.id)).toEqual(['asgn-t1']);
  });
  it('lets staff edit or remove another class’s handout without changing its author', () => {
    const before = {
      ...base.resources[0],
      classId: other.classId,
      term: 3,
      uploadedBy: 'another-teacher',
      uploadedByRole: 'Teacher' as const,
      storagePath: 'another-teacher/notes.pdf',
    };
    const state = { ...base, resources: [before] };
    const change = { collection: 'resources', id: before.id, before };
    const after = { ...before, title: 'Revised', uploadedBy: teacher.id };
    for (const actor of [teacher, { ...teacher, role: 'Administrator' as const }]) {
      expect(projectWorkspace(state, actor).resources).toEqual([before]);
      expect(canManageResource(before, actor.id, actor.role)).toBe(true);
      expect(applyChanges(state, actor, [{ ...change, after }]).resources).toEqual([
        { ...before, title: 'Revised' },
      ]);
      expect(applyChanges(state, actor, [change]).resources).toEqual([]);
    }
    for (const actor of [student, accountant]) {
      expect(projectWorkspace(state, actor).resources).toEqual([]);
      expect(canManageResource(before, before.uploadedBy, actor.role)).toBe(false);
      expect(() => applyChanges(state, actor, [change])).toThrow();
      expect(() => applyChanges(state, actor, [{ ...change, after }])).toThrow();
    }
    expect(() =>
      applyChanges(state, teacher, [{ ...change, after: { ...after, targetClassIds: ['all'] } }]),
    ).toThrow('retarget');
    expect(() =>
      applyChanges(state, teacher, [
        { ...change, after: { ...after, storagePath: 'another-teacher/other.pdf' } },
      ]),
    ).toThrow('uploaded by your account');
  });
  it('limits teacher uploads to their assigned audience and stamps the authenticated author', () => {
    const id = 'new-resource';
    const after = {
      ...base.resources[0],
      id,
      uploadedBy: 'admin',
      classId: first.classId,
      term: base.settings.term,
    };
    const insert = (targetClassIds: string[]) =>
      applyChanges(base, teacher, [
        { collection: 'resources', id, after: { ...after, targetClassIds } },
      ]);
    expect(() => insert(['all'])).toThrow('not assigned');
    expect(() => insert([first.classId, other.classId])).toThrow('not assigned');
    expect(insert([first.classId]).resources.find((r) => r.id === id)).toMatchObject({
      uploadedBy: teacher.id,
      uploadedByRole: 'Teacher',
    });
  });
  it('searches handouts, filenames and categories across the school while respecting filters', () => {
    const resource = {
      ...base.resources[0],
      classId: other.classId,
      uploadedBy: 'another-teacher',
      content: 'Spherical geometry',
      filename: 'globe.pdf',
      category: 'Geography',
    };
    const filters: ResourceFilters = {
      resources: [resource],
      role: teacher.role,
      userId: teacher.id,
      assignedClasses: teacher.classes,
      activeTab: 'all',
      selectedClassFilter: other.classId,
      selectedCategory: 'all',
      selectedFileType: 'all',
      selectedSubject: 'all',
      searchQuery: '',
    };
    for (const q of ['spherical', 'Globe', ' Geography '])
      expect(filterResources({ ...filters, searchQuery: q })).toEqual([resource]);
    expect(filterResources({ ...filters, activeTab: 'my_uploads' })).toEqual([]);
    expect(filterResources({ ...filters, selectedClassFilter: first.classId })).toEqual([]);
    expect(filterResources({ ...filters, role: 'Student' })).toEqual([]);
  });
  it('diffs keyed student bills while deleting or reassigning students', () => {
    const before = {
      ...base,
      studentBills: {
        [`${first.id}|2026/2027|1`]: {
          studentId: first.id,
          year: '2026/2027',
          term: 1,
          items: { Tuition: 100 },
          concession: 0,
          updatedAt: '',
        },
      },
    } as any;
    const reassigned = structuredClone(before);
    reassigned.students[0].classId = other.classId;
    expect(
      changesBetween(before, reassigned).some(
        (change) => change.collection === 'students' && change.id === first.id,
      ),
    ).toBe(true);

    const deleted = structuredClone(before);
    deleted.students = deleted.students.filter((s: { id: string }) => s.id !== first.id);
    expect(
      changesBetween(before, deleted).some(
        (change) =>
          change.collection === 'students' && change.id === first.id && change.after === undefined,
      ),
    ).toBe(true);
  });
  it('allows admin to delete students and reassign them to another class with accurate change diffs', () => {
    const admin: User = {
      id: 'auth-admin',
      name: 'Admin',
      email: 'admin@example.test',
      role: 'Administrator',
      active: true,
      classes: [],
    };
    const next = structuredClone(base);
    // Delete first student
    next.students = next.students.filter((s) => s.id !== first.id);
    // Reassign second student
    next.students[0].classId = 'Basic 3 - Yellow';

    const changes = changesBetween(base, next);
    expect(
      changes.some(
        (c) => c.collection === 'students' && c.id === first.id && c.after === undefined,
      ),
    ).toBe(true);
    expect(
      changes.some((c) => c.collection === 'students' && c.after?.classId === 'Basic 3 - Yellow'),
    ).toBe(true);

    const merged = applyChanges(base, admin, changes);
    expect(merged.students.some((s) => s.id === first.id)).toBe(false);
    expect(merged.students.find((s) => s.id === next.students[0].id)?.classId).toBe(
      'Basic 3 - Yellow',
    );
  });
  it('deletes multiple students and cascades related records from saved workspace maps', () => {
    const source = structuredClone(base);
    const ids = source.students.slice(0, 2).map((s) => s.id);
    const [firstId, secondId] = ids;
    source.attendance = { [`2026-10-11|Basic 1|${firstId}`]: 'Present' } as any;
    source.studentBills = {
      [`${firstId}|2026/2027|1`]: {
        studentId: firstId!,
        year: '2026/2027',
        term: 1,
        items: { Tuition: 10 },
        concession: 0,
        updatedAt: '',
      },
      [`${secondId}|2026/2027|1`]: {
        studentId: secondId!,
        year: '2026/2027',
        term: 1,
        items: { Tuition: 10 },
        concession: 0,
        updatedAt: '',
      },
    };
    const admin: User = { ...student, id: 'admin', role: 'Administrator', studentId: undefined };
    const changes = ids.map((id) => ({
      collection: 'students',
      id: id!,
      before: source.students.find((s) => s.id === id),
    }));
    const deleted = applyChanges(source, admin, changes);
    expect(deleted.students.some((s) => ids.includes(s.id))).toBe(false);
    expect(Object.keys(deleted.attendance)).toHaveLength(0);
    expect(Object.keys(deleted.studentBills || {})).toHaveLength(0);
  });
  it('reports malformed list data clearly instead of throwing a generic map error', () => {
    const malformed = { ...base, students: { broken: true } } as any;
    expect(() => changesBetween(base, malformed)).toThrow('students must be a list');
  });
});
