import { z } from 'zod';
import { isSchoolAttendanceKey } from './schoolDays.ts';
import { attitudeError } from './reportAttitudes.ts';
export const attitudesSchema = z.unknown().superRefine((value, ctx) => {
  const message = attitudeError(value);
  if (message) ctx.addIssue({ code: 'custom', message });
});
const text = z.string().max(20000);
const id = z.string().min(1).max(150);
const number = z.number().finite().nonnegative();
const role = z.enum(['Administrator', 'Teacher', 'Student', 'Accountant']);
const classId = z.string().min(1).max(150);
const term = z.number().int().min(1).max(3);
const optionalImage = z
  .string()
  .max(800000)
  .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/)
  .optional();
const schoolWebsiteImage = z.union([z.literal(''), z.string().url().max(1000)]);
const mediaLayout = z
  .object({
    pageWidth: z.boolean().optional(),
    width: z.number().min(1).max(100),
    left: z.number().min(0).max(99),
    aspect: z.number().min(0.05).max(30),
    fit: z.enum(['cover', 'contain']),
  })
  .optional();
const url = z
  .string()
  .refine((value) => !value || /^https?:\/\//i.test(value))
  .optional();
const schoolImagePresentation = {
  imageDisplay: z.enum(['background', 'inline']).optional(),
  imagePosition: z.enum(['center', 'top', 'bottom', 'left', 'right']).optional(),
  imageOverlay: z.number().int().min(60).max(90).optional(),
  textPosition: z.enum(['left', 'center', 'right']).optional(),
};

export const workspaceSchema = z
  .object({
    version: z.literal(1),
    classes: z.array(z.string().min(1).max(150)).optional(),
    students: z.array(
      z.object({
        id,
        name: text,
        classId,
        classHistory: z
          .array(z.object({ from: classId, date: z.iso.date(), year: text, term }))
          .refine(
            (rows) => rows.every((row, i) => !i || rows[i - 1].date < row.date),
            'Transfer dates must be in order.',
          )
          .optional(),
        gender: text,
        dob: text,
        guardian: text,
        phone: text,
        status: z.enum(['Active', 'Inactive', 'Graduated']),
        enrolled: text,
        photo: z.union([optionalImage, z.string().regex(/^photo:[a-f0-9]{64}\.(png|jpg)$/)]),
      }),
    ),
    assignments: z.array(
      z.object({
        id,
        title: text,
        subject: text,
        classId,
        points: number.positive(),
        due: text,
        description: text,
        category: text,
        term: text.optional(),
        filename: text.optional(),
        storagePath: z.string().max(500).optional(),
        scores: z
          .record(z.string(), z.object({ score: number, feedback: text.optional() }))
          .optional(),
        slots: z
          .array(z.object({ slotKey: text, title: text, maxPoints: number.positive() }))
          .optional(),
        skillLinks: z
          .record(
            z.string().min(1).max(200),
            z.strictObject({
              skillId: z.string().min(1).max(200),
              subject: z.string().min(1).max(200),
            }),
          )
          .optional(),
        slotScores: z
          .record(
            z.string(),
            z.record(
              z.string(),
              z.object({
                score: number.nullable().optional(),
                maxPoints: number.optional(),
                feedbackType: z.enum(['none', 'absent', 'not_submitted', 'late']).optional(),
                feedbackReason: text.optional(),
                updatedAt: text.optional(),
              }),
            ),
          )
          .optional(),
      }),
    ),
    submissions: z.array(
      z.object({
        id,
        assignmentId: id,
        studentId: id,
        text,
        link: z.string().refine((value) => !value || /^https?:\/\//i.test(value)),
        filename: text.optional(),
        storagePath: z.string().max(500).optional(),
        date: text,
        score: number.optional(),
        feedback: text.optional(),
        isLate: z.boolean().optional(),
      }),
    ),
    attendance: z.record(
      z
        .string()
        .refine(
          isSchoolAttendanceKey,
          'Attendance can only be recorded on valid Monday–Friday dates.',
        ),
      z.enum(['Present', 'Late', 'Absent', 'Excused']),
    ),
    grades: z.record(
      z.string(),
      z.object({
        sba: number.max(50).nullable(),
        exam: number.max(50).nullable(),
        remark: text,
        reportSbaOverride: z.boolean().optional(),
      }),
    ),
    remarks: z.record(z.string(), text),
    classSignatures: z
      .record(
        classId,
        z
          .string()
          .max(320000)
          .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/),
      )
      .optional(),
    conduct: z.record(
      z.string(),
      z.object({ attitudes: attitudesSchema.optional() }).catchall(text),
    ),
    verified: z.array(text),
    resources: z.array(
      z.object({
        id,
        title: text,
        category: text,
        classId,
        subject: text,
        subjectId: text.optional(),
        description: text.optional(),
        type: text,
        fileType: text.optional(),
        date: text,
        content: z.string().max(600000),
        url,
        filename: text.optional(),
        storagePath: z.string().max(500).optional(),
        uploadedBy: id.optional(),
        uploadedByRole: z
          .enum(['Administrator', 'Teacher', 'Student', 'Accountant', 'admin'])
          .optional(),
        targetClassIds: z.array(text).optional(),
        term: z.union([term, z.string()]).optional(),
      }),
    ),
    periods: z.array(
      z.object({
        id,
        day: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']),
        start: z.string().regex(/^\d{2}:\d{2}$/),
        end: z.string().regex(/^\d{2}:\d{2}$/),
        classId,
        subject: text,
        teacher: text,
        room: text,
      }),
    ),
    payments: z.array(
      z.object({
        id,
        studentId: id,
        amount: number.positive(),
        method: text,
        date: text,
        notes: text,
        term,
        transactionRef: text.optional(),
        year: text.optional(),
        receiptNumber: text.optional(),
        recordedBy: text.optional(),
      }),
    ),
    expenses: z.array(
      z.object({
        id,
        title: text,
        category: text,
        vendor: text,
        amount: number.positive(),
        status: text,
        date: text,
        paymentMethod: text.optional(),
        reference: text.optional(),
        recordedBy: text.optional(),
      }),
    ),
    payroll: z.array(
      z.object({
        id,
        name: text,
        job: text,
        basic: number,
        housing: number,
        transport: number,
        tax: number,
        paid: z.boolean(),
      }),
    ),
    fees: z.record(z.string(), z.record(z.string(), number)),
    studentBills: z
      .record(
        z.string(),
        z.object({
          studentId: id,
          year: z.string().min(1).max(100),
          term,
          items: z.record(z.string().min(1).max(150), number),
          concession: z.number().min(0).max(100),
          updatedAt: text,
        }),
      )
      .optional(),
    studentConcessions: z.record(id, z.union([z.literal(50), z.literal(100)])).optional(),
    users: z.array(
      z.object({
        id,
        name: text,
        email: text,
        username: z
          .string()
          .regex(/^[a-z0-9][a-z0-9._-]{2,31}$/)
          .optional(),
        role,
        active: z.boolean(),
        classes: z.array(classId),
        studentId: id.optional(),
        classAllowedSubjects: z.record(z.string(), z.array(text)).optional(),
      }),
    ),
    teacherAssignments: z
      .array(
        z.object({
          id,
          classId,
          teacherUserId: id,
          teacherId: id,
          subjectId: text,
          isGeneralInstructor: z.boolean(),
          isClassTeacher: z.boolean(),
          createdAt: text,
          createdBy: id.optional(),
        }),
      )
      .optional(),
    certificates: z.array(
      z.object({
        id,
        studentId: z.string().max(150),
        recipientType: z.enum(['student', 'teacher']).optional(),
        recipientUserId: id.optional(),
        recipientName: z.string().max(200).optional(),
        templateId: z.string().min(1).max(100).optional(),
        design: z
          .object({
            title: z.string().trim().min(1).max(100),
            subtitle: z.string().max(160),
            citation: z.string().max(600),
            signerName: z.string().max(100),
            signerTitle: z.string().max(100),
            secondSignerName: z.string().max(100),
            secondSignerTitle: z.string().max(100),
            palette: z.enum(['school', 'gold', 'forest', 'burgundy', 'teal', 'slate']),
            font: z.enum(['classic', 'modern']),
            schoolName: z.string().max(160),
            crest: optionalImage,
          })
          .optional(),
        type: text,
        date: text,
        teacherUserId: id.optional(),
        issuedByUserId: id.optional(),
        createdById: id.optional(),
        teacherId: id.optional(),
        issuedBy: text.optional(),
      }),
    ),
    messages: z.array(
      z.object({ id, author: text, title: text, body: text, classId: text, date: text }),
    ),
    logs: z.array(z.object({ id, action: text, actor: text, date: text, type: text })),
    settings: z.object({
      academicCycleId: z.string().uuid().optional(),
      name: text,
      motto: text,
      address: text,
      phone: text,
      email: text,
      year: text,
      term,
      vacation: text,
      reopening: text,
      termStartedOn: z.iso.date().optional(),
      schoolClosures: z.array(z.iso.date()).max(366).optional(),
      crest: optionalImage,
      publicSite: z
        .union([
          z.object({
            brandName: text,
            theme: z
              .object({
                accent: z
                  .string()
                  .regex(/^#[0-9a-f]{6}$/i)
                  .optional(),
                fontFamily: z.string().max(80).optional(),
                layout: z.enum(['classic', 'centred', 'editorial']).optional(),
              })
              .optional(),
            brandSubtitle: text,
            logo: schoolWebsiteImage,
            topLineLeft: text,
            topLineRight: text,
            footerNote: text,
            lmsLabel: text,
            footerCopyright: text.optional(),
            lmsPath: text.optional(),
            socialLinks: z
              .array(
                z.object({
                  id,
                  platform: z.enum(['facebook', 'instagram', 'youtube', 'linkedin', 'tiktok']),
                  label: text,
                  url: text,
                }),
              )
              .optional(),
            removedPages: z.array(z.string().max(120)).optional(),
            navigation: z.array(z.object({ label: text, path: text })),
            pages: z.record(
              z.string(),
              z.object({
                ...schoolImagePresentation,
                eyebrow: text,
                title: text,
                intro: text,
                mediaLayout,
                image: schoolWebsiteImage,
                textStyles: z
                  .record(
                    z.string(),
                    z.object({
                      fontFamily: z.string().max(80),
                      fontSize: z.number().int().min(10).max(100),
                      color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
                    }),
                  )
                  .optional(),
                blocks: z.array(
                  z.object({
                    id,
                    kind: z.enum([
                      'text',
                      'cards',
                      'quote',
                      'cta',
                      'gallery',
                      'carousel',
                      'faq',
                      'divider',
                      'blank',
                    ]),
                    ...schoolImagePresentation,
                    eyebrow: text,
                    mediaLayout,
                    slideSeconds: z.number().int().min(2).max(30).optional(),
                    elements: z
                      .array(
                        z.object({
                          id,
                          kind: z.enum([
                            'heading',
                            'paragraph',
                            'button',
                            'image',
                            'video',
                            'spacer',
                          ]),
                          mediaLayout,
                          text,
                          url: text,
                          width: z.enum(['full', 'half', 'third']),
                        }),
                      )
                      .optional(),
                    design: z
                      .object({
                        background: z
                          .string()
                          .regex(/^#[0-9a-f]{6}$/i)
                          .optional(),
                        align: z.enum(['left', 'center', 'right']).optional(),
                        spacing: z.enum(['compact', 'normal', 'airy']).optional(),
                        effect: z.enum(['none', 'fade', 'rise', 'zoom']).optional(),
                        hideOnMobile: z.boolean().optional(),
                      })
                      .optional(),
                    title: text,
                    body: text,
                    actionLabel: text,
                    actionPath: text,
                    image: schoolWebsiteImage,
                    textStyles: z
                      .record(
                        z.string(),
                        z.object({
                          fontFamily: z.string().max(80),
                          fontSize: z.number().int().min(10).max(100),
                          color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
                        }),
                      )
                      .optional(),
                    items: z.array(
                      z.object({
                        id,
                        title: text,
                        body: text,
                        detail: text,
                        mediaLayout,
                        icon: text,
                        image: schoolWebsiteImage,
                        textStyles: z
                          .record(
                            z.string(),
                            z.object({
                              fontFamily: z.string().max(80),
                              fontSize: z.number().int().min(10).max(100),
                              color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
                            }),
                          )
                          .optional(),
                      }),
                    ),
                  }),
                ),
              }),
            ),
          }),
          z.object({
            headline: text,
            intro: text,
            about: text,
            contact: text,
            heroImage: z.union([z.literal(''), optionalImage.unwrap()]).optional(),
          }),
        ])
        .optional(),
      reportStamps: z
        .record(
          z.string(),
          z
            .string()
            .max(800000)
            .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/),
        )
        .optional(),
    }),
  })
  .superRefine((state, ctx) => {
    const students = new Set(state.students.map((s) => s.id));
    for (const [key, bill] of Object.entries(state.studentBills || {})) {
      if (!students.has(bill.studentId) || key !== `${bill.studentId}|${bill.year}|${bill.term}`)
        ctx.addIssue({ code: 'custom', message: 'Invalid student bill reference.' });
    }
    const assignments = new Map(state.assignments.map((a) => [a.id, a]));
    const classNames = new Set(state.classes || []);
    for (const student of state.students) {
      if (!classNames.has(student.classId))
        ctx.addIssue({ code: 'custom', message: 'Student references a missing class.' });
    }
    for (const assignment of state.assignments) {
      if (!classNames.has(assignment.classId))
        ctx.addIssue({ code: 'custom', message: 'Assignment references a missing class.' });
      for (const id of new Set([
        ...Object.keys(assignment.scores || {}),
        ...Object.keys(assignment.slotScores || {}),
      ])) {
        if (!students.has(id))
          ctx.addIssue({
            code: 'custom',
            message: 'Coursework score references a missing student.',
          });
      }
    }
    const submissionKeys = state.submissions.map((s) => `${s.assignmentId}|${s.studentId}`);
    if (new Set(submissionKeys).size !== submissionKeys.length)
      ctx.addIssue({
        code: 'custom',
        message: 'Only one submission per student and assignment is allowed.',
      });
    if (students.size !== state.students.length)
      ctx.addIssue({ code: 'custom', message: 'Duplicate student identifiers.' });
    for (const key of [
      'assignments',
      'submissions',
      'resources',
      'periods',
      'payments',
      'expenses',
      'payroll',
      'users',
      'certificates',
      'messages',
      'logs',
    ] as const) {
      if (new Set(state[key].map((record) => record.id)).size !== state[key].length)
        ctx.addIssue({ code: 'custom', message: `Duplicate identifiers in ${key}.` });
    }
    for (const payment of state.payments)
      if (!students.has(payment.studentId))
        ctx.addIssue({ code: 'custom', message: 'Payment references a missing student.' });
    for (const cert of state.certificates) {
      if (cert.recipientType === 'teacher') {
        // Account roles can change after an award. Creation validates the current Teacher role.
        if (cert.studentId !== '' || !state.users.some((user) => user.id === cert.recipientUserId))
          ctx.addIssue({
            code: 'custom',
            message: 'Certificate references a missing teacher account.',
          });
      } else if (!students.has(cert.studentId) || cert.recipientUserId !== undefined)
        ctx.addIssue({ code: 'custom', message: 'Certificate references a missing student.' });
    }
    for (const submission of state.submissions) {
      const assignment = assignments.get(submission.assignmentId);
      if (
        !students.has(submission.studentId) ||
        !assignment ||
        (submission.score !== undefined && submission.score > assignment.points)
      )
        ctx.addIssue({ code: 'custom', message: 'Invalid submission reference or score.' });
    }
  });
