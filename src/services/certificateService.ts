import { uid, type DigitalCertificate } from '../data.ts';

/** Explicit issuer IDs take precedence; legacy names match in full to avoid name collisions. */
export function isCertificateIssuedBy(
  certificate: DigitalCertificate,
  userId: string,
  teacherId?: string,
  teacherName?: string,
): boolean {
  const normalize = (value?: string) => value?.trim().toLowerCase();
  const issuerIds = [
    certificate.teacherUserId,
    certificate.issuedByUserId,
    certificate.createdById,
  ].filter((value): value is string => Boolean(value));
  if (issuerIds.length) return issuerIds.every((issuer) => normalize(issuer) === normalize(userId));
  if (certificate.teacherId)
    return Boolean(teacherId && normalize(certificate.teacherId) === normalize(teacherId));
  return Boolean(teacherName && normalize(certificate.issuedBy) === normalize(teacherName));
}

export const certificateService = {
  getAllCertificates: async (certificates: DigitalCertificate[]) => certificates,

  /** Strict student isolation: staff awards can never be returned by a roster identifier. */
  getCertificatesForStudent: async (
    certificates: DigitalCertificate[],
    studentId: string,
  ): Promise<DigitalCertificate[]> =>
    certificates.filter(
      (certificate) =>
        certificate.recipientType !== 'teacher' &&
        Boolean(studentId) &&
        certificate.studentId === studentId,
    ),

  /** The teacher's issued student certificates; received staff awards have a separate collection. */
  getCertificatesForTeacher: async (
    certificates: DigitalCertificate[],
    teacherUserId: string,
    teacherId?: string,
    teacherName?: string,
  ): Promise<DigitalCertificate[]> =>
    certificates.filter(
      (certificate) =>
        certificate.recipientType !== 'teacher' &&
        isCertificateIssuedBy(certificate, teacherUserId, teacherId, teacherName),
    ),

  getAwardsForTeacher: async (
    certificates: DigitalCertificate[],
    teacherUserId: string,
  ): Promise<DigitalCertificate[]> =>
    certificates.filter(
      (certificate) =>
        certificate.recipientType === 'teacher' &&
        Boolean(teacherUserId) &&
        certificate.recipientUserId === teacherUserId,
    ),

  createCertificate: (
    data: Omit<
      DigitalCertificate,
      'id' | 'teacherUserId' | 'issuedByUserId' | 'createdById' | 'issuedBy'
    >,
    userId: string,
    userName: string,
  ): DigitalCertificate => ({
    ...data,
    id: uid(),
    teacherUserId: userId,
    issuedByUserId: userId,
    createdById: userId,
    issuedBy: userName,
  }),
};
