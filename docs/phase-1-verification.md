# Phase 1 verification and release

## Scope

The active checkout is `.github-sync`. The earlier outer build and the Giant Star deployment have independent configurations. Use the AOS project only. No production rollout is implicit in these checks.

## Build and verify

Run these checks from the checkout with the repository's Node version and installed dependencies.

```sh
npm run grading:check
npm run build
npm test
npm run test:database
npm run test:hub-database
npm run test:backup
node scripts/test-report-attendance.mjs
npm run format:check
npm run test:e2e
npm run test:offline
```

Keep `AOS_CLOUD_TESTS` unset for fixture tests. Use the configured local browser or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an installed Chromium browser. The database tests run in disposable PGlite instances. The archive tests use synthetic records and file bytes.

## Assessment accuracy

The browser and grading service use the same catalogue and lesson identifiers. The build checks 20,523 automatic marking keys across 1,451 indicators, including English and JHS. It checks numeric formulas where provided and detects unresolved notes, invalid keys and duplicate choices. If a check fails, resolve the issue in the source bank with a subject teacher, run `npm run grading:generate`, then review and release both generated files with the browser catalogue. Changing generated files alone is insufficient.

The review corrected flagged mathematics questions including B5.2.2.1.1_q15 (174), B4.3.2.1.1_q19 (0), B4.1.1.3.2_q38 (one valid HCF pair) and B4.1.1.3.4_q15 (one valid multiple of nine). Checks also caught additional arithmetic errors and duplicate choices. Automated checks cannot establish the pedagogical validity of every question. Previous server attempts contain totals only. Leave them intact and review disputed results with the learner and teacher. An old offline attempt may refer to earlier wording. Review outstanding attempts before switching banks.

The latest practice score determines the proficiency label. Local practice mastery considers responses in chronological order, using five successive correct responses or eight of the most recent ten. A local score remains provisional until the service confirms the submission. Rejected submissions stay on the device for follow-up. Avoid clearing browser storage until sync is confirmed.

## Rollout order and staging checks

1. Verify the school identity and review the migration plan against a disposable staging database with the same schema. Preserve a provider backup and files before production changes. The encrypted school export needs both migrations.
2. Apply `20261213090000_academic_year_archives.sql` and `20261213091000_learning_activity_summaries.sql`. Check the new objects are accessible only through the intended service role. Run the database checks and [school restoration drill](school-recovery.md).
3. Deploy the matching `workspace`, `admin-create-user`, `generate-report-remark` and `learning-hub` functions. Release the client after the functions. The new client requests a compact projection. Earlier clients can still request the original history shape. After deployment, confirm the configured school origin using `node scripts/verify-production-connectivity.mjs`.
4. On staging, assign English and JHS practice. Complete one activity offline. Reconnect and reopen it on a different device. Verify a single attempt, correct assignment and score. Test an invalid assignment separately. Its retry must not prevent unrelated work from syncing.
5. Confirm teacher class and subject filters, class totals, latest score, recent attempts and CSV output with multiple pages. The summary returns the latest row per learner, lesson and assignment plus the latest 15 attempts per learner. Earlier recent entries carry zero aggregate weight to avoid double counting. Learners continue to receive their full personal history.
6. Refresh all installed clients before using nullable grades or [closing a year](academic-year-close.md). Confirm a blank component stays blank while a zero remains visible. Reprint a prior report after a class change and compare it to the copy taken before closing. Retain the archive, referenced photos and the pre-close backup together.
7. Stop the rollout on any discrepancy. Before a year close, restore compatible client and function versions together if needed. After a year close, keep cycle-aware writers in place. Never point a pre-cycle writer at the new year. Rehearse recovery in isolation before any production recovery decision.

## Offline distribution

The application still prepares the complete offline curriculum on first installation. Grade and subject banks now use independently hashed bundles. Background sync can run without parsing the entire catalogue. A replacement service worker reuses unchanged hashed assets and refreshes unversioned resources. Confirm readiness on a low-storage device after all tabs running the previous version have closed.

## REA evidence from the local AOS build

The earlier application record was `ev_1468662fe731a610f3f771ad7aa81110f3c8f3f9f8330064c2764aa38f55dc36`. The rebuilt application record was `ev_29ab3160daa5fd8c07ed18716b3b13e972d9a41676332f7a84bd3185539ec6b3`. REA parsed 23 JavaScript files with zero parse failures in the new distribution. Its semantic graph was partial. The earlier 19,991,069-byte API bundle has been split. The largest new JavaScript file was 4,730,290 bytes, verified in asset record `ev_baa0ab69c60fec3c6b99e873d2a552b17acd88c4cb4d28c3e8efb9d82d36b1a1`. These sizes are raw build files. The complete first install remains about 25.6 MB uncompressed. This static inspection cannot measure actual transfer times or confirm live deployment.
