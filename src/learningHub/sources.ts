export interface CurriculumSource {
  title: string;
  url: string;
  description: string;
  levels: string[];
  subjects: string[];
}

const jhs = ['B7', 'B8', 'B9'];
const primary = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'];
const mirroredJhs = (subject: string, file: string): CurriculumSource => ({
  title: `${subject} · NaCCA B7–B9 curriculum`,
  url: `https://mingycomputersgh.wordpress.com/wp-content/uploads/2023/10/${file}.pdf`,
  description:
    'NaCCA curriculum PDF hosted by the supplied third-party archive. Opens the source document; external reading is not automatically scored.',
  levels: jhs,
  subjects: [subject],
});
const commonCore = [
  ['Mathematics', 'https://nacca.gov.gh/wp-content/uploads/2023/06/MATHEMATICS.pdf'],
  ['Social Studies', 'https://nacca.gov.gh/wp-content/uploads/2026/09/Social-Studies.pdf'],
  ['Computing', 'https://nacca.gov.gh/wp-content/uploads/2023/06/COMPUTING.pdf'],
  ['Science', 'https://nacca.gov.gh/wp-content/uploads/2023/06/SCIENCE.pdf'],
  [
    'Career Technology',
    'https://nacca.gov.gh/wp-content/uploads/2023/06/Career-Technology-k-9-3rd-Aug.08.2021.pdf',
  ],
  [
    'Creative Arts and Design',
    'https://nacca.gov.gh/wp-content/uploads/2023/06/CREATIVE-ARTS-AND-DESIGN.pdf',
  ],
  [
    'Religious and Moral Education',
    'https://nacca.gov.gh/wp-content/uploads/2023/06/Religious-and-Moral-Education.pdf',
  ],
  ['Ghanaian Language', 'https://nacca.gov.gh/wp-content/uploads/2023/06/GHANAIAN-LANGUAGE.pdf'],
  ['French', 'https://nacca.gov.gh/wp-content/uploads/2023/06/FRENCH-LANGUAGE.pdf'],
  ['English Language', 'https://nacca.gov.gh/wp-content/uploads/2023/06/ENGLISH-LANGUAGE.pdf'],
  ['Arabic', 'https://nacca.gov.gh/wp-content/uploads/2023/06/ARABIC.pdf'],
  [
    'Physical Education and Health',
    'https://nacca.gov.gh/wp-content/uploads/2023/06/PHYSICAL-EDUCATION-AND-HEALTH.pdf',
  ],
];
export const curriculumSources: CurriculumSource[] = [
  {
    title: 'NaCCA standards-based curriculum (2019)',
    url: 'https://nacca.gov.gh/learning-areas-subjects/new-standards-based-curriculum-2019/',
    description:
      'Official curriculum directory for primary learning areas. The site may be temporarily unavailable; the archive below provides additional access.',
    levels: ['KG1', 'KG2', ...primary],
    subjects: ['All subjects', 'English Language'],
  },
  {
    title: 'Ministry of Education curriculum resource hub',
    url: 'https://curriculumresources.edu.gh/',
    description:
      'Official portal with learner and teacher resources. Its current homepage focuses on SHS and also links to Basic and JHS levels; check each resource’s level before assigning.',
    levels: ['KG1', 'KG2', ...primary, ...jhs, 'SHS'],
    subjects: ['All subjects'],
  },
  {
    title: 'Primary and kindergarten curriculum archive',
    url: 'https://mingycomputersgh.wordpress.com/gesnacca-new-curriculum-for-2019/',
    description:
      'Supplied archive of 2019 curriculum documents: Mathematics, Science, English, Ghanaian Language, French, Computing, History, Creative Arts, RME, Physical Education, and Our World and Our People.',
    levels: ['KG1', 'KG2', ...primary],
    subjects: ['All subjects'],
  },
  {
    title: 'Common Core Programme B7–B9 archive',
    url: 'https://mingycomputersgh.wordpress.com/2023/10/21/download-the-new-gesnacca-curriculum-full-b7jhs1-to-b9jhs3/',
    description: 'Supplied index of NaCCA JHS curriculum documents across learning areas.',
    levels: jhs,
    subjects: ['All subjects'],
  },
  ...commonCore.map(([subject, url]) => ({
    title: subject + ' · NaCCA Common Core Programme B7–B9',
    url,
    description:
      'NaCCA curriculum with content standards, indicators and classroom examples. Lesson references use PDF viewer pages.',
    levels: jhs,
    subjects: [subject],
  })),
  mirroredJhs('Mathematics', 'mathematics-1'),
  mirroredJhs('Science', 'science'),
  mirroredJhs('English Language', 'english-language'),
  mirroredJhs('Computing', 'computing'),
  mirroredJhs('Social Studies', 'social-studies'),
  mirroredJhs('Creative Arts and Design', 'creative-arts-and-design'),
  mirroredJhs('Career Technology', 'career-technology-k-9-3rd-aug.08.2021'),
  mirroredJhs('Religious and Moral Education', 'religious-and-moral-education'),
  mirroredJhs('Ghanaian Language', 'ghanaian-language'),
  mirroredJhs('Physical Education and Health', 'physical-education-and-health'),
  {
    title: 'Mathematics · NaCCA B4–B6 curriculum',
    url: 'https://mingycomputersgh.wordpress.com/wp-content/uploads/2019/08/maths-upper-primary-b4-b6.pdf',
    description:
      'Upper-primary curriculum PDF in the supplied archive. Curriculum reference rather than a scored in-app lesson.',
    levels: ['B4', 'B5', 'B6'],
    subjects: ['Mathematics'],
  },
  {
    title: 'Science · NaCCA B4–B6 curriculum',
    url: 'https://mingycomputersgh.wordpress.com/wp-content/uploads/2019/08/science-upper-primary-b4-b6.pdf',
    description:
      'Upper-primary curriculum PDF in the supplied archive. Curriculum reference rather than a scored in-app lesson.',
    levels: ['B4', 'B5', 'B6'],
    subjects: ['Science'],
  },
];
