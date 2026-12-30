const mongoose = require('mongoose');
const { z } = require('zod');
const { isTimezone } = require('../utils/feedbackTime');
const { TERMS, VISIBILITIES, RELEASES } = require('./models/RushSeason');
const { METHODS } = require('./models/RushAttendance');
const { REASONS } = require('./models/RushCommentFlag');
const { BLINDABLE, TAG_COLORS, BIDCOM_STAGES } = require('./defaults');
const { NIGHT_KINDS } = require('./nights');

const LIST_MAX = 100;
const ITEM_MAX = 100;
const NIGHTS_MAX = 12;
const SLOTS_PER_RUN = 96;
const SECTIONS_MAX = 40;
const STAGE_KEYS = BIDCOM_STAGES.map((s) => s.key);

const httpError = (status, message) => Object.assign(new Error(message), { status });

const text = (max, label) => z.string().trim().max(max, `${label} must be ${max} characters or fewer.`);
const required = (max, label) => text(max, label).min(1, `${label} is required.`);
const instant = (label) => z.iso.datetime({ offset: true, error: `${label} must be a date and time.` }).nullable();
const objectId = z.string().refine((v) => mongoose.isObjectIdOrHexString(v), 'Not a valid id.');
const nightKey = z.string().regex(/^[A-Za-z0-9_-]{1,24}$/, 'Bad night id.');
const ratingKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/, 'Category keys are letters, numbers and underscores.');
const columnKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/, 'Keys are letters, numbers and underscores.');
const anonCode = z.string().regex(/^R-\d{2,4}$/, 'Not a rushee code.');

const unique = (items) => new Set(items.map((i) => i.key)).size === items.length;

const list = (label) =>
  z
    .array(required(ITEM_MAX, `Each ${label} option`), { error: `${label} must be a list.` })
    .min(1, `${label} needs at least one option.`)
    .max(LIST_MAX, `${label} can have at most ${LIST_MAX} options.`)
    .transform((items) => [...new Set(items)]);

const night = z.strictObject({
  id: nightKey.optional(),
  name: required(60, 'Night name'),
  startsAt: instant('Night start'),
  endsAt: instant('Night end'),
  location: text(200, 'Location').default(''),
  details: text(1000, 'Details').default(''),
  commentOpensAt: instant('Comments open').optional(),
  commentClosesAt: instant('Comments close').optional(),
  releasedToBidcomAt: instant('Released').optional(),
  isOpenNight: z.boolean().optional(),
  kind: z.enum(NIGHT_KINDS, { error: 'Pick open night, closed night or event.' }).optional(),
});

const rubric = z
  .strictObject({
    min: z.number().int().min(0, 'The lowest score must be 0 to 5.').max(5, 'The lowest score must be 0 to 5.'),
    max: z.number().int().min(2, 'The top score must be 2 to 10.').max(10, 'The top score must be 2 to 10.'),
    allowNotSeen: z.boolean(),
    categories: z
      .array(z.strictObject({ key: ratingKey, label: required(60, 'Category name'), help: text(300, 'Category help').default('') }))
      .min(1, 'Add at least one rating category.')
      .max(8, 'At most 8 rating categories.'),
  })
  .refine((r) => r.min < r.max, 'The top score has to be above the lowest score.')
  .refine((r) => new Set(r.categories.map((c) => c.key)).size === r.categories.length, 'Two categories have the same key.');

const threshold = z
  .strictObject({
    num: z.number().int().min(1, 'Thresholds need a top number of at least 1.').max(99),
    den: z.number().int().min(1).max(100, 'Thresholds go up to 100.'),
    strict: z.boolean().default(false),
  })
  .refine((t) => t.num <= t.den, 'A threshold can be at most all of the votes.');

