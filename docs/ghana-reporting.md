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

## Handling files

Manual entries stay in this browser tab for the signed-in administrator, school name and academic year. **Save inputs** downloads an unencrypted JSON working file. **Open inputs** checks the format, school name and year, replaces manual entries after confirmation and recalculates totals. Review status is never imported. **Reset inputs** clears this tab's manual work without editing school records.

Keep files in approved school storage. Avoid names and contact details in free text. AOS does not copy individual learner or staff records into these files, but small cohorts can still identify people. Close the tab after use on a shared device.

## Verification

- Run `npm test -- src/educationReporting` for roster, attendance, gradebook, validation, draft and spreadsheet tests.
- Run `npm run test:e2e -- tests/educationReporting.spec.ts` with Playwright Chromium or Edge for administrator and teacher access, draft and reviewed downloads, print content, mobile entry, restore and review invalidation.
- Run `npm run build` and check the reporting route, its lazy module and the service worker inventory on release. No additional Supabase function, table or government credentials are needed.
