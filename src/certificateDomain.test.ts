import { describe, expect, it } from 'vitest';
import { seed, type CertificateDesign, type DigitalCertificate, type User } from './data';
import { applyChanges, projectWorkspace } from './backendAccess';
import { workspaceSchema } from './validation';
import { certificateService, isCertificateIssuedBy } from './services/certificateService';
import { removeStudents } from './studentRecords';

const base = seed();
const pupil = base.students[0];
const otherPupil = base.students.find((student) => student.classId !== pupil.classId)!;
const teacher: User = {
  id: 'teacher-award',
  name: 'Ann Example',
  email: 'ann@example.test',
  role: 'Teacher',
  active: true,
  classes: [pupil.classId],
};
const otherTeacher: User = { ...teacher, id: 'teacher-other', name: 'Joanna Example', classes: [] };
const admin: User = {
  ...teacher,
  id: 'admin-award',
  name: 'School Administrator',
  role: 'Administrator',
};
const student: User = {
  ...teacher,
  id: 'student-award',
  role: 'Student',
  studentId: pupil.id,
  classes: [],
};
const design: CertificateDesign = {
  title: 'Certificate of Excellence',
  subtitle: 'Presented with pride',
  citation: 'For outstanding dedication.',
  signerName: 'Headteacher',
  signerTitle: 'Headteacher',
  secondSignerName: '',
  secondSignerTitle: '',
  palette: 'gold',
  font: 'classic',
  schoolName: 'Ayisatu Owen School',
};
const staff: DigitalCertificate = {
  id: 'staff-award',
  studentId: '',
  recipientType: 'teacher',
  recipientUserId: teacher.id,
  recipientName: teacher.name,
  type: 'Teaching Excellence',
  date: '2026-12-05',
  issuedByUserId: admin.id,
  templateId: 'laurel',
  design,
};
const issued: DigitalCertificate = {
  id: 'student-certificate',
  studentId: pupil.id,
  type: 'Achievement',
  date: '2026-12-05',
  issuedByUserId: teacher.id,
  issuedBy: teacher.name,
};
function state() {
  return {
    ...structuredClone(base),
    users: structuredClone([admin, teacher, otherTeacher, student]),
    certificates: [structuredClone(staff), structuredClone(issued)],
  };
}
function change(before: DigitalCertificate | undefined, after?: DigitalCertificate) {
  return [{ collection: 'certificates', id: (before || after)!.id, before, after }];
}