const seasonFields = {
  name: required(60, 'Name'),
  term: z.enum(TERMS, { error: 'Choose Fall or Spring.' }),
  year: z.number({ error: 'Enter the year.' }).int('Enter the year.').min(2000, 'Enter the year.').max(2100, 'Enter the year.'),
  timezone: z.string().refine(isTimezone, 'Unknown time zone.'),
  registrationOpensAt: instant('Registration opens'),
  registrationClosesAt: instant('Registration closes'),
  nights: z.array(night).max(NIGHTS_MAX, `At most ${NIGHTS_MAX} nights.`),
  form: z.strictObject({
    majors: list('Majors'),
    classYears: list('Class years'),
    pronouns: list('Pronouns'),
    exposure: list('How they heard'),
  }),
  pis: z.strictObject({
    intro: text(2000, 'PIS intro'),
    locationText: text(300, 'PIS location'),
    rescheduleCutoffHours: z.number().int().min(0, 'Cutoff must be 0 to 168 hours.').max(168, 'Cutoff must be 0 to 168 hours.'),
    flexWindowMinutes: z.number().int().min(0, 'Flex window must be 0 to 120 minutes.').max(120, 'Flex window must be 0 to 120 minutes.'),
  }),
  contactEmail: z.union([z.literal(''), z.email('Contact email is not a valid email.')]),
  rubric,
  commentVisibility: z.enum(VISIBILITIES, { error: 'Choose who sees comments.' }),
  blindFields: z.array(z.enum(BLINDABLE, { error: 'Unknown blind field.' })).max(BLINDABLE.length).transform((items) => [...new Set(items)]),
  bidcomSections: z
    .array(
      z.strictObject({
        key: columnKey,
        label: required(60, 'Section name'),
        stage: z.enum(STAGE_KEYS, { error: 'Pick open nights, PIS or closed night.' }).default('open'),
        invite: z.enum(['pis', 'closedNight'], { error: 'Unknown invite.' }).optional(),
      })
    )
    .min(1, 'Add at least one summary section.')
    .max(SECTIONS_MAX, `At most ${SECTIONS_MAX} summary sections.`)
    .refine(unique, 'Two summary sections have the same key.')
    .refine((items) => {
      const invites = items.filter((i) => i.invite).map((i) => i.invite);
      return new Set(invites).size === invites.length;
    }, 'Each invite can only appear in one section.'),
  sorting: z.strictObject({
    columns: z
      .array(z.strictObject({ key: columnKey, label: required(40, 'Column name') }))
      .min(2, 'The board needs at least two columns.')
      .max(12, 'At most 12 columns.')
      .refine(unique, 'Two columns have the same key.'),
    tags: z
      .array(z.strictObject({ key: columnKey, label: required(30, 'Tag name'), color: z.enum(TAG_COLORS, { error: 'Pick a tag color.' }) }))
      .max(20, 'At most 20 tags.')
      .refine(unique, 'Two tags have the same key.'),
    brothersCanView: z.boolean(),
  }),
  voting: z.strictObject({
    discussionMinutes: z.number().int().min(0, 'Discussion must be 0 to 30 minutes.').max(30, 'Discussion must be 0 to 30 minutes.'),
    bidThreshold: threshold,
    inCloudThreshold: threshold,
    allowChangeWhileOpen: z.boolean(),
    sealedResults: z.boolean(),
    anonymousMid: z.boolean(),
  }),
};

const createSeason = z.strictObject({
  name: seasonFields.name.optional(),
  term: seasonFields.term,
  year: seasonFields.year,
  timezone: seasonFields.timezone.optional(),
  copyFrom: objectId.optional(),
});

const updateSeason = z.strictObject({
  ...seasonFields,
  pis: seasonFields.pis.partial(),
  form: seasonFields.form.partial(),
  sorting: seasonFields.sorting.partial(),
  voting: seasonFields.voting.partial(),
}).partial();

const releases = z
  .strictObject(Object.fromEntries(RELEASES.map((key) => [key, z.boolean().optional()])))
  .refine((body) => Object.keys(body).length > 0, 'Nothing to change.');

const bidCommittee = z.strictObject({ members: z.array(objectId).max(60, 'At most 60 bid committee members.') });

const bidcomCriteria = z.strictObject({
  criteria: z
    .array(
      z.strictObject({
        key: columnKey,
        label: required(40, 'Criteria name'),
        points: z.array(required(300, 'Each point')).max(12, 'At most 12 points per card.'),
      })
    )
    .min(1, 'Add at least one set of criteria.')
    .max(8, 'At most 8 sets of criteria.')
    .refine(unique, 'Two criteria have the same key.'),
});

const meetingDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Dates look like 2027-02-03.');

const meetingGroup = z.strictObject({
  room: text(40, 'Room').default(''),
  leadId: objectId.nullable().default(null),
  scribeId: objectId.nullable().default(null),
  memberIds: z.array(objectId).max(40, 'At most 40 people in a group.').default([]),
  standbyIds: z.array(objectId).max(20, 'At most 20 standby members in a group.').default([]),
});

const meeting = z.strictObject({
  stage: z.enum(STAGE_KEYS, { error: 'Pick open nights, PIS or closed night.' }),
  groups: z.array(meetingGroup).min(1, 'Set up Bid Comm 1.').max(2, 'There are two groups.'),
});

const groupNumber = z.union([z.literal(1), z.literal(2)], { error: 'Pick group 1 or 2.' });

const discussed = z.strictObject({ group: groupNumber.optional() });

const QUICK_KINDS = ['move', 'pisInvite', 'closedInvite'];

const quickVote = z.strictObject({
  code: anonCode,
  kind: z.enum(QUICK_KINDS, { error: 'Pick a kind of vote.' }),
  group: groupNumber.optional(),
});

const quickCast = z.strictObject({ choice: z.string().regex(/^[A-Za-z_]{1,20}$/, 'Pick one of the choices.') });

const flag = z.strictObject({
  reason: z.enum(REASONS, { error: 'Pick a reason.' }),
  note: text(500, 'Note').default(''),
});

