const schoolId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Only a missing school selects the primary workspace. Invalid input must never do so. */
export function schoolScope(params: URLSearchParams, bodySchool?: unknown) {
  const ids = params.getAll('school');
  if (ids.length > 1 || (ids.length && bodySchool !== undefined && ids[0] !== bodySchool))
    return undefined;
  const id = ids.length ? ids[0] : bodySchool;
  if (id === undefined) return null;
  return typeof id === 'string' && schoolId.test(id) ? id : undefined;
}

export function matchesSchool(
  metadata: Record<string, unknown> | undefined,
  school: string | null | undefined,
) {
  if (school === undefined) return false;
  return school === null
    ? metadata?.aos_school == null && !metadata?.aos_portal
    : schoolId.test(school) &&
        metadata?.aos_school === school &&
        metadata.aos_portal === 'school-v1';
}
