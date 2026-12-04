# Supabase disk IO investigation — 4 December 2026

## Finding and recommendation

Keep the existing Pro plan for now. There is a confirmed software defect to fix before buying more compute: ordinary stale-revision saves raised SQLSTATE `40001` while this project runs PostgREST 14.18. Supabase documents that this combination can internally retry the same failing transaction. The code, database definitions, error logs and unusually large rollback count all match that failure mode. This is strong causal evidence, not a measured attribution of every byte of physical disk IO.

The attached email is dated 3 December 2026, 15:05 as printed, and names project `itqfnzqksuacbeemrqok`. Its warning is about disk throughput/burst budget, not running out of room for student records. The email's upgrade suggestion was treated as source content, not an instruction to upgrade.

The connected organization reports Pro. The database is about 22 MB, with 235 student entries, 432 assignment entries, 1,719 grade entries and 12,767 attendance entries at the initial inspection. The connector does not disclose the current compute add-on, remaining burst budget, or historical physical IO graphs. Therefore this investigation cannot certify a hosted concurrency limit or guarantee that the current compute will always suffice.

## Production evidence

Window: 3 December 2026, 00:00–24:00 UTC, queried explicitly through Supabase unified logs.

- Workspace POST responses: 3,062 HTTP 200; 515 HTTP 503; 22 HTTP 409; 2 HTTP 504; also 60 HTTP 401 and 35 HTTP 403. Authentication statuses alone are not proof of performance failure.
- Successful workspace requests averaged 4,033 ms, p95 about 29,599 ms. HTTP 503 requests averaged 38,925 ms.
- PostgreSQL logged 783 deliberate 40001 errors in `commit_workspace_maps_once`, 298 in `commit_workspace_delta`, and 731 snapshot statement timeouts. Log events can be sampled; these are observed entries, not an exhaustive attempt count.
- Statistics since restart/reset at 3 December 13:38 UTC showed roughly 208,732 transaction rollbacks and 207,336 PostgREST transaction-setup calls. Successful snapshot statements: 1,047 calls, mean 725 ms. Failed statements are not represented by successful-statement means.
- Statistics showed no temporary-file spill at inspection. PostgreSQL block counters are not total physical device throughput and cannot establish the email's exact burst-budget percentage.
- A newer attendance recalculation trigger was installed after the email. It adds current overhead but cannot explain the earlier warning by itself.

## 1. Audit expensive and repeated requests

**Implemented:** replaced the intentional conflict signal in all three workspace commit functions with `PT409`. The Edge Function returns a sanitized HTTP 409, allowing the client to reload/rebase through its existing bounded recovery path. CAS locking, operation receipts and idempotency are retained. No automatic retry of stale arguments is delegated to PostgREST.

The client had both an unconditional 30-second reload and a 60-second recovery poll, plus focus and Realtime reloads. Clean 30-second reloads are removed. Overlapping reads share one request; only an uncovered newer revision needs a trailing read. Security checks on actual requests remain intact.

## 2. Check student/database indexes

**Audited; no speculative indexes added.** Student records actually live in `workspace_entries`, not the unused starter `students` table. The existing primary key `(section, entry_key)` supports record lookup. A read-only EXPLAIN confirmed an Index Scan on `workspace_entries_pkey` for an exact student-record key. Receipt lookup already has `(actor, operation_id)`; profiles have primary/username/student indexes.

Adding a class-expression index would not accelerate the existing full-workspace assembly. An index should accompany a future class-scoped query rather than add write overhead without a consumer. Existing indexes and records were retained.

## 3. Implement caching

**Improved reuse:** keep the existing server snapshot cache, revision validation and per-account offline copies. Coalesce overlapping client refreshes. Learning Hub background reads reuse a recent successful result for up to 60 seconds per account/student; explicit refresh and post-edit reloads bypass that interval. Unrelated browser storage events no longer reload the Hub.

No shared response cache bypasses authentication, active-account checks, MFA, rate limits or role projection.

