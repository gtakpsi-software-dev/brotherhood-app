const { commentWindow, rubricOf, visibilityOf, brotherVisibility } = require('./windows');
const { blindOf, hiddenOf } = require('./blind');
const { sectionsOf, criteriaOf } = require('./sections');
const { sortingOf } = require('./board');
const { votingOf } = require('./voting');
const { pisSettingsOf } = require('./pisQuestions');
const { nightKind, rushNights, publicNights } = require('./nights');

const presentNight = (night) => ({
  id: night.id,
  name: night.name,
  startsAt: night.startsAt || null,
  endsAt: night.endsAt || null,
  location: night.location || '',
  details: night.details || '',
});

const presentForm = (form = {}) => ({
  majors: form.majors || [],
  classYears: form.classYears || [],
  pronouns: form.pronouns || [],
  exposure: form.exposure || [],
});

const presentPis = (pis = {}) => ({
  intro: pis.intro || '',
  locationText: pis.locationText || '',
  rescheduleCutoffHours: pis.rescheduleCutoffHours ?? 12,
  flexWindowMinutes: pis.flexWindowMinutes ?? 30,
  availabilityClosesAt: pis.availabilityClosesAt || null,
});

const presentRubric = (rubric) => ({
  min: rubric.min,
  max: rubric.max,
  allowNotSeen: Boolean(rubric.allowNotSeen),
  categories: rubric.categories.map((c) => ({ key: c.key, label: c.label, help: c.help || '' })),
});

const presentSorting = (season) => {
  const sorting = sortingOf(season);
  return {
    columns: sorting.columns.map((c) => ({ key: c.key, label: c.label })),
    tags: (sorting.tags || []).map((t) => ({ key: t.key, label: t.label, color: t.color || 'gray' })),
    brothersCanView: Boolean(sorting.brothersCanView),
  };
};

const presentReleases = (season) => ({
  names: season.releases?.names || null,
  comments: season.releases?.comments || null,
  bidcom: season.releases?.bidcom || null,
});

const presentSeason = (season) => ({
  id: season._id,
  name: season.name,
  term: season.term,
  year: season.year,
  status: season.status,
  timezone: season.timezone,
  registrationOpensAt: season.registrationOpensAt || null,
  registrationClosesAt: season.registrationClosesAt || null,
  nights: (season.nights || []).map((n) => ({
    ...presentNight(n),
    commentOpensAt: n.commentOpensAt || null,
    commentClosesAt: n.commentClosesAt || null,
    releasedToBidcomAt: n.releasedToBidcomAt || null,
    kind: nightKind(n),
    isOpenNight: nightKind(n) === 'open',
  })),
  form: presentForm(season.form),
  pis: { ...presentPis(season.pis), ...pisSettingsOf(season) },
  contactEmail: season.contactEmail || '',
  rubric: presentRubric(rubricOf(season)),
  commentVisibility: visibilityOf(season),
  releases: presentReleases(season),
  bidCommittee: (season.bidCommittee || []).map(String),
  blindFields: blindOf(season),
  bidcomSections: sectionsOf(season).map((s) => ({ key: s.key, label: s.label, stage: s.stage, ...(s.invite && { invite: s.invite }) })),
  bidcomCriteria: criteriaOf(season),
  sorting: presentSorting(season),
  voting: votingOf(season),
  publishedVersion: season.publishedVersion || 0,
  publishedAt: season.publishedAt || null,
  invitesPublishedAt: { pis: season.invitesPublishedAt?.pis || null, closedNight: season.invitesPublishedAt?.closedNight || null },
  hasUnpublishedChanges:
    season.status === 'live' && Boolean(season.editedAt && season.publishedAt && season.editedAt > season.publishedAt),
  closedAt: season.closedAt || null,
  convertedAt: season.convertedAt || null,
  purgedAt: null,
  createdAt: season.createdAt,
  updatedAt: season.updatedAt,
});

