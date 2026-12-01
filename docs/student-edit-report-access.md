# Student editing and report access

Existing student cards have no required inputs: administrators can correct a name with blank birth and enrollment dates, or clear those fields. New admission requirements are unchanged. The existing confirmed-save flow and workspace validation handle persistence; no backend schema change is required.

Students can view their current report and other terms with recorded grades, remarks, conduct or verification. Each report uses its own verification flag. Drafts are labeled unverified, cannot use Print / Save PDF, and are hidden by print styles when the browser's print command is used. Verified reports retain printing and PDF saving. Revoking verification restores view-only access on refresh. Existing server projection continues to restrict student data to their own account.

These controls govern application export and normal browser printing, including Save as PDF. On-screen content cannot be protected against screenshots or deliberate browser modification.

## REA evidence

On 1 December 2026, REA passively inspected isolated local browser sessions with synthetic data:

- Admin edit: `ev_ac7acf0021e526f54497604df40ce827e83e96fe48d23fa785a99082605bf40b`. The DOM contained zero required attributes; Full name was reported as not required and Save student was enabled.
- Student preview: `ev_d8c70d045c630f559f4007bdf8930eec53737e3dfe7cc221daf19b87d5f00437`. Draft feedback and the unverified label were present, with Print / Save PDF disabled.

REA observed the rendered pages; it did not perform saves or establish live production database persistence. Playwright regression tests separately exercised saving through the real validation/change-application functions with a simulated backend, reload, term switching, print media, and verification revocation. Service tests cover term discovery, scores, verification, missing students and account isolation.
