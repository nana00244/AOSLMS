# School groups and self-service registration

Open **Schools & integrations → Register or manage schools** as an active AOS administrator. Verify your authenticator. Enter your organisation's name and choose **Create group**. Each administrator can own one private group. Creating it does not copy the administrator's current school or give other group members access to that installation.

## Choose a school workflow

* **Register school** starts a hosted school in the group. Enter the name, Ghana region, district and location. Confirm the academic year, term and classes. Add the contact, check the preview, confirm authority and choose **Create school**. The contact field does not create a login.
* **Connect report** brings in a reviewed snapshot from an existing AOS installation. Ask its administrator to issue a **School network** key using **Share a report**. Paste the key, check the school, site, period and figures, then approve. Repeat for each new snapshot. Revoking the key stops future reads. Previously approved copies remain. The source school keeps its own accounts and individual records.

A hosted school provides a register, daily attendance, term scores and reviewed summaries. It does not provision a separate website, Supabase project or full LMS. The group portal requires a connection. It does not queue offline changes.

## Give the right person access

Under **Access**, choose a role, enter the recipient or new group name and select **Create invitation**. Give the intended recipient the one-time code privately. It expires after 48 hours. The recipient opens [Group proprietor sign-in](https://aoslms-liard.vercel.app/#/proprietor) while signed out, selects **I have an invitation**, creates a username and password, then pairs an authenticator. Keep the username and authenticator secure. The contact email is not a password recovery address.

| Role | Permissions |
| --- | --- |
| Group owner | Manage schools and reports, issue invitations, revoke access and review recent activity. |
| Proprietor | Manage all present and future hosted schools and connected reports in this group. No invitation rights. |
| Campus lead | Manage learner records and review reports only for the assigned active hosted school. |
| Owner of a separate new group | A school administrator can sponsor an independent group. Neither group gets access to the other. Sponsorship cannot be revoked after activation. |

**Revoke** cancels a pending invitation or removes delegated access. **Pause** hides a school's reports and blocks opening its register. **Resume** restores access. Server requests check membership, account permissions and MFA. A disabled founding administrator suspends access to their group. Separately sponsored groups remain independent.

## Example with fictional schools

Adom Group registers Tema Basic and Koforidua Basic. The owner invites one proprietor for both schools and a campus lead for Tema Basic. From **Schools → Tema Basic → Open school**, the lead selects JHS 1, adds learners with unique admission numbers and selects **Save records**. The lead can switch between Learners, Attendance and Scores before saving. Choose a weekday and mark the register. Enter each subject percentage once per term. A blank is unassessed and zero is a recorded score.

Use **Edit setup** to switch terms. The year locks after enrolment. There is no year rollover in this initial workspace. If another person has saved a newer version, retain your intended edits, reopen the school and reapply them. Saved learners cannot be deleted from this screen.

Under **Report**, choose attendance dates. Preview the current roll, attendance for the selected dates and scores for the whole term. Verify before approval. Each published measure needs ten distinct learners. Present and Late count as attended. The group **Reports** view takes the newest snapshot for each active school with the same year, term and dates. With only two schools, combined attendance and mean score stay blank. Once three schools contribute a measure, its combined rate uses underlying attendance entries or score counts. Use **Download CSV** to review the comparison.

## Release checks

Run `npm run test:proprietor` for a disposable PostgreSQL role and isolation test, `npm test` for unit tests, and `npm run test:e2e -- --grep Proprietor` for browser workflows with synthetic data. The portal uses the `proprietor` Edge Function. Apply the proprietor workspaces migration before deploying the function. The shared school exchange reader validates independent network snapshots. Hosted records use a revisioned save for a whole school, with a 6 MB request limit. Check capacity before large deployments.
