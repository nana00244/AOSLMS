import { HttpError } from './security.ts';

/** Read AAL only from verified claims of the exact token authenticated for this request. */
export async function requireMfa(
  client: { auth: { getClaims: (token: string) => Promise<any> } },
  token: string,
  profile: { id: string; role: string },
  user: { factors?: { status: string }[] },
) {
  const enrolled = user.factors?.some((factor) => factor.status === 'verified') ?? false;
  if (profile.role !== 'Administrator' && !enrolled) return;
  const { data, error } = await client.auth.getClaims(token).catch(() => {
    throw new HttpError(503, 'Access verification is temporarily unavailable. Please try again.');
  });
  if (error && (error.status === 0 || error.status === 429 || error.status >= 500))
    throw new HttpError(503, 'Access verification is temporarily unavailable. Please try again.');
  if (error || !data?.claims || data.claims.sub !== profile.id)
    throw new HttpError(401, 'Unauthorized');
  if (data.claims.aal !== 'aal2' || !enrolled)
    throw new HttpError(403, 'Verify your authenticator to continue.', 'MFA_REQUIRED');
}
