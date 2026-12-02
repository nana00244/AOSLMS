# Administrator authenticator access

All active school LMS administrators must verify a time-based authenticator before loading school records or using private APIs and protected storage. Supabase account-owner MFA is a separate account setting.

## First sign-in

1. Sign in with your existing school account.
2. Choose **Set up authenticator** and scan the QR code with your authenticator app. Keep the setup key private.
3. Enter the current six-digit code and choose **Verify authenticator**.
4. In **Settings → Manage authenticators**, add and verify a backup authenticator on a separate device.

On subsequent password-only sign-ins, enter a code from an enrolled device. An interrupted setup can be restarted. The app does not persist setup keys in local storage or school records.

## Lost device

Use the backup device to sign in. In Settings, select the lost authenticator and remove it, keeping at least one verified device. Enroll a replacement backup.

If every authenticator is lost, the school system owner must verify the person's identity through an established independent channel before resetting factors. A password reset alone does not remove MFA.

The authorized Supabase project owner can locate the exact account in Authentication → Users and reset its MFA factors using the available account controls, or a trusted server-side administrative tool using Supabase's `auth.admin.mfa.deleteFactor` API. Revoke the user's sessions as part of recovery. Never place the service-role key in the browser or send setup keys, passwords, or authenticator codes in support messages. Record who approved the recovery without recording secrets.

After a reset, the administrator must sign in again, enroll a new authenticator, and verify it before reopening school records. Server checks require both a verified factor and a signed AAL2 claim, so a leftover AAL2 token does not grant access when every factor has been removed.

## Offline devices

An already verified administrator can use the existing offline workspace on their authorized device. Password-only sessions cannot reopen an administrator cache. Remote revocation cannot erase records already downloaded onto a disconnected device; device encryption, screen locks, and controlled access remain necessary.

## Verification

`src/mfaSecurity.test.ts` checks the private API gate, `scripts/test-mfa-storage.mjs` checks the database role boundary, and `tests/mfa.spec.ts` checks enrollment, incorrect codes, backup devices, and interrupted setup. The production security workflow runs the browser checks with the production CSP. `tests/offlineWorkspace.spec.ts` covers the cached password-only session guard. `scripts/verify-security-live.mjs` exercises temporary synthetic accounts and removes them afterward.

References: [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa), [administrator factor deletion](https://supabase.com/docs/reference/javascript/auth-admin-mfa-deletefactor).
