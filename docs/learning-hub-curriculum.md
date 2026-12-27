# Learning Hub curriculum source ledger

## JHS coverage, December 2026

The [supplied Common Core PDFs](../src/learningHub/sources.ts) map to **1,510 indicator lessons**. Another 15 Mathematics and Science lessons cover broader content standards and keep their original assignment IDs. The JHS collection has 1,525 lessons, 9,678 multiple-choice questions and 1,363 teacher-assessed tasks.

| Subject | JHS 1 | JHS 2 | JHS 3 |
| --- | ---: | ---: | ---: |
| Mathematics | 74 | 58 | 52 |
| Social Studies | 17 | 18 | 20 |
| Computing | 56 | 39 | 37 |
| Science | 53 | 46 | 56 |
| Career Technology | 44 | 43 | 48 |
| Creative Arts and Design | 33 | 34 | 34 |
| Religious and Moral Education | 27 | 22 | 20 |
| Ghanaian Language | 48 | 28 | 28 |
| French | 64 | 55 | 48 |
| English Language | 53 | 49 | 51 |
| Arabic | 69 | 71 | 61 |
| Physical Education and Health | 19 | 18 | 17 |
| **Total** | **557** | **481** | **472** |

Each subject and indicator code has a [dedicated explanation, worked example and two practice questions](../src/learningHub/jhsWorkedBank.json). These 3,020 questions provide feedback after each answer. They use the indicator practice route so older saved catalogue attempts retain their question order.

The [original JHS bank](../src/learningHub/jhsBank.json) covers 144 indicators and the [catalogue](../src/learningHub/catalog.ts) covers three further Science indicators. For the [remaining outcomes](../src/learningHub/jhsIndicatorsBank.json), related lessons share supplementary examples and four matching exercises. Each also has a task with two marking criteria for a teacher to assess. Oral exercises use a partner or teacher. Ghanaian Language uses Twi examples with prompts for the language studied locally.

