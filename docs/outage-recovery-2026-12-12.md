# Login and pending-save recovery — 12 December 2026

Production: `https://aoslms-liard.vercel.app`; Supabase project `itqfnzqksuacbeemrqok`.

## Confirmed cause

All five deployed Edge Function bundles used `https://giant-star-international-school.vercel.app` as their default CORS origin, while the AOS repository correctly used the AOS website. The fetched deployments were last updated on December 11 at 10:16:19 UTC. This identifies deployment drift, not who performed it.

The user's live Chrome console showed the AOS workspace preflight blocked by CORS. A direct AOS-origin preflight returned 403 with `Origin is not allowed`. The preceding 24-hour logs included 2,439 rejected workspace preflights. These failures prevent both loading records after authentication and sending pending saves. Supabase itself reported ACTIVE_HEALTHY.

REA statically inspected the shared security module fetched from the deployed workspace bundle. Parent evidence: `ev_c0cbaa6d8754f2e8fa39878c62045b9eb5563950fe9b7ddba7ca1b5707c4d88f`; summary: `ev_35d36aeb4509ba704c556d67debd6109f7b1022b77cd14922f39314b85a70946`. Scope was one deployed module, with partial semantic coverage; it did not observe execution. Browser evidence, direct HTTP verification, and Supabase logs establish the live failure.

## Repairs deployed

- Restored the exact AOS origin in workspace, school-website, admin-create-user, generate-report-remark, and learning-hub. Preserved each fetched bundle's other application files. Original bundles are retained in ignored `.temp/outage-2026-12-12/` for rollback.
- Corrected shared authentication handling: temporary Auth, network, rate-limit, and profile-query failures return sanitized 503 responses. Invalid sessions still return 401; confirmed missing/inactive profiles return 403. MFA and rate protection remain enforced. This prevents a temporary dependency failure from being misclassified as revoked access by the frontend and deleting its offline snapshot.
- Restored `profiles` row-level security, which was disabled despite an existing self/admin SELECT policy. Revoked anonymous profile access and unnecessary client write privileges. Revoked public execution of the internal RLS event-trigger function. Migration: `20261212061106_restore_profile_row_security`.
- Added `scripts/verify-production-connectivity.mjs`, a read-only smoke check for all five endpoints, covering AOS preflight, rejected foreign origins, and anonymous access boundaries.

Initial repair versions were workspace 104, school-website 21, admin-create-user 79, generate-report-remark 76 and learning-hub 43. No school records were deleted or reset as part of these repairs.

## Follow-up verification

The subsequent deployment retained the AOS origin on all five functions. Workspace version 105 served 51 successful requests through 11:34 UTC. Its first two 503 responses at 06:18 coincided with two missing-session errors in Auth. A test using the installed Supabase client and a simulated Auth response reproduced a misclassification. The SDK converts `session_not_found` to `AuthSessionMissingError` with HTTP 400 and no error code.

The follow-up fix recognizes that error as an invalid session, so the app requests sign-in again. Network failures and temporary service errors during MFA verification keep protected requests blocked and return a retryable error. The two new regression cases passed alongside the existing 31 tests and TypeScript checks.

## Verification

- All five live endpoint checks passed after final deployment. Private endpoints still reject anonymous requests; the public school-content endpoint responds successfully.
- 31 focused authentication/security/workspace tests passed, plus TypeScript checking. The disposable local incremental-storage suite passed CAS/conflict, idempotency, single-record/map/array saves, profile revocation, attendance recalculation and private ACL tests.
- Live database checks confirmed RLS enabled, no anonymous profile SELECT, no client profile writes or event-trigger execution, zero visible profiles without identity claims, and exactly the caller's own profile at AAL1.
- Supabase security, performance and health checks completed with no warning or critical findings after repair.
- One full live workspace-read execution took 148 ms with no temporary-disk writes. No waiting locks were present. The only long-running active connection was normal Realtime WAL replication.
- Chrome opened the authenticated student directory with 235 students. A real save receipt committed revision 3216 at 06:13:20 UTC on December 12. The owner confirmed normal access and no pending saves. This verifies a successful save and that browser's queue; it does not prove every other device's pending entries have synced.

Earlier December 11 logs also show eight statement timeouts and later database restarts. Their workload/capacity trigger was not established by this investigation; the current read probe was healthy. Avoid claiming this repair eliminates all future load-related timeouts.

## Prevent recurrence

Deploy this AOS checkout only to its AOS project. A different school's deployment must use its own intended backend configuration; do not overwrite this project's functions with another school's origin. The source checkout is `.github-sync`; the enclosing folder is an older non-Git copy.

Run `node scripts/verify-production-connectivity.mjs` after backend deployments. Do not clear browser site data while recovering pending entries: queued saves are retained in IndexedDB until acknowledged by Supabase.

References: [Supabase browser CORS](https://supabase.com/docs/guides/functions/cors), [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security).
