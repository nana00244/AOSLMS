# Learner profiles

Open **Learner profiles** and choose the class and learner. Administrators can also use the profile icon in **Student directory**. Working from **Learning recovery** or **BECE preparation** with a learner selected gives you a link back to the same profile.

## From evidence to action

1. **Assessments** shows term marks and individual coursework where available. Select a subject to inspect the result and compare complete terms. A dash means missing information. The same gradebook rules apply, including cases where missing coursework contributes zero. Check submissions before drawing conclusions.
2. **BECE** groups practice by subject and topic. Open an attempt for review or marking. Attempts from another paper version remain separate from current topic analysis. Use a matching subject diagnostic to check the underlying skill. Neither a subject average nor one missed question establishes a learning difficulty.
3. **Skills & support** combines mapped Learning Hub attempts, paper diagnostics, teacher-approved lessons, reassessment and retention by NaCCA indicator. Choose a skill to see the evidence in date order. The most recent result determines the suggested band. Unchecked skills have no score. Check a prerequisite before making a teaching decision.
4. Use **Review teaching group** or **Open follow-up** in Learning recovery to review a lesson, record delivery and conduct the next check. The profile shows the result and change in percentage points from baseline. A scheduled or overdue check stays separate from a completed assessment.
5. **Plan a home activity** carries the selected skill into **Family**. Choose a related intervention if appropriate. Adapt the suggested English activity to the family's language, agree on a return date and save. Print the activity and its return slip. A family can respond orally or on paper. Record their response against the original activity, then revisit the skill. A response confirms participation, not mastery.

## Safe use and connectivity

Teachers can see learners in assigned classes and permitted subjects, with gradebook marks limited to the active term. Administrators can also see available archived marks and prior-class evidence for the same learner identifier. Use a permanent, unique identifier for each learner. Never recycle an identifier. Some older records and unmapped Learning Hub lessons lack an indicator link.

The profile is staff-only. Phone, SMS and in-person options record conversations that staff conduct separately. No messages are sent. Agree on safe contact arrangements before sharing. Keep activity text suitable for the family. The printout includes the learner's name, class and activity, and excludes marks and staff conversation notes. Treat entries as permanent school records and avoid unnecessary personal information.

Open each required profile online on a prepared device before an outage. Previously loaded evidence has an update time. Family entries queued on the device display **Pending sync**. Return to the original account and reconnect, then refresh to confirm the entries. Keep the browser data until sync is confirmed. If the school year, class or teaching assignment changed, ask an administrator to reconcile pending work. New sign-ins, first loads and saving new recovery or BECE assessments require connectivity.

## Operations

Apply `20261214064549_learner_family_participation.sql` and deploy the updated `learning-hub` function with the shared Supabase import map before releasing the frontend. The function uses the existing authentication, MFA, rate limits and role checks. It selects one learner and returns only scoped evidence. Only administrators can request historical grade calculations. The reporting workspace remains separate.

Family entries are append-only, with stable identifiers for safe retries. They are included in the encrypted school backup. Run `node scripts/test-learner-profile.mjs`, `npm test -- src/learnerProfile`, `npm run test:backup` and `npm run test:e2e -- tests/learnerProfile.spec.ts` when changing these flows.
