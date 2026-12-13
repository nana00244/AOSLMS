# Ghana reporting

Open **Ghana reporting** from the administrator menu. This workspace prepares figures for school review. It has no connection to a government submission service. A reviewed file records the administrator's acknowledgement in that session. It carries no Ministry approval or digital signature.

The [Ghana Ministry of Education EMIS documentation](https://emis.moegh.com/privacy_policy_II.pdf) identifies enrolment, teachers, textbooks and infrastructure among the census data categories. Consult the [Ministry EMIS portal](https://home.moegh.com/index.php) and your district's current questionnaire for definitions, required breakdowns and deadlines. These AOS worksheets are working papers. No official import format is assumed.

## Prepare a report

1. Check the academic year and school name in Settings. Choose the term, attendance start and reference date. Use the requested census date for the reference date. Check the roster against the register for that day.
2. For a census, record the school's EMIS code, region, district, level and ownership. Confirm the circuit and locality. Keep leading zeros in the code. Use Excel for text codes because spreadsheet software may convert CSV values to numbers.
3. Enter aggregate register counts in **Staff**. Count each worker once by primary role. Compare the result with the active teacher accounts. One account can cover several classes.
4. In **Inventory**, count copies once by title, class and subject. Combine duplicate rows. Confirm zero stock explicitly if appropriate. Count functional and out-of-service classrooms and add the other facilities checked. Omitted categories are unreported. A blank count means unknown. Enter zero only when verified.
5. Use **Improvement** to choose a calculated baseline, record a target and action, assign a role, set a deadline, estimate costs in GHS and update progress. Baselines refresh with the source data. Keep a dated workbook if you need the original baseline for comparison.
6. In **Review & export**, choose the package. Preview individual sheets, resolve required items and reconcile any warnings. Correct school records in their original screens. Confirm the review only after checking the registers. Recheck after changing records, manual inputs or package. Offline or pending saves prevent a reviewed export.

**Census & EMIS** includes school details, enrolment, staffing and inventory. **All reports** adds attendance, performance and the improvement plan. Focused exports check their own source data so an unfinished inventory does not prevent attendance reporting.

A draft can be downloaded with unresolved checks. The workbook and printed package include all selected sheets and the review checklist. CSV contains the previewed sheet only. Every sheet includes the reporting period and status. In spreadsheets, column headings appear in row 5.

## How to interpret the figures

| Measure     | Calculation and limits                                                                                                                                                                                                                                                                  |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Enrolment   | Uses current active learners and classes. Known admissions after the reference date are excluded. Missing admission dates are flagged and included. Reconcile excluded, inactive and graduated records separately. The app cannot reconstruct historical transfers or status changes.   |
| Age and sex | Uses completed years on the reference date. Missing values stay in unknown categories. Check invalid birth dates and conflicting identifiers before review.                                                                                                                             |
| Attendance  | Present plus late divided by all recorded weekday marks including excused absences, for the selected term and dates. Missing marks are excluded. Check gaps against closures and holidays. Class weekdays are summed across classes.                                                    |
| Performance | Each complete subject result has equal weight. Uses the current term-specific gradebook including coursework-derived SBA and unverified results. Missing coursework may contribute zero under existing gradebook rules. No historic marks snapshot is inferred from the reference date. |
| Resources   | Learner ratios use register teacher counts and functional classrooms. Missing or zero denominators leave ratios blank. Book gaps assume one usable copy per enrolled learner for each listed title, a local planning assumption.                                                        |

## Syncing and reopening reports

The school has one shared draft per academic year. AOS automatically saves manual entries, actions and stock counts to Supabase. Wait for **Saved to Supabase** with a version number before changing devices. **Save now** immediately requests a pending save. Another administrator can open the page or choose **Refresh inputs**. AOS checks for changes on reconnect, when you return to the tab and once a minute while it is visible.

If connectivity fails, draft edits remain in this browser for that administrator. Reopen Ghana reporting with the same account and year and reconnect to sync. Keep a file backup when the device is shared or storage is unavailable. If another device changed the draft, sync pauses. Download both copies, compare the differences and choose which version to keep. Preserving this device’s version replaces the shared draft.

**Save to history** stores a read-only package with its figures, review status, reference date and school record revision. Online exports and printing also request an archive of the full package, even when downloading a single sheet. Identical packages from the same administrator are stored once. Wait for confirmation or verify the report in **History**. The server checks the preview against the current records. Refresh and review again if the data changed. Local-only exports during an interruption need a separate history save after reconnecting.

Open **History** to browse all years, reopen a report and download or print the original figures. An open history report remains usable through a connection drop. Browsing additional reports requires a connection. **Previous years’ inputs and inventory** can download another year's last draft or copy just its textbook and infrastructure entries into the active year. Check transferred stock against the current classes.

**Save inputs** downloads an unencrypted JSON backup. **Open inputs** checks school name, year and file format before replacing the shared inputs. Review status is never imported. **Reset inputs** clears the shared draft for that year after confirmation. It leaves archived reports and the underlying school records intact.

On upgrade, AOS checks for compatible inputs in the existing browser tab. Use **Open inputs** for older JSON files. AOS cannot recover a closed tab’s unsaved contents or reconstruct previous exports from school records.

Keep files in approved school storage. Avoid names and contact details in free text. AOS does not copy individual learner or staff records into these files, but small cohorts can still identify people. Close the tab after use on a shared device.

## Verification

- Run `npm test -- src/educationReporting` for roster, attendance, gradebook, validation, draft and spreadsheet tests.
- Run `npm run test:e2e -- tests/educationReporting.spec.ts` with Playwright Chromium or Edge for administrator and teacher access, draft and reviewed downloads, print content, mobile entry, restore and review invalidation.
- Run `node scripts/test-ghana-reporting.mjs` to exercise the migration, access controls, concurrency, repeated writes and history retention in an isolated database.
- Apply `20261213221449_ghana_reporting.sql` and deploy the `ghana-reporting` Edge Function with `supabase/functions/deno.json` as its import map. Redeploy it alongside any changes to report calculations, schemas or worksheet content. The function authenticates administrators, enforces the workspace MFA and request limits, and recomputes the snapshot before accepting its fingerprint. Browser clients have no direct table or write-function access.
- Run `npm run build` and `node scripts/verify-production-connectivity.mjs`. Check the reporting route, its lazy module and the service worker inventory on release. The two reporting tables are separate from the workspace document. Include them in database backups and restore tests.