const presentPurgedSeason = (season) => ({
  id: season._id,
  name: season.name,
  term: season.term,
  year: season.year,
  status: season.status,
  closedAt: season.closedAt || null,
  convertedAt: season.convertedAt || null,
  purgedAt: season.purgedAt,
  createdAt: season.createdAt,
  updatedAt: season.updatedAt,
});

const presentSeasonSummary = (season) => ({
  id: season._id,
  name: season.name,
  term: season.term,
  year: season.year,
  status: season.status,
  publishedAt: season.publishedAt || null,
  purgedAt: season.purgedAt || null,
  updatedAt: season.updatedAt,
});

const publicSeason = (season, publishedAt) => ({
  seasonId: String(season._id),
  name: season.name,
  status: 'open',
  timezone: season.timezone,
  registrationOpensAt: season.registrationOpensAt,
  registrationClosesAt: season.registrationClosesAt,
  nights: publicNights(season).map((n) => ({ ...presentNight(n), kind: nightKind(n) })),
  form: presentForm(season.form),
  pis: { ...presentPis(season.pis), schedulePublishedAt: season.pis?.schedulePublishedAt || null },
  contactEmail: season.contactEmail || '',
  publishedAt,
});

const presentSlot = (slot) => ({
  id: slot._id,
  startsAt: slot.startsAt,
  endsAt: slot.endsAt,
  capacity: slot.capacity,
  booked: slot.booked || 0,
  closed: Boolean(slot.closed),
  fallback: Boolean(slot.fallback),
});

const presentRegistration = (reg) => ({
  id: reg._id,
  firstName: reg.firstName || '',
  lastName: reg.lastName || '',
  email: reg.email || '',
  pronouns: reg.pronouns || '',
  phone: reg.phone || '',
  housing: reg.housing || '',
  major: reg.major || '',
  classYear: reg.classYear || '',
  exposure: reg.exposure || '',
  pisStartsAt: reg.pisAssigned?.startsAt || null,
  pisAvailability: (reg.pis?.availability || []).length,
  flexWindow: Boolean(reg.pis?.flexWindow),
  hasPhoto: Boolean(reg.photo?.fileId),
  createdAt: reg.createdAt || null,
});

const presentLiveNight = (night) => {
  const window = commentWindow(night);
  return { ...presentNight(night), commentOpensAt: window.opensAt, commentClosesAt: window.closesAt };
};

const presentLiveSeason = (season) => ({
  id: season._id,
  name: season.name,
  timezone: season.timezone,
  nights: rushNights(season).map((n) => ({ ...presentLiveNight(n), kind: nightKind(n) })),
  rubric: presentRubric(rubricOf(season)),
  commentVisibility: brotherVisibility(season),
  releases: presentReleases(season),
  swapped: ['name', 'pronouns'].filter((key) => hiddenOf(season).includes(key)),
});

const BROTHER_FIELDS = 'firstName lastName pronouns major classYear photo.fileId';
const DETAIL_FIELDS = `${BROTHER_FIELDS} pisAssigned.startsAt`;
const PII_FIELDS = 'email phone housing';

const presentRushee = (reg, rushee, { pii = false } = {}) => ({
  id: rushee._id,
  rushNumber: rushee.rushNumber ?? null,
  firstName: reg.firstName || '',
  lastName: reg.lastName || '',
  pronouns: reg.pronouns || '',
  major: reg.major || '',
  classYear: reg.classYear || '',
  hasPhoto: Boolean(reg.photo?.fileId),
  ...(pii && { email: reg.email || '', phone: reg.phone || '', housing: reg.housing || '' }),
});

const presentAttendance = (row, names) => ({
  nightId: row.nightId,
  at: row.at,
  method: row.method,
  checkedInBy: { id: row.checkedInBy, name: names.get(String(row.checkedInBy)) || 'A brother' },
});

module.exports = {
  presentSeason,
  presentSorting,
  presentSeasonSummary,
  presentPurgedSeason,
  publicSeason,
  presentSlot,
  presentRegistration,
  presentLiveSeason,
  presentRushee,
  presentAttendance,
  BROTHER_FIELDS,
  DETAIL_FIELDS,
  PII_FIELDS,
};