describe('certificate awards and authorization', () => {
  it('preserves legacy student certificates and all editable design fields through validation', () => {
    expect(workspaceSchema.safeParse(base).success).toBe(true);
    expect(workspaceSchema.parse(state()).certificates[0]).toEqual(staff);
    const next = state();
    next.certificates[0].design!.citation = 'x'.repeat(601);
    expect(workspaceSchema.safeParse(next).success).toBe(false);
  });
  it('rejects missing or mixed recipients and unsafe design assets', () => {
    for (const patch of [
      { studentId: pupil.id },
      { recipientUserId: 'missing' },
      { recipientType: 'student' as const },
    ]) {
      const next = state();
      next.certificates[0] = { ...staff, ...patch };
      expect(workspaceSchema.safeParse(next).success).toBe(false);
    }
    const next = state();
    next.certificates[0].design!.crest = 'https://untrusted.test/logo.svg';
    expect(workspaceSchema.safeParse(next).success).toBe(false);
  });
  it('projects only the teacher own staff award even without classes, and no staff awards to students', () => {
    const next = state();
    next.certificates.push({ ...staff, id: 'other-staff', recipientUserId: otherTeacher.id });
    const view = projectWorkspace(next, { ...teacher, classes: [] });
    expect(view.certificates.map((award) => award.id)).toEqual([staff.id]);
    expect(workspaceSchema.safeParse(view).success).toBe(true);
    expect(projectWorkspace(next, student).certificates).toEqual([issued]);
    const otherView = projectWorkspace(next, otherTeacher);
    expect(otherView.certificates.map((award) => award.id)).toEqual(['other-staff']);
    expect(workspaceSchema.safeParse(otherView).success).toBe(true);
  });
  it('allows an administrator to award an active teacher and preserves awards after role changes', () => {
    const next = state();
    next.certificates = [];
    const saved = applyChanges(next, admin, change(undefined, staff));
    expect(saved.certificates[0].createdById).toBe(admin.id);
    expect(workspaceSchema.safeParse(saved).success).toBe(true);
    saved.users.find((user) => user.id === teacher.id)!.role = 'Administrator';
    expect(workspaceSchema.safeParse(saved).success).toBe(true);
    next.users.find((user) => user.id === teacher.id)!.active = false;
    expect(() => applyChanges(next, admin, change(undefined, staff))).toThrow(
      'valid certificate recipient',
    );
  });
  it('denies staff award creation, editing, deletion and recipient conversion by teachers', () => {
    const next = state();
    expect(() =>
      applyChanges(
        next,
        teacher,
        change(undefined, { ...staff, id: 'forged', issuedByUserId: teacher.id }),
      ),
    ).toThrow('administrators');
    expect(() => applyChanges(next, teacher, change(staff, { ...staff, type: 'Changed' }))).toThrow(
      'administrators',
    );
    expect(() => applyChanges(next, teacher, change(staff))).toThrow('administrators');
    expect(() =>
      applyChanges(
        next,
        teacher,
        change(issued, {
          ...issued,
          recipientType: 'teacher',
          studentId: '',
          recipientUserId: teacher.id,
        }),
      ),
    ).toThrow('administrators');
  });
  it('permits teachers to award their class and edit their own certificates only', () => {
    const next = state();
    const award = { ...issued, id: 'new-award', issuedByUserId: undefined, issuedBy: undefined };
    expect(
      applyChanges(next, teacher, change(undefined, award)).certificates.at(-1)?.issuedByUserId,
    ).toBe(teacher.id);
    expect(
      applyChanges(next, teacher, change(issued, { ...issued, design })).certificates[1].design,
    ).toEqual(design);
    expect(() =>
      applyChanges(next, teacher, change(undefined, { ...award, studentId: otherPupil.id })),
    ).toThrow('not assigned');
    const foreign = { ...issued, issuedByUserId: admin.id };
    next.certificates[1] = foreign;
    expect(() => applyChanges(next, teacher, change(foreign, { ...foreign, design }))).toThrow(
      'you issued',
    );
  });
  it('rejects forged issuers and changing recipients on awarded certificates', () => {
    const next = state();
    expect(() =>
      applyChanges(
        next,
        teacher,
        change(undefined, { ...issued, id: 'forged', issuedByUserId: admin.id }),
      ),
    ).toThrow('issuer');
    expect(() =>
      applyChanges(next, teacher, change(issued, { ...issued, issuedBy: 'Someone else' })),
    ).toThrow('issuer');
    expect(() =>
      applyChanges(next, admin, change(staff, { ...staff, recipientUserId: otherTeacher.id })),
    ).toThrow('recipient');
    expect(() =>
      applyChanges(next, student, change(issued, { ...issued, type: 'Forged' })),
    ).toThrow('own work');
  });
  it('keeps staff awards when a student is removed', () => {
    expect(removeStudents(state(), [pupil.id]).certificates).toEqual([staff]);
  });
  it('separates student receipts, teacher receipts, and issued certificates', async () => {
    const awards = state().certificates;
    expect(await certificateService.getAwardsForTeacher(awards, teacher.id)).toEqual([staff]);
    expect(await certificateService.getCertificatesForTeacher(awards, teacher.id)).toEqual([
      issued,
    ]);
    expect(await certificateService.getCertificatesForStudent(awards, pupil.id)).toEqual([issued]);
    expect(await certificateService.getCertificatesForStudent(awards, '')).toEqual([]);
    const created = certificateService.createCertificate(
      { studentId: pupil.id, type: 'Award', date: '2026-12-05', design },
      teacher.id,
      teacher.name,
    );
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(created.design).toEqual(design);
  });
  it('supports legacy issuer IDs and exact names without partial-name impersonation', () => {
    const legacy = {
      id: 'legacy',
      studentId: pupil.id,
      type: 'Award',
      date: '2026-12-05',
      issuedBy: '  ANN EXAMPLE  ',
    };
    expect(isCertificateIssuedBy(legacy, teacher.id, undefined, teacher.name)).toBe(true);
    expect(
      isCertificateIssuedBy(
        { ...legacy, issuedBy: 'Joanna Example' },
        teacher.id,
        undefined,
        'Ann',
      ),
    ).toBe(false);
    expect(
      isCertificateIssuedBy(
        { ...legacy, teacherId: 'profile' },
        teacher.id,
        'profile',
        teacher.name,
      ),
    ).toBe(true);
    expect(
      isCertificateIssuedBy(
        { ...legacy, teacherUserId: teacher.id, createdById: admin.id },
        teacher.id,
      ),
    ).toBe(false);
  });
  it('allows editing legacy teacher-profile awards only when that profile belongs to the teacher', () => {
    const next = state();
    const legacy = {
      ...issued,
      issuedByUserId: undefined,
      issuedBy: undefined,
      teacherId: 'legacy-profile',
    };
    next.certificates[1] = legacy;
    next.teacherAssignments = [
      {
        id: 'mapping',
        teacherUserId: teacher.id,
        teacherId: 'legacy-profile',
        classId: pupil.classId,
        subjectId: '',
        isGeneralInstructor: true,
        isClassTeacher: true,
        createdAt: '',
      },
    ];
    expect(
      applyChanges(next, teacher, change(legacy, { ...legacy, design })).certificates[1].design,
    ).toEqual(design);
    next.teacherAssignments[0].teacherUserId = otherTeacher.id;
    expect(() => applyChanges(next, teacher, change(legacy, { ...legacy, design }))).toThrow(
      'you issued',
    );
  });
});