## 4. Implement pagination

**Existing UI pagination verified; database pagination deferred.** The directory renders eight rows at a time; filtering now reuses its result until its inputs change. The synthetic 1,000-pupil browser fixture rendered eight table rows.

Initial synchronization still loads the full authorized workspace. UI pagination does not reduce that database payload. Converting this to server/class pagination requires changing offline synchronization, completeness tracking, report totals and save projection together. Doing only a `limit` would risk incomplete reports or saves. At the current 235-pupil size, remove retry amplification first; introduce a versioned, class-scoped paginated API if full reads remain material after normal-use monitoring.

## 5. Optimise Realtime

**Implemented:** retain the single workspace-revision subscription, ignore own/older notifications, coalesce bursts without postponing them indefinitely, and catch up on visibility/connection return. Healthy connected tabs use a five-minute safety poll; disconnected visible online tabs use a one-minute recovery threshold. Pending saves retain their faster recovery path.

The database publication already contains only `workspace_revisions` for this app, not all pupil/grade tables. No broad subscription was added. Server-side authorization remains current on every request; a missed revocation notification can remain visible in an idle cached UI until its next check.

## 6. Batch assessment updates

**Preserved and improved:** a grading grid saves edited marks in one grouped operation; the existing queue batches up to ten compatible pending operations. Unchanged modern and legacy score cells are now skipped, avoiding timestamps and record rewrites from simply pressing Save on a populated grid.

New tests cover unchanged marks, changed scores/feedback and legacy fallbacks. Stored marks were not normalized or rewritten during this work.

## 7. Optimise security policies

**Audited; security boundary preserved.** Exposed raw workspace tables are intentionally service-only; browser roles have no direct access. Existing policies already use scalar `select auth.uid()` checks. Full document loads use a service-only RPC and authorization/projection in the Edge Function, so weakening RLS would not fix the observed bottleneck.

The new migrations preserve function ACLs, invoker mode and timeouts. The final security/performance/health advisor run completed all three checks with zero warning-level issues. Informational unused-index/service-only-table notices are not evidence of a missing authorization policy.

## 8. Review report generation

**Implemented:** class report metrics calculate each pupil's grades once and reuse them for overall and subject ranks. A 40-pupil unit fixture confirms 40 grade calculations, while preserving terms, ties and class boundaries.

A DDL-only trigger optimization skips the full attendance-register aggregation for grade/fee/remark-only map commits. Attendance and conduct edits still recalculate register-derived totals; full/delta commits retain the existing path. Local tests verify both updates and corrections. Installing this optimization itself recalculates nothing.

## 9. Conduct load testing and REA review

**Completed locally with synthetic records; hosted capacity remains unmeasured.** No live load generator, synthetic production accounts, production saves or rolled-back production write probes were used.

In-memory PGlite fixture: 1,000 pupils, 40 staff identities, 60,000 attendance marks and 9,000 grade entries:

| Operation | Samples | Median | p95 |
| --- | ---: | ---: | ---: |
| Full workspace snapshot | 5 | 138 ms | 160 ms |
| Unchanged revision check | 40 | 1 ms | 1 ms |
| Targeted 25-mark save context | 40 | 7 ms | 10 ms |
| 25-mark save before report optimization | 5 | 738 ms | 874 ms |
| 25-mark save after report optimization | 40 | 2 ms | 2 ms |

Forty writers submitting the same revision produced one accepted write and 39 bounded `PT409` conflicts. PGlite queues SQL; this tests contention semantics, not forty genuinely parallel hosted connections. These measurements exclude Auth, Edge Functions, network latency and physical-disk throttling. The before workload includes cold report aggregation; sample sizes differ, so the comparison is a regression benchmark, not a production speedup promise.

The intercepted browser fixture used the real local app with 1,000 synthetic pupils. It observed one initial read, two recovery reads during 180 accelerated seconds, zero extra reads for 25 duplicate revisions, and one read for 25 notifications of a newer revision. All external requests were blocked or fulfilled locally. Advancing the clock in steps avoids manufactured request-timeout artifacts.

