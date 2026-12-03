# Register attendance and report cards — 3 December 2026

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

The fix is a frontend change and requires deployment of the rebuilt frontend for existing hosted clients to receive it. No database migration is required.
