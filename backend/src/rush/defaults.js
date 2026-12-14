const CLASS_YEARS = ['First', 'Second', 'Third', 'Fourth', 'Fifth+'];

const PRONOUNS = ['he/him', 'she/her', 'they/them'];

const EXPOSURE = [
  'Friend or relative in GT AKPsi',
  'Friend or relative NOT in GT AKPsi',
  'Instagram Account',
  'Instagram Ad',
  'GT 1000/2000 Advertisement',
  'Email Newsletter',
  'Canvas Announcement',
  'TikTok',
  'LinkedIn',
  'Reddit',
  'Email',
  'Flyer Found on Campus',
  'Via Another Organization',
  'AKPsi Website/Online Search',
  'Virtual Information Session',
  'Resume Blitz',
  'Fall Org Fair',
  'Interest Night',
  'Scheller Org Fair',
  'Tabling Event',
];

const MAJORS = [
  'Aerospace Engineering',
  'Applied Languages and Intercultural Studies',
  'Architecture',
  'Biochemistry',
  'Biology',
  'Biomedical Engineering',
  'Business Administration',
  'Chemical and Biomolecular Engineering',
  'Chemistry',
  'Civil Engineering',
  'Computational Media',
  'Computer Engineering',
  'Computer Science',
  'Earth and Atmospheric Sciences',
  'Economics',
  'Economics and International Affairs',
  'Electrical Engineering',
  'Environmental Engineering',
  'Global Economics and Modern Languages',
  'History, Technology, and Society',
  'Industrial Design',
  'Industrial Engineering',
  'International Affairs',
  'International Affairs and Modern Languages',
  'Literature, Media, and Communication',
  'Materials Science and Engineering',
  'Mathematics',
  'Mechanical Engineering',
  'Nuclear and Radiological Engineering',
  'Neuroscience',
  'Physics',
  'Psychology',
  'Public Policy',
];

const defaultForm = () => ({
  majors: [...MAJORS],
  classYears: [...CLASS_YEARS],
  pronouns: [...PRONOUNS],
  exposure: [...EXPOSURE],
});

const RUBRIC_CATEGORIES = [
  { key: 'whyAkpsi', label: 'Why AKPsi' },
  { key: 'oneOnOne', label: '1:1 Interactions' },
  { key: 'group', label: 'Group Interactions' },
  { key: 'professionalism', label: 'Professionalism' },
];

const defaultRubric = () => ({
  min: 1,
  max: 5,
  allowNotSeen: true,
  categories: RUBRIC_CATEGORIES.map((c) => ({ ...c, help: '' })),
});

const BLINDABLE = ['name', 'photo', 'pronouns', 'major', 'classYear'];

const defaultBlindFields = () => ['name', 'photo', 'major', 'classYear'];

const BIDCOM_STAGES = [
  { key: 'open', label: 'Open nights' },
  { key: 'pis', label: 'PIS' },
  { key: 'closed', label: 'Closed night' },
];

const BIDCOM_SECTIONS = [
  ['open', 'openWhyAkpsi', 'Why AKPsi'],
  ['open', 'openOneOnOne', '1:1 Interactions'],
  ['open', 'openGroup', 'Group Interactions'],
  ['open', 'openProfessionalism', 'Professionalism'],
  ['open', 'openRespect', 'Respect'],
  ['open', 'openOther', 'Other'],
  ['open', 'openCloud', 'IN / MID / OUT'],
  ['open', 'openNeed', 'What we need to see'],
  ['open', 'openPisInvite', 'PIS invite', 'pis'],
  ['pis', 'pisWhyAkpsi', 'Why AKPsi'],
  ['pis', 'pisDei', 'DEI'],
  ['pis', 'pisService', 'Service'],
  ['pis', 'pisProfessionalism', 'Professionalism'],
  ['pis', 'pisOther', 'Other / fun'],
  ['pis', 'pisCloud', 'IN / MID / OUT'],
  ['pis', 'pisNeed', 'What we need to see'],
  ['pis', 'pisClosedInvite', 'Closed night invite', 'closedNight'],
  ['closed', 'closedWhyAkpsi', 'Why AKPsi'],
  ['closed', 'closedOneOnOne', '1:1 Interactions'],
  ['closed', 'closedGroup', 'Group Interactions'],
  ['closed', 'closedProfessionalism', 'Professionalism'],
  ['closed', 'closedRespect', 'Respect'],
  ['closed', 'closedOther', 'Other'],
  ['closed', 'closedCloud', 'IN / MID / OUT'],
  ['closed', 'closedFinal', 'Why final cloud'],
];

const defaultBidcomSections = () => BIDCOM_SECTIONS.map(([stage, key, label, invite]) => ({ key, label, stage, ...(invite && { invite }) }));

const LEGACY_SECTIONS = [
  { key: 'strengths', label: 'Strengths', stage: 'open' },
  { key: 'concerns', label: 'Concerns', stage: 'open' },
  { key: 'pis', label: 'PIS takeaways', stage: 'pis' },
  { key: 'summary', label: 'Summary', stage: 'open' },
];

const defaultBidcomCriteria = () => [
  {
    key: 'in',
    label: 'In cloud',
    points: ['PIS: 2 yes', 'Scores all above 3.5, with at least one at 4', 'Aligns with the qualities agreed on Night 1', "No red flags or hard no's"],
  },
  {
    key: 'mid',
    label: 'Mid cloud',
    points: ['PIS: 1 yes and 1 no', 'Mixed scores, with at least one category below 3', 'Aligns with some of the qualities', 'No concerns'],
  },
  {
    key: 'out',
    label: 'Out cloud',
    points: ['PIS: 2 no', 'Most categories below 3', "Doesn't align with the qualities", 'Many questionable comments'],
  },
  {
    key: 'discuss',
    label: 'What we discuss',
    points: [
      'PIS decisions, rush scores, number of surveys or comments, fit, personal interactions at rush',
      'Professionalism, extracurriculars and academics are saved for bid vote',
    ],
  },
];

const TAG_COLORS = ['navy', 'gold', 'green', 'red', 'orange', 'blue', 'purple', 'gray'];

const defaultSorting = () => ({
  columns: [
    { key: 'UNSORTED', label: 'Unsorted' },
    { key: 'IN_CLOUD', label: 'In cloud' },
    { key: 'MID_CLOUD', label: 'Mid cloud' },
    { key: 'OUT_CLOUD', label: 'Out cloud' },
    { key: 'VOTED_ON', label: 'Voted on' },
    { key: 'INELIGIBLE', label: 'Ineligible' },
  ],
  tags: [],
  brothersCanView: false,
});

const defaultVoting = () => ({
  discussionMinutes: 7,
  bidThreshold: { num: 2, den: 3, strict: false },
  inCloudThreshold: { num: 1, den: 2, strict: true },
  allowChangeWhileOpen: true,
  sealedResults: true,
  anonymousMid: true,
});

module.exports = {
  CLASS_YEARS,
  PRONOUNS,
  EXPOSURE,
  MAJORS,
  RUBRIC_CATEGORIES,
  BLINDABLE,
  TAG_COLORS,
  defaultForm,
  defaultRubric,
  defaultBlindFields,
  BIDCOM_STAGES,
  LEGACY_SECTIONS,
  defaultBidcomSections,
  defaultBidcomCriteria,
  defaultSorting,
  defaultVoting,
};
