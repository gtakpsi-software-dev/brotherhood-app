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

const defaultBidcomSections = () => [
  { key: 'strengths', label: 'Strengths' },
  { key: 'concerns', label: 'Concerns' },
  { key: 'pis', label: 'PIS takeaways' },
  { key: 'summary', label: 'Summary' },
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
  defaultBidcomSections,
  defaultSorting,
  defaultVoting,
};
