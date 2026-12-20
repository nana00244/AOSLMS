# AOS synchronisation and school recovery

## Before working offline

Open **Synchronisation centre** on a trusted device, wait for the app and workspace to become available, and open Learning recovery, the intervention list and relevant profiles online. Keep this browser signed in. The centre distinguishes the workspace revision from the time of the latest successful sync. It shows outstanding school saves, assessments, learning support, family entries, reminder reviews and learner practice for the signed-in account. One school save may appear in several categories.

Pending evidence appears separately from confirmed results. A successful paper check entered offline does not clear an official reminder. Interim recovery exports are marked as drafts. On reconnect choose **Sync all changes**. Use **Pending saves** for competing workspace edits and **Learning recovery** for competing evidence. Sign in as the original account on the same device if work remains after sign-out. Clearing storage or losing the device can lose unsent work. Cloud backups include confirmed records only.

Group users should enable offline access separately. See [school groups](school-groups.md). The portal checks access, rejects mismatched periods and keeps local before and after values. For a long queue it checkpoints progress every 20 batches. A receipt binds an operation to its school, actor and contents.

## Backup health

Primary school administrators can use **Synchronisation centre → Check automatic backup**. For a hosted campus use **Open school → School years → Check backup health**. The control displays verification status only. Restoration requires a database operator. Investigate stale points, repeated file attempts or failed rehearsals before closing the year.

Supabase Cron polls every five minutes for a school due for its daily snapshot. It handles one school per invocation. The database also takes points before rollover, before versioned upgrades and before a hosted restore. A daily rehearsal decrypts the snapshot, verifies the point and table identities, recreates typed rows in temporary tables and checks row counts. Fourteen fully verified daily points are retained per school along with upgrade, rollover and operator points. Monitor capacity and review older points and unreferenced file generations under the school's retention policy.

The primary school uses UUID 00000000-0000-0000-0000-000000000000. Other IDs are hosted campus UUIDs. Database snapshots are encrypted inside the project. File contents are sealed in authenticated chunks in the private aos-recovery bucket with a distinct random key per object version. File verification is asynchronous. A copied file is downloaded and checked before acknowledgement. The worker checks copies again after 30 days. Auth credentials, MFA factors and invitation secrets are excluded. Account mappings and grant references are recorded for reconciliation. Keep separate protected, off-project backups for whole-project loss. Keys and scheduled copies share the Supabase project's trust boundary.

## Deployment and upgrades

Apply migrations in order and deploy proprietor and backup-files using the repository configuration. For a new installation, point the private worker configuration at that project's backup-files Edge Function. The following command runs as the database operator after replacing PROJECT_REF with the verified project identifier.

```sql
insert into private.recovery_config(id,endpoint)
values (true,'https://PROJECT_REF.supabase.co/functions/v1/backup-files')
on conflict(id) do update set endpoint=excluded.endpoint;
select jobname, active from cron.job where jobname like 'aos-school-%';
select school,version,public.school_backup_health(school) from private.school_versions;
```

The worker uses short-lived, single-use tickets. Never publish a ticket, backup key or service credential. Inspect private.recovery_events and Cron job status for failures. For a new schema release extend private.upgrade_school with an ordered step, backup before the change, migrate existing and newly installed schemas and advance the version only within the successful transaction. Test both paths in disposable PostgreSQL. A failed migration rolls back its transaction. Rehearse compatibility before any downgrade. Cross-version activation is blocked.

## Restore procedure

Use a trusted database maintenance session. Confirm the school ID, period and recovery point with the school. Replace the parameter names below with bound UUIDs. Review the file manifest and authentication mappings privately. Never paste decrypted rows into shared logs.

1. Compare the school's recovery events and list its points. Rehearse the selected point in a separate transaction. The following query only returns the school identifier. The temporary tables disappear at commit.

```sql
select id,reason,version,created,verified from private.recovery_points
where school = :school order by created desc;
select private.stage_school_backup(:school,:point)->>'school';
```

2. For a missing attachment, check the intended version in the point's manifest. Request recovery only for the authorised object. The worker verifies the encrypted copy, recreates a missing object and checks the result. A different existing file is preserved for manual reconciliation.

```sql
update private.recovery_files f set restore_requested=true, attempted=null
where f.school=:school and f.id=:file and f.verified is not null
and exists(select 1 from private.recovery_manifest m where m.point=:point and m.file_id=f.id);
```

3. For hosted school activation, reconcile outstanding devices, pause the campus, record the current paused revision and confirm the backup version, accounts and file status. Run private.restore_school with the school UUID, point UUID and paused revision in a new transaction. This replaces the selected campus's operational tables and year records. It preserves current profiles, audit history, replay receipts, grant controls and group reports. The operation refuses active campuses, changed access profiles, missing verification, reused points and version mismatches. It creates a fresh rollback point first. Inspect the resulting roll, attendance, grades, assignments, interventions, archives and site before resuming the campus. Review queued edits on each returning device.

4. For the primary installation use the staged tables for operator-led reconciliation and the separate school backup tooling for an isolated restore. The hosted replacement routine cannot target the primary database. Never run a production restore as a test.

Run `npm run test:campus`, `npm run test:backup`, `npm test` and `npm run test:offline` for the synthetic database, file and browser checks.
