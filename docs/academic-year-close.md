# Closing an academic year

Apply migration `20261213090000_academic_year_archives.sql`, then deploy the updated workspace and report remark functions and the frontend together. Refresh prepared devices before using new blank scores or closing a year. An older client may still assume every recorded component is a number.

1. Administrators enter the first year in Settings. Within that year, changing the term retains the other terms. Report editing cannot rename the year.
2. Before closing a year, check all devices have synced pending entries and verify a full school backup. A browser workspace download excludes archived years, Learning Hub records and file contents.
3. Save other settings, then choose **Review year-end archive**. Check the learner and record counts. Supply a later year in YYYY/YYYY format, the next Term 1 vacation and Term 2 reopening dates. Confirm by typing the current year. The database rejects a stale preview or a repeat close.
4. In Report cards, administrators can select a closed year, term and class and reprint individual or class reports online. These use the roster, coursework, scores, attendance and branding captured at close. Photos still require the referenced private storage objects. The archive preserves source records, not rendered PDF files.
5. The new Term 1 starts with empty grade, attendance, coursework and verification records. Class placement remains unchanged. Review promotions and bills before entering new marks. Separate Learning Hub records, fee templates, payments, messages and resources remain in place. Previously undated payment years are assigned to the closing year.

An offline save from a closed year is retained for inspection. Download its pending entries before discarding it and review with the administrator. It cannot overwrite the new year, even through conflict resolution or pending-file recovery. Historical data already lost before the first archive cannot be reconstructed by this feature.

New unassessed report components are stored as null. A numeric zero remains an actual mark. Only subjects with both components can receive a total, proficiency or AI remark. Existing numeric zeros retain their historical meaning. The coursework rules for shared SBA denominators and absence penalties are unchanged.
