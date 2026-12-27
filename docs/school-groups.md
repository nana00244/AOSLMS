# School groups and self-service registration

Open **Schools & integrations → Register or manage schools** as an active AOS administrator. Verify your authenticator. Enter your organisation's name and choose **Create group**. Each administrator can own one private group. Creating it does not copy the administrator's current school or give other group members access to that installation.

## Choose a school workflow

* **Register school** starts a hosted school in the group. Enter the name, Ghana region, district and location. Confirm the academic year, term and classes. Add the contact, check the preview, confirm authority and choose **Create school**. The contact field does not create a login.
* **Connect report** brings in a reviewed snapshot from an existing AOS installation. Ask its administrator to issue a **School network** key using **Share a report**. Paste the key, check the school, site, period and figures, then approve. Repeat for each new snapshot. Revoking the key stops future reads. Previously approved copies remain. The source school keeps its own accounts and individual records.

## Open the new LMS and website

Registration provisions a separate LMS database schema and a public school website in one transaction. A failed installation leaves no half-created school. All hosted schools use the same Vercel domain and Supabase project. Each address contains a school identifier. Use **Share school addresses** on the school card to copy the full links, including the part before the # sign.

1. Choose **Activate first administrator**. Have the trusted administrator enter their own name, username and password on a private device. This is a one-time action for the group owner or proprietor. The school's contact email is not used to sign in.
2. Choose **Open LMS**, enter that username and password, then enrol an authenticator. In the school's user management screen, add teachers, learners, accountants and additional administrators. Identical usernames at two schools belong to separate accounts. A group login never grants a school role.
3. Check classes, enrolment, subjects, settings and opening balances. The LMS includes attendance, coursework, grades, reports, fees, learning recovery, BECE, lesson planning, Ghana reporting and the other standard AOS modules. It starts without demo learners, grades or financial records.
4. Open **School website** to check the public name, district, region and address. The school administrator can use the website editor to publish pages and images. Keep personal contact details and student information off public pages. Private LMS data and accounts are separate from published content.
5. **Open school** on the proprietor card opens the quick register. Names, classes and attendance sync with the LMS. Admission numbers and quick percentages are held separately. Quick scores never replace formal assessment results. Use the school LMS for class transfers with history, detailed student edits and formal grades.

## Personalise a school

Open **Website editor** from the school's card and sign in with that school's administrator account. Choose **Brand & navigation**. The **Classic** layout supports text alongside an image. **Centred** stacks the heading and inline media. **Editorial** adds a directory of published navigation links to a homepage without a hero image. The editor and public site use the same layouts. Set the colour, font, logo and page links, check the mobile preview, then publish.

The published accent carries into sign-in and the LMS. Light colours are darkened on panels with white lettering. The website logo is public. Use **Settings** to set the official name and crest used on school records. **Users & access** shows the school-specific sign-in link. Share the complete address. School sign-in links always open that school's portal.

## Existing installations

Apply the `isolate_portal_auth_inserts` migration before creating hosted or proprietor accounts. It keeps their reserved login addresses out of the primary school directory even when Auth writes account metadata later. It leaves existing profiles untouched. Release the Supabase functions that use shared authentication and workspace validation alongside the frontend. The workspace function must accept the new layout field before administrators publish a layout.

Existing website drafts follow the signed-in administrator. Older local quizzes and practice history saved without a school identifier remain on the device. They are excluded from automatic loading and sync because two schools can use the same learner number. Before upgrading, sync outstanding work from the correct account on devices used by only one school. Preserve any unresolved device data for review. Records already synced to a school remain in that school.

## Work through a connection interruption

On a trusted private device, verify your authenticator online and choose **Enable offline access**. The portal downloads the group directory, active hosted registers and approved reports. The local copy contains sensitive pupil information in browser storage. Do not enable this on a public computer. Offline access requires the retained verified account and a refresh at least every seven days. New revocations take effect on the next server check.

When the network drops, open a downloaded school, enter enrolment, attendance or quick scores, and choose **Save records**. Check the pending register count. The portal attempts to sync on reconnect. You can also select **Sync now**. Changes are sent in class batches. If two devices change the same entry, review both values and choose **Keep school entry** or **Use device entry**. Other entries can still sync. A changed school year, term or older incompatible draft requires separate review. Download the local copy before discarding it. Check pending entries before signing out. Do not clear browser data with pending work. **Remove offline copy** is available after sync. Registering new schools, activating accounts, changing access, publishing reports and closing a year require a connection.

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

Use **Edit setup** to switch terms. For rollover, sync all devices and open **School years → Open school settings**. An authenticated school administrator chooses **Review year-end archive**, enters the next academic year and dates, and confirms the current year. AOS preserves the archived academic reports and the proprietor register, retains the roll and opens Term 1 with fresh assessments and attendance. Review class placements manually. Use **School years → View closed years** to download a prior register. If another person has saved a newer version, retain your intended edits, reopen the school and reapply them. Saved learners cannot be deleted from this screen.

Under **Report**, choose attendance dates. Preview the current roll, attendance for the selected dates and scores for the whole term. Verify before approval. Each published measure needs ten distinct learners. Present and Late count as attended. The group **Reports** view takes the newest snapshot for each active school with the same year, term and dates. With only two schools, combined attendance and mean score stay blank. Once three schools contribute a measure, its combined rate uses underlying attendance entries or score counts. Use **Download CSV** to review the comparison.

## Release checks

Run `npm run test:campus` for a full migration, tenant isolation, website, LMS and rollover test. Run `npm run test:proprietor` for a disposable PostgreSQL role and isolation test, `npm test` for unit tests, and `npm run test:e2e -- --grep Proprietor` for browser workflows with synthetic data. The portal uses the `proprietor` Edge Function. Apply the proprietor workspaces migration before deploying the function. The shared school exchange reader validates independent network snapshots. The quick register sends up to 500 changed items per request. Each includes its previous value. Supabase checks the school, period and membership under a lock and records a receipt to make retries safe. Initial downloads and refreshes after concurrent edits can still load the complete register.

## Maintenance

Each hosted schema is created from the allowlisted LMS database definitions present at registration. When changing LMS tables, views or database functions, migrate existing hosted schemas in the same release and test both existing and newly provisioned schools. Keep these schemas private. Backup and restore plans must include the school schemas, account mappings, group tables and Storage objects. See [school recovery operations](automatic-recovery.md) for scheduled backups, restore rehearsals and upgrade procedures. The single-school export covers only the selected workspace.
