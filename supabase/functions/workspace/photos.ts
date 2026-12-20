import { canTeach } from '../../../src/backendAccess.ts';
import { photoReference, photoPath, photoBucket } from '../../../src/studentPhotos.ts';
export async function signStudentPhotos(client: any, profile: any, refs: unknown) {
  if (
    !Array.isArray(refs) ||
    refs.length > 100 ||
    refs.some((r) => typeof r !== 'string' || !photoReference.test(r))
  )
    throw Error('Invalid photo request');
  const { data, error } = await client.rpc('read_student_photo_context', { refs });
  if (error) throw error;
  const current = data.profiles.find((p: any) => p.id === profile.id);
  if (!current?.active) throw Error('Account is inactive');
  const visible = new Set(
    data.students
      .filter(
        (s: any) =>
          ['Administrator', 'Accountant'].includes(current.role) ||
          (current.role === 'Student' && current.student_id === s.id) ||
          (current.role === 'Teacher' &&
            canTeach(
              { ...current, classAllowedSubjects: current.class_allowed_subjects },
              s.classId,
            )),
      )
      .map((s: any) => s.photo),
  );
  if (current.role === 'Administrator' && refs.some((ref) => !visible.has(ref))) {
    const archived = await client.rpc('archived_student_photos', { actor: current.id, refs });
    if (archived.error) throw archived.error;
    for (const ref of archived.data) visible.add(ref);
  }
  const allowed = [...new Set(refs)].filter((r) => visible.has(r));
  if (!allowed.length) return { urls: {} };
  const signed = await client.storage.from(photoBucket).createSignedUrls(
    allowed.map((ref) => (client.campusId ? client.campusId + '/' : '') + photoPath(ref)),
    900,
  );
  if (signed.error) throw signed.error;
  const urls: Record<string, string> = {};
  for (const item of signed.data || [])
    if (!item.error && item.signedUrl && item.path)
      urls[`photo:${item.path.split('/').at(-1)}`] = item.signedUrl;
  return { urls };
}
