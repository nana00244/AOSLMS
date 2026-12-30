# Teacher planner

Open **Teacher planner** in a Teacher or Administrator workspace. The planner uses the school year and the selected term. Save drafts online before leaving the page. Refresh for new reviews and staff comments.

## Prepare a week or a term

1. Select a class, subject and term. Choose **New lesson**, then search by NaCCA code, strand or objective. Choose the appropriate teaching level, especially when your school uses a custom class name.
2. For one indicator, choose **Days or periods**. For two to five indicators, choose **One weekly plan** and set **Number of periods**. Assign an indicator to each period, using each selected indicator at least once. For example, assign writing to periods 1 and 3 and reading to period 2. Choose **Prepare weekly plan**. To spread indicators across the term, choose **Separate weeks**. Six to twelve indicators automatically use separate weeks with starting dates seven days apart.
3. Review each teaching period. Choose **Edit lesson notes** to adapt the objectives, examples, expected responses, checks, homework, board summaries and differentiated tasks. Select **Preview lesson notes** to see the tables. Add HTTPS resource links colleagues can access. Keep pupil names, marks and confidential links out of lessons and staff discussions.
4. Review each suggested question and its answer. Edit wording, assign whole marks to criteria, reorder questions, choose other items from the bank or create your own. Check that the example taught does not give away the assessment. Print the scheme or individual notes when needed.
5. Save a draft or confirm your review and submit for approval. To revise a pending submission, withdraw it first. A returned lesson includes private comments. Revise it and submit again.

## Plan one to five periods

A single indicator defaults to two periods. In a combined plan, each repeated indicator continues from its previous period. The same choice is available for suggested reteaching. A single period combines an introduction with independent practice. Longer plans include additional guided practice, work on mistakes and application. **Minutes per day** sets the length of each period. The starter, main activity and reflection times adjust together. Separate the six main activity blocks with blank lines to retain suggested timings. Use one objective per line. Board tables use a vertical bar between cells and a blank line before and after each table.

The first period for each indicator includes a teaching diagram or a concept map. Check the diagram and the suggested curriculum and practice links for your class. In **Edit lesson notes**, change the image or its caption, edit the map words, select **No image**, or upload a JPG, PNG or WebP up to 10 MB. The planner compresses images and saves them with the lesson. Only include images suitable for sharing with colleagues. Use **Add activity** to include up to ten extra activities per period, each with a title and notes. You can also edit or remove resource links.

Choose **Download Word** for an editable DOCX or **Download PDF** for a printable copy. Both downloads use the current notes, tables, images, activities, clickable resources and questions, including unsaved edits. They exclude private feedback, comments and the separate marking guide. Downloads are generated in your browser. Save your draft separately to keep your changes in the planner.

Existing lesson plans retain their original content. Review generated examples against the curriculum, available materials and learner needs before teaching.

## Evidence and coverage

The planner draws on 2,958 indicators across primary and JHS subjects, including all twelve Common Core learning areas. Coverage varies by subject and year group. The coverage percentage is the count of distinct indicators marked taught divided by the distinct indicators in the visible term scheme. It does not certify completion of the national syllabus. Teachers see their own scheme. Administrators see their own plans and submitted, returned, approved and taught work for the class.

**Suggested reteaching** uses the latest recorded Learning Hub or recovery evidence for each active learner and skill. It flags the existing recovery band below 50% after rounding. Skills are ranked by count below threshold, then lowest mean and most recent evidence. Results can include previous terms. Check sample size, date and classroom observations. The rules generate editable suggestions and never assign work or mark an indicator taught on their own.

## Review, collaboration and assessment

- The school administrator acting as headteacher opens **Headteacher review** and approves or requests revisions with feedback. The author cannot approve their own work. A lesson authored by an administrator needs another administrator to sign off.
- After approval the author can record the delivery date and explicitly assign linked Learning Hub practice to active class members. This assigns the existing digital activity for the indicator. Teacher-edited examination questions stay in the planner.
- Authors can share approved lessons with staff teaching the subject. Colleagues can comment and adapt a separate draft through **Shared library**. Private headteacher feedback is withheld from peers. Stopping sharing leaves independent copies intact.
- In **Examination**, select approved or taught lessons, review the included questions and set the paper title, time and instructions. Identical prompts with the same options use the first marking guide. Print **Exam paper** for pupils and **Marking guide** separately for staff. Save a PDF from the print dialog to retain the exact selection. Lesson assessments persist, while the combined paper selection lasts for the current view.

## Release and verification

Apply `20261213164500_teaching_plans.sql` and deploy `learning-hub` with its shared import map before the frontend. The encrypted backup includes `teaching_plans`. The service alone can access the table. RLS intentionally has no client policies. The service checks staff permissions, indicator subject, ownership, workflow and the last update timestamp. Refresh after a conflict.

Run `npm test -- src/planner`, `npm run test:hub-database`, `npm run test:backup`, `npm run build` and `npm run test:e2e -- tests/teacherPlanner.spec.ts`. Browser tests use synthetic school accounts. They verify submitted work through review and teaching, separate print contents, class practice, sharing and copying, mobile scheduling, term separation and student denial. The database test uses disposable PostgreSQL data.

### REA evidence

The pre-change AOS build at commit `0ec09ce` yielded 29 parsed JavaScript files and no parse failures. REA record `ev_9cf1d38aee9bf5f0b67cb69c5542ec66ed21e6297df6e891e8a2efb93407f7b5` and module page `ev_7936ffa01f07d3b6beb5c5c901b688272ff5e74e78b97ec677eac6a010e73623` identify the prior Learning Recovery, study API and curriculum assets. Source review confirmed the reusable skill and latest-result logic in `src/recovery`.

The planner build yielded 32 parsed JavaScript files and no parse failures. REA record `ev_424441da75bd1d91a975361bdc49a78ece368ffac0d2b39ad29d6a0456b0839c` and inventory page `ev_5d8559a82ca2aca35226bad9cf58dce200ab3b6dcef47eeddfd665af595f6c1f` include the separate TeacherPlanner asset. Static semantic graph coverage was partial. The interaction and permission findings rely on browser, endpoint and database tests.