Social Studies references include [Parliament’s history](https://library.parliament.gh/about.php), the [1992 Constitution](https://judicial.gov.gh/index.php/the-constitution) and the [NPRA pension framework](https://npra.gov.gh/assets/documents/Public-Notice-Unclaimed-Pensions.pdf). Health examples draw on WHO guidance on [physical activity](https://www.who.int/news-room/fact-sheets/detail/physical-activity) and [diet](https://www.who.int/news-room/fact-sheets/detail/healthy-diet), [Red Cross first aid](https://www.redcross.org/take-a-class/first-aid/performing-first-aid/first-aid-steps) and [CDC guidance on head injuries](https://www.cdc.gov/heads-up/response/index.html).

Pages count from the PDF cover. Codes use B7, B8 and B9. Count indicator rows once, excluding cross-references in examples, continuation headers and repeated pages. The table heading and surrounding sequence disambiguate repeated codes and incorrect grade prefixes. The bank records these cases under `printedCode`. For example, Computing page 39 repeats B7.2.1.1.3 for a later outcome recorded as B7.2.1.1.7. French page 161 prints B9.9.31.4 for B9.9.3.1.4. Spacing, missing separators and obvious transcription errors such as B982.1.1.1 on Computing page 57 are normalised.

### Review of JHS content

The review matched the 1,510 subject and indicator pairs to their source pages, including the numbering exceptions above. These indicators have 9,633 multiple-choice questions and 1,363 teacher tasks. The other 45 questions belong to the 15 older standard-level lessons. Reviewers compared objectives, explanations, examples, response choices and feedback, using extracted curriculum text and targeted checks of the original passages. This was an automated and AI-assisted review. It did not include classroom trials or independent teacher and native-speaker approval.

When comparing full pension eligibility at age 60, see the [SSNIT teaching guide, PDF page 22](https://www.ssnit.org.gh/wp-content/uploads/2026/04/TG-JHS-Read.pdf#page=22). For children’s rights, see [articles 25 and 28 of Ghana’s Constitution](https://www.aanma.gov.gh/documents/1992%20Constitution%20of%20Ghana.pdf#page=18). Health lessons also use [WHO guidance on adolescence](https://www.who.int/health-topics/adolescent-health) and the [CDC activity intensity guide](https://www.cdc.gov/physical-activity-basics/measuring/).

After an edit, run `npm run grading:generate` and release the generated grading bank, lesson catalogue and skill index together. Keep existing indicator IDs and question meanings stable for saved work. Check that a learner has all required information in the question or choices, that explanations still work with shuffled options and that both halves of a paired response require a decision.

## Original Mathematics and Science lessons, October 2026

## Source identity and access

- [NaCCA Mathematics Common Core Programme B7–B9](https://mingycomputersgh.wordpress.com/wp-content/uploads/2023/10/mathematics-1.pdf): inspected the 259-page PDF linked from the supplied JHS archive. The cover names NaCCA / Ministry of Education and September 2020. This is an original NaCCA document hosted on a third-party mirror, not a document authored by the archive owner.
- [NaCCA Science Common Core Programme B7–B9](https://mingycomputersgh.wordpress.com/wp-content/uploads/2023/10/science.pdf): inspected the 170-page PDF linked from that archive; page footers identify NaCCA / Ministry of Education 2021. Standards and indicator identifiers below were read from the document.
- [Supplied JHS archive](https://mingycomputersgh.wordpress.com/2023/10/21/download-the-new-gesnacca-curriculum-full-b7jhs1-to-b9jhs3/): its links were followed to Mathematics, Science, Computing, English Language, Social Studies, Creative Arts and Design, Career Technology, RME, Ghanaian Language, and Physical Education and Health PDFs. Those direct PDF URLs form the broader reference directory.
- [Supplied 2019 primary archive](https://mingycomputersgh.wordpress.com/gesnacca-new-curriculum-for-2019/): inspected its KG and primary subject listings. Opened its B4–B6 Mathematics (183 pages) and Science (69 pages) PDFs to verify the direct reference links. No primary scored lessons are claimed in this release.
- [Official NaCCA 2019 directory](https://nacca.gov.gh/learning-areas-subjects/new-standards-based-curriculum-2019/): two fetch attempts timed out. The requested official URL is retained as a reference, but its live page contents were not verified. The mirrored original PDFs supplied the detailed alignment evidence.
- [Official Ministry of Education resource portal](https://curriculumresources.edu.gh/): the current homepage was inspected. It chiefly presents SHS/SHTS/STEM Year 1–3 learner and teacher materials, with Basic and JHS menu links. It must not be represented as an exclusively JHS content source.

## Alignment register

Page numbers below are **one-based PDF viewer pages**, not the curriculum's printed pagination. The catalog's `standard` field can identify either a content standard (four numeric components) or a narrower indicator (five components). These are references to selected learning outcomes, not claims that a short lesson assesses the entire standard.

| Lesson ID | Catalog reference | Verified supporting indicators | PDF pages |
| --- | --- | --- | --- |
| b7-math-fractions | B7.1.3.1 | B7.1.3.1.1, B7.1.3.1.2 | Mathematics 47–49 |
| b7-math-add-fractions | B7.1.3.2 | B7.1.3.2.1, B7.1.3.2.2 | Mathematics 49–50 |
| b7-math-equations | B7.2.3.1 | B7.2.3.1.4 | Mathematics 76 |
| b8-math-operations | B8.1.3.1 | B8.1.3.1.1, B8.1.3.1.2, B8.1.3.1.3 | Mathematics 132–134 |
| b8-math-inequalities | B8.2.3.1 | B8.2.3.1.1, B8.2.3.1.2, B8.2.3.1.3 | Mathematics 151–152 |
| b8-math-probability | B8.4.2.1 | B8.4.2.1.1, B8.4.2.1.2 | Mathematics 191–192 |
| b9-math-proportion | B9.1.4.1 | B9.1.4.1.1, B9.1.4.1.2 | Mathematics 205–206 |
| b9-math-rational-inequalities | B9.2.3.1 | B9.2.3.1.1, B9.2.3.1.2 | Mathematics 220–221 |
| b9-math-statistics | B9.4.1.2 | B9.4.1.2.2, B9.4.1.2.3 | Mathematics 247–248 |
| b7-science-matter | B7.1.1.1 | B7.1.1.1.1, B7.1.1.1.2, B7.1.1.1.3 | Science 39–40 |
| b7-science-elements | B7.1.1.2 | B7.1.1.2.1 | Science 41 |
| b7-science-cells | B7.1.2.1 | B7.1.2.1.1, B7.1.2.1.2 | Science 42–43 |
| b8-science-mixtures | B8.1.1.1 | B8.1.1.1.1 | Science 89–90 |
| b8-science-separation | B8.1.1.1.2 | B8.1.1.1.2 | Science 90 |
| b8-science-atoms | B8.1.1.2 | B8.1.1.2.1 | Science 91 |
| b9-science-compounds | B9.1.1.1.2 | B9.1.1.1.2 | Science 124–125 |
| b9-science-acids | B9.1.1.1.3 | B9.1.1.1.3 | Science 125 |
| b9-science-bonding | B9.1.1.2 | B9.1.1.2.1 | Science 126 |

## Authoring and interpretation

The prose, examples, numerical values and questions were independently written for this LMS. The references provide curriculum alignment; they are not reproduced as a textbook. Financial percentages are explicitly hypothetical exercises. Science activities use teacher supervision where heating or chemicals are involved. The short readings also contain prerequisite explanations that support the cited outcome.

The original lessons each have three questions. The Hub preserves the teacher-only recovery worksheets for indicators that also have student practice. A practice score measures the questions attempted and cannot certify mastery of a whole standard.

## Verification

Run `npm run grading:generate` after changing the bank. The build checks the compressed grading keys and catalogue. The curriculum tests cover subject and level combinations, unique lesson and question references, distinct choices, source links, practice navigation and agreement with server grading.
