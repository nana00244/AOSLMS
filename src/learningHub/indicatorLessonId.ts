// The curated JHS assignments predate generated lesson IDs. Both the client
// and grading function must address the saved assignment by its original ID.
const jhsLessonIds: Record<string, string> = {
  'Mathematics:B7.1.3.1': 'b7-math-fractions',
  'Mathematics:B7.1.3.2': 'b7-math-add-fractions',
  'Mathematics:B7.2.3.1': 'b7-math-equations',
  'Mathematics:B8.1.3.1': 'b8-math-operations',
  'Mathematics:B8.2.3.1': 'b8-math-inequalities',
  'Mathematics:B8.4.2.1': 'b8-math-probability',
  'Mathematics:B9.1.4.1': 'b9-math-proportion',
  'Mathematics:B9.2.3.1': 'b9-math-rational-inequalities',
  'Mathematics:B9.4.1.2': 'b9-math-statistics',
  'Science:B7.1.1.1': 'b7-science-matter',
  'Science:B7.1.1.2': 'b7-science-elements',
  'Science:B7.1.2.1': 'b7-science-cells',
  'Science:B8.1.1.1': 'b8-science-mixtures',
  'Science:B8.1.1.1.2': 'b8-science-separation',
  'Science:B8.1.1.2': 'b8-science-atoms',
  'Science:B9.1.1.1.2': 'b9-science-compounds',
  'Science:B9.1.1.1.3': 'b9-science-acids',
  'Science:B9.1.1.2': 'b9-science-bonding',
};

// Saved lessons retain the IDs assigned by the original curriculum imports.
const previousRmeCodes: Record<string, string> = {
  'B1.4.1.1.1': 'B1.4.1.1',
  'B5.1.1.1.2': 'B5.1.1.2.2',
  'B6.5.2.1.1': 'B6.5.1.1.3',
};

const previousArtsCodes: Record<string, string> = {
  'B1.1.1.1.1': 'B1.1.1.1',
  'B1.1.1.1.2': 'B1.1.1.2',
  'B1.1.1.1.3': 'B1.1.1.3',
  'B1.1.1.1.4': 'B1.1.1.4',
  'B1.1.2.2.1': 'B1.2.2.1',
  'B1.1.2.2.2': 'B1.2.2.2',
  'B1.1.2.2.3': 'B1.2.2.3',
  'B1.1.2.2.4': 'B1.2.2.4',
  'B1.1.2.3.1': 'B1.2.3.1',
  'B1.1.2.3.2': 'B1.2.3.2',
  'B1.1.2.3.3': 'B1.2.3.3',
  'B2.1.1.1.1': 'B2.1.1.1',
  'B2.1.1.1.2': 'B2.1.1.2',
  'B2.1.1.1.3': 'B2.1.1.3',
  'B2.1.1.1.4': 'B2.1.1.4',
  'B2.1.2.2.1': 'B2.2.2.1',
  'B2.1.2.2.2': 'B2.2.2.2',
  'B2.2.2.2.3': 'B2.2.2.3',
  'B2.2.2.2.4': 'B2.2.2.4',
  'B2.2.2.3.1': 'B2.2.3.1',
  'B2.2.3.5.1': 'B2.3.5.1',
  'B2.1.4.6.1': 'B2.4.6.1',
  'B3.1.1.1.1': 'B3.VA.1*',
  'B3.1.1.1.3': 'B3.VA.2*',
  'B3.1.2.2.1': 'B3.VA.3*',
  'B3.1.2.3.3': 'B3.VA.4*',
  'B3.2.1.1.1': 'B3.PA.1*',
  'B3.2.2.2.1': 'B3.PA.2*',
  'B3.2.2.3.3': 'B3.PA.3*',
  'B3.2.3.5.1': 'B3.PA.4*',
  'B3.1.3.4.1': 'B3.VA.5*',
  'B3.2.3.4.1': 'B3.PA.5*',
  'B3.1.4.7.1': 'B3.VA.6*',
  'B3.2.4.7.1': 'B3.PA.6*',
  'B4.2.4.7.2 (Topical issues)': 'B4.2.4.7.3',
};

function previousCodes(subject: string | null): Record<string, string> | undefined {
  if (subject === 'Creative Arts') return previousArtsCodes;
  if (subject === 'Religious and Moral Education') return previousRmeCodes;
}

export function currentPracticeCode(subject: string | null, code: string | null) {
  const previous = previousCodes(subject);
  if (!previous || !code) return code;
  return Object.keys(previous).find((key) => previous[key] === code) ?? code;
}

export function indicatorLessonId(subject: string, code: string) {
  const jhs = jhsLessonIds[subject + ':' + code];
  if (jhs) return jhs;
  code = previousCodes(subject)?.[code] ?? code;
  return `nacca-${subject.toLowerCase()}-${code.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
}