const updateFlag = z.strictObject({ status: z.literal('dismissed', { error: 'Flags can only be dismissed.' }) });

const sectionSave = z.strictObject({
  value: z.string().max(5000, 'Sections must be 5000 characters or fewer.'),
  rev: z.number().int().min(0),
});



const INVITE_STAGES = ['pis', 'closedNight'];

const inviteStage = z.enum(INVITE_STAGES, { error: 'Unknown invite.' });

const inviteMark = z.strictObject({
  invited: z.boolean({ error: 'invited must be true or false.' }),
  reason: text(1000, 'Reason').optional(),
});

const sortingMove = z
  .strictObject({
    column: columnKey,
    beforeId: anonCode.nullable(),
    tags: z.array(columnKey).max(20).transform((items) => [...new Set(items)]),
    notes: text(2000, 'Notes'),
    version: z.number().int().min(0),
  })
  .partial()
  .refine((body) => body.version !== undefined, 'version is required.')
  .refine((body) => Object.keys(body).length > 1, 'Nothing to change.');

const sinceQuery = z.strictObject({
  since: z.coerce.number().int().min(0).optional(),
  names: z.enum(['0', '1']).optional(),
});

const namesQuery = z.strictObject({ names: z.enum(['0', '1']).optional() });

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const generateSlots = z.strictObject({
  date: z.string().regex(DATE, 'Date must look like 2027-02-05.'),
  startTime: z.string().regex(TIME, 'Start time must look like 12:00.'),
  endTime: z.string().regex(TIME, 'End time must look like 18:00.'),
  lengthMinutes: z.number().int().min(5, 'Slots must be 5 to 240 minutes long.').max(240, 'Slots must be 5 to 240 minutes long.'),
  capacity: z.number().int().min(1, 'Capacity must be 1 to 500.').max(500, 'Capacity must be 1 to 500.'),
  fallback: z.boolean().default(false),
});

const updateSlot = z
  .strictObject({
    capacity: z.number().int().min(0, 'Capacity must be 0 to 500.').max(500, 'Capacity must be 0 to 500.'),
    closed: z.boolean(),
    fallback: z.boolean(),
  })
  .partial();

const commentText = z.string().trim().min(1, 'Write a comment.').max(2000, 'Comments must be 2000 characters or fewer.');
const ratings = z.record(ratingKey, z.number({ error: 'Ratings must be whole numbers or not seen.' }).int().nullable());

const createComment = z.strictObject({ text: commentText, ratings: ratings.default({}) });

const updateComment = z
  .strictObject({ text: commentText, ratings })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to change.');

const checkin = z.strictObject({
  rusheeId: objectId,
  nightId: nightKey.optional(),
  method: z.enum(METHODS, { error: 'Method must be qr or search.' }).default('search'),
});

const SEARCH_MIN = 2;

const searchQuery = z.strictObject({
  q: z.string().trim().max(60, 'Search is too long.').default(''),
});

const closeConvert = z.strictObject({
  pledgeClass: required(20, 'Pledge class'),
  emails: z
    .record(objectId, z.string({ error: 'Each personal email must be text.' }).max(254, 'Emails must be 254 characters or fewer.'), { error: 'Emails must map rushee ids to personal emails.' })
    .refine((emails) => Object.keys(emails).length <= 500, 'At most 500 emails at a time.'),
});

const closeMatch = z.strictObject({
  text: z.string({ error: 'Paste the list as text.' }).max(50000, 'The list is too long. Paste at most 50,000 characters.'),
});

const closePurge = z.strictObject({
  confirm: z.string({ error: 'Type the season name to confirm.' }).max(200),
  skipConvert: z.boolean().optional(),
});

const readable = (issue) => {
  if (issue.code === 'unrecognized_keys') return `Unknown field: ${issue.keys.join(', ')}.`;
  if (issue.code === 'invalid_type' && issue.input === undefined) return `${issue.path.join('.') || 'A field'} is required.`;
  return issue.message;
};

const parse = (schema, body) => {
  const result = schema.safeParse(body ?? {});
  if (!result.success) throw httpError(400, readable(result.error.issues[0]));
  return result.data;
};

module.exports = {
  httpError,
  parse,
  createSeason,
  updateSeason,
  generateSlots,
  updateSlot,
  createComment,
  updateComment,
  checkin,
  searchQuery,
  bidCommittee,
  releases,
  bidcomCriteria,
  closeConvert,
  closeMatch,
  closePurge,
  meetingDate,
  meeting,
  discussed,
  quickVote,
  quickCast,
  QUICK_KINDS,
  flag,
  updateFlag,
  sectionSave,
  sortingMove,
  inviteStage,
  inviteMark,
  INVITE_STAGES,
  sinceQuery,
  namesQuery,
  anonCode,
  columnKey,
  objectId,
  threshold,
  text,
  SLOTS_PER_RUN,
  SEARCH_MIN,
};
