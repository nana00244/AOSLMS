# Schools and integrations

Open **Schools & integrations** as an administrator. This workspace needs a connection. Save and sync any pending school changes before previewing a report. The server reads the current school database. No provider receives data simply because this feature is enabled.

## Connect independent schools

A school owns a distinct Supabase project, authentication directory, file storage, API functions and frontend origin. Each administrator signs in separately. The school managing a group acts as the hub. Its administrators can review shared totals, open the participating schools, pause participation and export the group report. Connecting does not grant the hub access to staff accounts, learner records, fees or teaching notes.

1. Agree a school year, term, start date and end date. In each participating school, open **Share a report**, choose **School network**, select the period and preview. Check the school name, deployment origin, figures and the recipient's authority.
2. Approve the report for the intended central office. Share the short-lived key securely. The key appears once. Anyone holding it can read that snapshot until access ends. The recipient label is an audit note, not identity verification.
3. At the hub, choose **Connect or update school**. Paste the network key. Check the returned school, project reference and website against independently verified information. Confirm to import. A source controls its own claims. A working key does not certify accreditation.
4. Repeat with a new report to update figures. Each approval publishes a fixed copy. A school includes its own network reports automatically. There is no background transfer. Use the period selector to review earlier dates. A repeated import of the same report counts once. A changed school name or website for a registered project requires administrative verification and a database update.
5. Pause a school to exclude it from the directory's active results and prevent imports until resumed. Pausing preserves previous imports. Revoke the original key separately in the issuing school.

**Reading the figures.** The latest issue for each project and exact period wins. Each school uses the Ghana reporting roster and weekday attendance rules. Attendance counts present and late over all recorded marks. Mean scores weight all complete subject results equally, including unverified marks from the selected term. Gradebook data reflects the time of review. Dates filter attendance and admissions and cannot reconstruct historical grades or transfers.

AOS suppresses a measure when fewer than ten distinct learners contribute. Combined rates need three eligible schools. Suppressed values do not count as zero. Enrolment totals can therefore be partial. These thresholds reduce disclosure risks and are product choices. Overlapping reports may still reveal changes in small groups. Limit access, periods and downloads accordingly. No school ranking is produced.

## Share with an authorised service

Use **Share a report** and select a scope. Preview the exact payload. Download JSON for manual review or create a key for an approved server-side integration. Select a short expiry. **Access history** shows each recipient, report ID, successful read count and last access time in Ghana. Download a frozen copy or revoke a key there. Revocation blocks new reads. It cannot retrieve files or reports already delivered. An inactive issuer or one who loses administrator access cannot authorise reads.

| Scope | Data returned |
| --- | --- |
| network | School identifier and origin, matching period, learner count, attendance counts and complete subject result totals. |
| education | Network metrics plus counts of learners with recorded attendance and complete results. No individual data. |
| emis | A reviewed Census & EMIS or All reports archive. Only school profile, census summary, enrolment, age by class, textbook and infrastructure sheets. Staff registers and improvement notes are excluded. Check school-entered text and small cells carefully before release. |
| accounting | Daily fee receipts for the selected term and year, including older receipts without a year. Approved expenses use transaction dates since they carry no term. Values in the API are integer pesewas. The optional reconciliation CSV uses cedis. Approval does not prove payment. No payroll, vendor names or bank details. |

For EMIS, save a reviewed archive in **Ghana reporting** first. The most recent 100 eligible archives are offered. AOS prepares the exchange. It does not file a Ministry return or post transactions to a third-party ledger. Confirm permission, field mapping, receiving interface, costs and testing with the provider first.

## Version 1 server API

Use the school's displayed endpoint. Send an HTTPS POST to `https://<project>.supabase.co/functions/v1/school-exchange` with `Content-Type: application/json` and `Authorization: Bearer <report-key>`. Use the scope shown during approval.

```json
{"action":"read","scope":"education"}
```

A successful response has an immutable report ID, issue timestamp and report. A minimal example follows.

```json
{
  "id":"e135b7cf-e19a-4d1f-bbdf-a92be42688f6",
  "issuedAt":"2026-10-12T10:00:00Z",
  "report":{
    "version":1,"scope":"education","project":"aaaaaaaaaaaaaaaaaaaa",
    "school":"Example School","site":"https://school.example",
    "period":{"year":"2026/2027","term":1,"from":"2026-09-01","asOf":"2026-10-10"},
    "learners":32,"attendance":{"attended":420,"recorded":470},
    "performance":null,"coverage":{"learnersWithMarks":31,"learnersAssessed":null},
    "basis":"Current gradebook including complete unverified results. Attendance counts present and late among recorded weekday marks."
  }
}
```

Use the project and ID as the import identity. Network and education performance use `{points,results}`. Each metric or count may be null. Census reports include `sheets` with name, headers and rows. Accounting includes currency, unit, basis and `days` with date, receipts and approvedExpenses. Handle text as untrusted plain data. Check authorization before onward use. Store the key in a server secret manager. Never put it in a URL, browser bundle, logs or source control. The issuing database keeps only its digest. The hub requests the report for preview and again for confirmation without retaining the key.

The API rejects unauthorized or mismatched keys (401/403), invalid fields (400), stale previews (409), and oversized requests (413). Each key has a maximum of 1,000 successful reads and 1–30 days of validity. Reissue and revoke to rotate. Retry temporary server failures with backoff. A report key cannot list users, open another report or write data.

## Prepare a new installation

An independent deployment requires its own project, origin, repository and service credentials. Registering a school does not purchase or provision infrastructure. From a trusted checkout, put public deployment metadata in a local JSON file outside version control with six fields.

```json
{
  "project":"aaaaaaaaaaaaaaaaaaaa",
  "site":"https://school.example",
  "brand":"Example",
  "vercel":"prj_ExampleProject12345",
  "repository":"example-school",
  "publishableKey":"sb_publishable_replace_with_real_public_key"
}
```

Run `npm run school:prepare -- path/to/school.json`. The generator writes public configuration, the browser connection policy and branding files under `.temp/deployments/<project>/`. Copy that overlay into a separate clean checkout for the new school. Keep that checkout on its own repository and Vercel project. Never copy a linked CLI folder, environment file, credentials, browser storage or school data. Keep each installation's configuration during future upgrades.

Follow the fresh-project steps in the README using the new project reference and domain. Set the Auth site URL, approved redirects and exact allowed origins for that installation. Apply all migrations, deploy all functions with the import map, then bootstrap the first administrator. Replace the default school settings, crest and website content before publishing. Check MFA, private file access, separate browser storage, and connectivity on that origin before linking. The school exchange function rejects a runtime project that differs from its pinned configuration.

For an existing AOS project apply the school exchange migration and deploy `school-exchange` before the frontend. Run `npm run test:exchange`, unit tests, browser tests and `node scripts/verify-production-connectivity.mjs` to verify the release.
