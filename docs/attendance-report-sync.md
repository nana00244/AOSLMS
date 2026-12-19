# Register attendance and report cards

## Current calculation — 19 December 2026

Each weekday with at least one saved mark in a class counts as one session for that class and term. CSV imports and manual register saves count the same way. Corrections replace marks on that date. Present and Late count as attended. A missing mark leaves the pupil's attended count unchanged. A class with no saved sessions shows a dash on the report.

In **Attendance**, select the class and use **Choose a saved date** to find registers across months. **Undo register** stays visible in both Daily register and Monthly audit. It becomes available after selecting a saved day and saving or discarding any draft. Check the class, date and term in the confirmation. This clears all marks for that register, including rows outside the current search. Save the corrected register to restore the session.

The stored mark key contains date, term and student ID. The student's class history records the former class, transfer date, year and term. The transfer date is the first day in the new class. Earlier dates stay on the former register. Monthly audits, imports, teacher access and report totals use these dates. Each new stay starts a fresh attendance count. A transfer in a later term leaves prior term counts in the earlier class.

For a move that predates this feature, edit the student in Student directory, keep the current class selected and enter the previous class, transfer date and term. Without that information, older marks remain associated with the current class. Migration `20261219221053_attendance_transfer_history.sql` updates derived totals without changing original marks or archived years.

Staff reports and printouts use `termRegister` so pending local changes appear immediately. A student can only see their own marks, so their session total comes from the database's `class-register` calculation. Migration `20261219215053_class_register_sessions.sql` replaces the earlier school-wide calculation described below.

## Previous behavior — 3 December 2026

The report editor previously copied the current attendance counts into `conduct.attendanceAttended` and `conduct.attendanceTotal` whenever a report was saved, including saves that only changed remarks. The report sheet preferred those stored values over the register. Later attendance saves and realtime refreshes could therefore load correctly while the report continued showing old totals.

Report sheets, class printouts and the report editor now calculate attendance from the pupil's complete term register using `attendanceSummary`. The editor displays read-only live totals and no longer writes attendance snapshots. Old override fields remain stored for compatibility but are ignored. All months in the term contribute; only recorded weekdays count. Present and Late count as attended, while Absent and Excused count toward total recorded sessions. No marks displays an em dash; recorded absences can correctly display zero attended.

## Live database check

Read-only queries on the configured school database found 12,767 attendance records: 3,721 in September, 4,588 in October, 3,991 in November, and 467 in December, all tagged Term 1. Of 201 conduct records containing attendance overrides, 139 differed from the corresponding register totals. The query accounted for the storage layer's `o:` key prefix. The existing `workspace_revisions` table is published through Supabase Realtime. No production attendance or report records were modified.

## REA observation

An isolated local browser fixture used the real application and subscription callback, with synthetic school data and intercepted backend requests. REA passively captured the same open report before and after an externally driven attendance change:

- Before: 63 attended out of 65 recorded weekdays across September–November, despite a legacy 20/22 override. Evidence `ev_070e0b6882a003564b05d5d04fef1e385b4204633899796fe7ee36c246de8696`.
- After a new Present entry and revision notification: 64/66, without navigation or reload. Evidence `ev_3623bb2a6ed732edcb2042be3c1001dac6f0241b31820212a72d2a7525ca40ba`.

REA observed rendered viewport pixels; it did not drive the changes or verify production WebSocket delivery. The controlled browser tests separately exercise the actual revision callback, report editor updates, corrections, deletion, term separation, register saves and class printing. The production publication check is configuration evidence, not an end-to-end live-device test.

Validation in the original workspace: 187 unit tests passed (2 optional fixture tests skipped); all 5 targeted attendance/report browser checks passed; TypeScript, production build and formatting checks passed. Deployment preparation applied the attendance changes to the latest GitHub main while preserving its newer offline reports, authentication and test-fixture fixes. On that checkout, 242 unit tests passed (2 optional fixture tests skipped).

## Superseded school-wide calculation

The follow-up audit confirmed a pupil with monthly Present counts of 14, 16, 14 and 3, plus 2 marked absences. The correct result is 47 attended out of 63 school session days, with 14 unmarked days. A pupil's 49 marked days is not the school-session denominator. Session days are distinct recorded weekdays across the school for the selected term; an entirely unrecorded day cannot be inferred to be a school session or holiday.

Migration `20261203222626_register_report_attendance_totals.sql` recalculates every pupil's stored report totals whenever the workspace revision advances, in the same locked transaction as the register save and before realtime publication. It preserves all teacher marks and other conduct fields, and retains a restricted copy of the pre-migration conduct records. Even older clients cannot persist arbitrary report attendance overrides: the commit recalculates them. The generated `attendanceSource: register` marker identifies canonical totals in teacher/student-scoped snapshots.

Attendance, conduct and pupil saves now return a freshly read database snapshot, including all report totals affected by the commit, instead of an acknowledgement containing only the manually changed entries. The frontend derives attended counts from marks and uses the canonical school-session denominator, falling back to distinct visible register dates when no canonical total exists.

Production backfill verification: all 235 generated report records match their register aggregates, with zero mismatches. The count of 12,767 teacher marks and their checksum `100b499864b4f4239ea679ad7abe9734` were unchanged. A rolled-back production transaction verified that saving an obsolete attended total is corrected to 47/63 at commit.

Validation: 244 unit tests passed, the PostgreSQL regression covers 47/63 plus insert/correction/delete, cross-pupil session totals, term isolation, legacy overrides and permissions, and five targeted browser checks passed. The production build passed. The workspace Edge Function and database migration are deployed; the frontend is published through the accompanying GitHub commit.
