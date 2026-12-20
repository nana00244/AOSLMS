# Recovering AOS school data

See [automatic backups and per-school recovery](automatic-recovery.md) for scheduled restore points, attachments and hosted school procedures.

## Choose the right copy

| Copy                         | What it includes                                                                                                                                                                                         | How to use it                                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Administrator workspace JSON | The school's current local workspace, including unsynced edits visible on that device and references to uploads                                                                                          | Review and restore through Settings in the same school and academic cycle. Store this unencrypted file privately.          |
| Pending entries download     | Unsynced workspace operations belonging to one account                                                                                                                                                   | Recover through the pending entries panel while signed into that account. Review conflicts and preserve the original file. |
| Encrypted school directory   | Confirmed workspace records, profile links, save receipts, audit history, academic year archives, the four Learning Hub tables, support plans, teaching plans, BECE attempts and all objects in the student photos, learning files and website buckets | An authorised operator verifies this copy and rehearses recovery on an isolated, disposable local Supabase instance.       |
| Provider recovery            | Database, Auth identities and other provider-managed services according to the school's recovery arrangement                                                                                             | Keep a separate provider recovery plan for live service restoration. Confirm its scope and retention with the operator.    |

The operator archive does not contain passwords, MFA factors, browser queues, device-only quizzes, unfinished forms, cached sessions, deployment secrets or the application itself. Keep the matching software release, schema migrations and curriculum with your recovery records. Never clear browser storage during an outage before reconciling unsynced work.

## Browser restore

Use **Settings → Workspace backup & restore**. First save a copy of the current workspace. Reconnect and let pending changes finish syncing. Select the trusted JSON export, review the school name, academic year, learner and payment totals and removal count, then type **RESTORE SYSTEM** to confirm. The browser retains current accounts, teaching assignments and audit log. Confirm the sync banner clears and reopen the records before declaring recovery complete.

The SHA-256 checksum detects accidental damage. It does not prove who exported a file. New exports include a project identifier. Older v1 files must have an administrator identity in common with the current school. Check their provenance separately. The browser enforces a 64 MiB file limit and checks the actual change set against server limits of 10,000 changes and 20 MiB, allowing room for request metadata. If those limits are exceeded, preserve the file and involve the operator. The encrypted archive reader accepts school directories only. It cannot import a browser JSON file.

## Operator backup and verification

Use Node 22 and the application's installed dependencies on a trusted operator computer. Apply the matching schema including academic year archives on both source and drill target. The tool has no production URL or credentials by default. Supply secrets in the process environment through the operator's secret manager. Never use a browser environment variable or a command-line passphrase.

1. Pause school edits, uploads and account changes for a consistent capture. Have staff finish pending sync where possible. The tool reads tables and object inventories twice to detect changes. This is a maintenance-window export across services and carries no database snapshot guarantee.
2. Set `AOS_BACKUP_URL` to the source HTTPS Supabase origin without a trailing slash. Set `AOS_BACKUP_SERVICE_KEY` to its server-only service key. Set `AOS_BACKUP_PASSPHRASE` to a strong unique passphrase of at least 16 characters. Escrow it separately. Losing it makes recovery impossible.
3. Choose an unused directory outside the checkout, in protected storage. Its parent must exist. Run the first command below, substituting the real path. It creates a fresh directory and seals each table page and file independently using AES-256-GCM with a key derived by scrypt. Only the final authenticated manifest marks a completed export.
4. Run the second command on a separate protected copy with only the passphrase available. Record the capture time, row counts and file count. If verification fails, preserve the last verified backup and retry the capture using a new directory. Keep the entire directory together, including the salt.

```sh
npm run school:backup -- create <new-directory>
npm run school:backup -- verify <existing-directory>
```

A failed export can indicate concurrent writes, missing referenced photos or learning files, an inaccessible bucket, or outdated schema. Resolve the cause before accepting a new copy. A valid export covers stored objects, including website assets. It does not validate external website links.

## Isolated restoration drill

Use a freshly migrated local Supabase stack on a protected machine with network access restricted to the operator. The destination must use `http://127.0.0.1:<port>`. Keep it separate from the source and other projects. Never port-forward a live instance. Restored school data and storage objects are readable by local operators and public website assets remain public in that local stack.

Set `AOS_RESTORE_URL` and `AOS_RESTORE_SERVICE_KEY` for that local instance. Supply the archive passphrase through `AOS_BACKUP_PASSPHRASE`. No source key is needed.

```sh
npm run school:backup -- restore-local <existing-directory>
```

The tool authenticates the archive and checks the destination for existing records and files before restoring anything. It uses banned placeholder Auth identities with random passwords for foreign keys. Profile modification times and generated audit identifiers can differ in the drill. The tool checks restored records against the archived digests and downloads each restored file to verify its bytes. Absolute website links remain as archived.

The drill writes incrementally across services. If it fails, discard the isolated target and rehearse again on a fresh one. Never use the drill target as a live school. In a real incident, restore identity and access services through the provider's recovery process and reconcile workspace totals, historic reports, fees, Learning Hub activity and file access before allowing edits. Reconcile each returning device's pending work before attempting retries from another academic cycle.

## Local automated checks

```sh
npm run test:backup
npm test -- src/workspaceBackup.test.ts
```

These use synthetic data and exercise archive encryption, corruption checks, paginated restore, file round trips, incomplete captures and browser safeguards. They do not certify a hosted Supabase backup or replace a local restoration drill with the matching schema.
