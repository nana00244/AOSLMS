# Learning recovery and BECE preparation

## What the review found

The working Git checkout was at `5aeffa3845c9b794dbb123a34b40a1b5d8228759`, also the tip of GitHub main at comparison time. Neither centre was present on that branch. In a separate local copy, the BECE page contained a description with no component export. Its small bank had 20 questions in four subjects. The recovery utilities had no connected staff page. Coursework categories alone could not identify a missing skill.

REA examined the local draft after TypeScript transpilation (application `ev_087d0f4d767dc283ac04bc5c9d9b86e61e9ffbedecb34f208e32141cfb4e2a74`, BECE module `ev_ebebbe916cdfc9fcd5c579b46ff1fbefec97757c54ef3f0e9248188ef35a8489`). An integration build with both centres yielded 29 parsed JavaScript files and zero parse failures (`ev_0d2cd9a24e673874dc661ea4fef85a1a0da987dc5422005346fbfb8d484316e6`). This static analysis has limited semantic coverage. Playwright and endpoint tests cover interactions and permissions.

## Teacher workflow

1. Open **Learning recovery**. Select the class, subject, level and curriculum indicator. Review the prompts and key. Print the learner copy and record the score and missed items.
2. Open **Learner profiles**. Compare the observed skill with a suggested earlier skill. Some links are explicit teaching sequences. Others are lower-level matches in the same sub-strand. Check the learner’s reasoning before deciding what to reteach. A missing result means the skill is unchecked.
3. In **Groups**, review the proposed learners, example, misconception and teaching steps. Edit the intervention before approval. A score below 50% suggests reteaching. Scores from 50% to below 80% suggest guided practice. Groups are temporary, contain at most six learners and change with the evidence.
4. In **Follow-up**, assign practice, confirm delivery, then record independent reassessment and retention checks when due. Retention is at least 14 days after reassessment. Use comparable fresh examples if a short bank repeats. Read gains in percentage points alongside sample sizes. These observations cannot establish that an intervention caused the change.

The automatic suggestions draw from the available Learning Hub curriculum across seven subjects, with gaps by year and subject. Teacher-marked supplemental items are reserved for paper checks. They do not change Hub grading. Skill profiles support instructional decisions and cannot diagnose a disability.

## Preparing for BECE

Open **BECE preparation**. Learners can take a timed objective mock, practise a topic or submit a short written response. Staff preview papers and review marking guides under Practice. In **Results & marking**, select a submission, apply the guide and save feedback. Check equivalent answers. The learner can then view the mark. A mock in progress uses the original deadline across reloads. Reopen the centre on the same browser to submit after expiry or retry an interrupted save. Avoid entering identifying details in written answers on shared devices.

The readiness report uses the last full objective mock per subject. The revision schedule prioritises up to four low-accuracy topics using the newest response per distinct question. Written marks remain separate. **School choices** provides a printable shortlist and a hypothetical six-grade calculation. No placement application is transmitted. Verify the current rules with school staff and the [CSSPS portal](https://www.cssps.gov.gh/). Consult the [Ghana TVET Service](https://gtvets.gov.gh/) for pathways.

### Content boundaries

The original practice set has 440 objective items and 67 written exercises. Each of 11 subject areas has one 40-item objective paper. Option order varies, and drills draw from those same questions. Written exercises sample skills and use their own rubrics. They do not simulate a complete second paper. Twi is the available Ghanaian language. French offers browser speech or text for listening practice. Audio depends on installed voices. Practice timings use the [WAEC 2026 timetable](https://waecgh.org/wp-content/uploads/2026/03/BECESCPC_TIMETABLE.pdf) and content organisation draws on the [WAEC scheme](https://waecgh.org/wp-content/uploads/2024/05/2024-BECE-GUIDELINES-SCHEME-AND-STRUCTURE.pdf) and [NaCCA Common Core Programme](https://nacca.gov.gh/common-core-programme-ccp/).

These are original, internally checked materials. Independent subject-teacher approval is outstanding. Before formal use, ask a teacher per subject to check the language variety, syllabus coverage, ambiguity, distractors, accepted alternatives and mark allocations. Record the subject, question number, bank version, correction and reviewer. Keep the prior bank available for historical marking when changing question indices or answer keys. The learner bundle contains answers for local review and timing is device-based. Use these results for practice only.

## Deployment and verification

The two December 13 migrations cover academic archives, Hub summaries, support plans and BECE attempts. Apply them before releasing the functions. Deploy `workspace`, `admin-create-user`, `generate-report-remark` and `learning-hub` with the shared import map. The service enforces roster, class and subject scope, recomputes objective totals, rejects invalid marks and checks for conflicting updates. The support and attempt tables are included in the encrypted school backup. See [release checks](phase-1-verification.md) and [backup instructions](school-recovery.md).

Focused checks are in `src/bece/model.test.ts`, `src/recovery/model.test.ts`, `src/learningHubEndpoint.test.ts`, `tests/learningRecovery.spec.ts` and `tests/bece.spec.ts`. Browser flows use synthetic accounts. The read-only production connectivity check verifies HTTP and access handling without creating learner records.