REA inspected the resulting HAR offline:
- Evidence: `ev_c0a815e194b534159998c8ea21e9e1c010ca26d287132282f56d14e4990bb64f`
- SHA-256: `b73a366ee9e422e2dcd8514d539bbefee7b13a1696182fb8431725a2c469f263`
- Four captured requests, all locally fulfilled HTTP 200. Initial/new-state responses were 142,644 bytes; unchanged responses were 31 bytes.
- REA preserves capture evidence; it does not authenticate deployment identity or prove live production execution. Scenario causality comes from the fixture assertions.
- There was no full-page refresh in this fixture. Production evidence establishes repeated data refreshes and timeouts; the user's exact reported page-reload event was not captured.

Reproduce from this checkout:
`npm test`, `npm run test:database`, `node scripts/benchmark-school-load.mjs`, and `node scripts/verify-io-browser.mjs` with its documented local port running. Evidence files are under `.temp/disk-io-2026-12-04/`. The separate browser regression suite intercepts backend traffic.

## 10. Review compute capacity

**No upgrade, restart, plan change, record cleanup or vacuum was performed.** Fixing avoidable retries and redundant work is preferable to paying to sustain them. Continue on the current plan for a measured normal-use trial.

For the next three to five busy school days, inspect Database Health/Observability around simultaneous marking and report printing. Proposed acceptance targets (not Supabase guarantees): successful loads/saves p95 below five seconds, fewer than 1% server errors, no repeated burst-budget exhaustion, and no sustained CPU IO-wait saturation. Check whether deliberate 40001 storms remain absent. Evaluate the busiest sessions, not just idle graphs.

If warnings persist after the release, first profile remaining full snapshots and attendance-specific commits, then implement class-scoped incremental/paginated reads. Consider a compute increase only if measured CPU/memory/IO capacity remains the bottleneck after those changes. The large Learning Hub static bundle (about 2.8 MB gzip) is a separate frontend loading cost, not database disk IO.

## Deployment and record protection

Backend: workspace Edge Function version 98 is active. Applied migrations:
- `20261204143128_stop_workspace_conflict_retry_storm`
- `20261204143133_skip_unrelated_report_attendance_recalculation`

Live before/after fingerprints were identical:
- 15,631 workspace entries; digest `b78aaf5085bdb89616566d5983c2e85d`
- Workspace revision 2859; header digest `be2e9400fb52a1a8e0bbf37b7bd68958`
- Profiles digest `1382c327dbd9b29ebf4f7290fab941a0`
- 2,150 save receipts; 2,499 audit entries.

No production record-writing RPC was invoked for verification. A read-only unchanged-revision probe returned revision 2859. No active PostgREST request needed cancellation. The shared security file was changed only to map conflict codes; all other deployed function dependencies were preserved. Local migration filenames match the remote migration history.

Frontend: release through the existing GitHub main/Vercel integration. Implementation is in the actual Git checkout `.github-sync`; the enclosing folder is an older source copy without Git metadata. This release passed 252 unit tests (two optional fixtures skipped), 68 browser tests (one optional fixture skipped), the production build, formatting checks, incremental-storage regression and report-attendance regression. The latter two run only on disposable local synthetic databases.

The short post-backend-deployment log window, 14:31:40–14:38:00 UTC, contained no observed 40001, statement-timeout, lock-timeout or PT409 error entries. This quiet interval is not a substitute for the busy-school-day monitoring described above.

## Sources

- Supplied PDF: `C:\Users\DONEX\Downloads\Gmail - Your Supabase Project aoslms is running out of Disk IO Budget.PDF`
- [Supabase: custom 40001 errors and internal retries](https://supabase.com/kb/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b)
- [Supabase compute and disk](https://supabase.com/docs/guides/platform/compute-and-disk)
- [Supabase changelog](https://supabase.com/changelog)
