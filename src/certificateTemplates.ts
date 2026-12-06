import type { CertificateDesign, DigitalCertificate } from './data';

export interface CertificateTemplate {
  id: string;
  name: string;
  category: string;
  layout: 'heritage' | 'ribbon' | 'corners' | 'ledger' | 'laurel' | 'banner';
  palette: CertificateDesign['palette'];
  font: CertificateDesign['font'];
  award: string;
  citation: string;
}

// Original, code-drawn designs. No third-party template artwork is bundled.
export const certificateTemplates: CertificateTemplate[] = [
  {
    id: 'scholar',
    name: 'The Scholar',
    category: 'Academic',
    layout: 'heritage',
    palette: 'gold',
    font: 'classic',
    award: 'Academic Excellence',
    citation:
      'In recognition of exceptional commitment to learning and outstanding academic achievement.',
  },
  {
    id: 'bright-future',
    name: 'Bright Future',
    category: 'Academic',
    layout: 'ribbon',
    palette: 'school',
    font: 'modern',
    award: 'Outstanding Progress',
    citation: 'For perseverance, curiosity and the progress made through dedication to learning.',
  },
  {
    id: 'every-day',
    name: 'Every Day Counts',
    category: 'Attendance',
    layout: 'ledger',
    palette: 'teal',
    font: 'modern',
    award: 'Perfect Attendance',
    citation: 'In recognition of consistent attendance, punctuality and commitment to school life.',
  },
  {
    id: 'lead-the-way',
    name: 'Lead the Way',
    category: 'Leadership',
    layout: 'corners',
    palette: 'burgundy',
    font: 'classic',
    award: 'Leadership & Service',
    citation:
      'For leading with integrity, supporting others and making a positive difference in our school community.',
  },
  {
    id: 'inspired-teaching',
    name: 'Inspired Teaching',
    category: 'Teaching',
    layout: 'heritage',
    palette: 'forest',
    font: 'classic',
    award: 'Excellence in Teaching',
    citation:
      'In appreciation of inspiring teaching, thoughtful guidance and dedication to every learner.',
  },
  {
    id: 'thank-you',
    name: 'With Appreciation',
    category: 'Teaching',
    layout: 'banner',
    palette: 'gold',
    font: 'modern',
    award: 'Certificate of Appreciation',
    citation:
      'With sincere appreciation for your commitment, care and valuable contribution to our school.',
  },
  {
    id: 'team-spirit',
    name: 'Team Spirit',
    category: 'Sports',
    layout: 'ribbon',
    palette: 'forest',
    font: 'modern',
    award: 'Sporting Achievement',
    citation: 'For determination, fair play and outstanding contribution to the team.',
  },
  {
    id: 'creative-voice',
    name: 'Creative Voice',
    category: 'Arts',
    layout: 'corners',
    palette: 'teal',
    font: 'modern',
    award: 'Creative Distinction',
    citation:
      'In celebration of imagination, artistic expression and the courage to share original ideas.',
  },
  {
    id: 'milestone',
    name: 'A New Milestone',
    category: 'Completion',
    layout: 'banner',
    palette: 'school',
    font: 'classic',
    award: 'Certificate of Completion',
    citation:
      'For successfully completing the programme with dedication and a commitment to continued growth.',
  },
  {
    id: 'together',
    name: 'Together We Grow',
    category: 'Participation',
    layout: 'laurel',
    palette: 'forest',
    font: 'classic',
    award: 'Certificate of Participation',
    citation:
      'In recognition of enthusiastic participation and a valued contribution to our shared success.',
  },
  {
    id: 'service',
    name: 'Service & Character',
    category: 'Leadership',
    layout: 'laurel',
    palette: 'burgundy',
    font: 'classic',
    award: 'Outstanding Service',
    citation: 'For kindness, responsibility and generous service to others in our community.',
  },
  {
    id: 'distinction',
    name: 'Quiet Distinction',
    category: 'Academic',
    layout: 'ledger',
    palette: 'slate',
    font: 'modern',
    award: 'Special Recognition',
    citation: 'In recognition of dedication, achievement and the example you set for others.',
  },
];

export const certificateTemplate = (id?: string) =>
  certificateTemplates.find((t) => t.id === id) || certificateTemplates[0];

export function makeCertificateDesign(
  template: CertificateTemplate,
  schoolName: string,
  crest?: string,
  signerName = '',
): CertificateDesign {
  return {
    title: 'Certificate of Achievement',
    subtitle: 'Proudly presented to',
    citation: template.citation,
    signerName,
    signerTitle: 'Authorised signatory',
    secondSignerName: '',
    secondSignerTitle: '',
    palette: template.palette,
    font: template.font,
    schoolName,
    crest,
  };
}

export function resolveCertificateDesign(
  certificate: DigitalCertificate,
  schoolName: string,
  crest?: string,
) {
  return (
    certificate.design ||
    makeCertificateDesign(
      certificateTemplate(certificate.templateId),
      schoolName,
      crest,
      certificate.issuedBy || 'Headteacher',
    )
  );
}
