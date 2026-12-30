const mongoose = require('mongoose');
const { NIGHT_KINDS } = require('../nights');
const { BLINDABLE, TAG_COLORS, BIDCOM_STAGES, defaultForm, defaultRubric, defaultBlindFields, defaultBidcomSections, defaultBidcomCriteria, defaultSorting, defaultVoting } = require('../defaults');

const TERMS = ['Spring', 'Fall'];
const STATUSES = ['draft', 'live', 'closed'];
const VISIBILITIES = ['own', 'afterOwn', 'all'];
const RELEASES = ['names', 'comments', 'bidcom'];

const nightSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    location: { type: String, trim: true, default: '' },
    details: { type: String, trim: true, default: '' },
    commentOpensAt: { type: Date, default: null },
    commentClosesAt: { type: Date, default: null },
    releasedToBidcomAt: { type: Date, default: null },
    isOpenNight: { type: Boolean, default: undefined },
    kind: { type: String, enum: NIGHT_KINDS, default: undefined },
  },
  { _id: false }
);

const rubricSchema = new mongoose.Schema(
  {
    min: { type: Number, default: 1 },
    max: { type: Number, default: 5 },
    allowNotSeen: { type: Boolean, default: true },
    categories: [
      new mongoose.Schema(
        { key: { type: String, required: true }, label: { type: String, required: true, trim: true }, help: { type: String, trim: true, default: '' } },
        { _id: false }
      ),
    ],
  },
  { _id: false }
);

const formSchema = new mongoose.Schema(
  {
    majors: [String],
    classYears: [String],
    pronouns: [String],
    exposure: [String],
  },
  { _id: false }
);

const pisSchema = new mongoose.Schema(
  {
    intro: { type: String, default: '' },
    locationText: { type: String, default: '' },
    rescheduleCutoffHours: { type: Number, min: 0, default: 12 },
    flexWindowMinutes: { type: Number, min: 0, default: 30 },
    interviewersPerSlot: { type: Number, min: 1, default: 2 },
    revealLeadMinutes: { type: Number, min: 0, default: 10 },
    availabilityClosesAt: { type: Date, default: null },
    questions: { type: mongoose.Schema.Types.Mixed, default: undefined },
    builtAt: { type: Date, default: null },
    schedulePublishedAt: { type: Date, default: null },
  },
  { _id: false }
);

const labelled = (extra = {}) =>
  new mongoose.Schema({ key: { type: String, required: true }, label: { type: String, required: true, trim: true }, ...extra }, { _id: false });

const STAGE_KEYS = BIDCOM_STAGES.map((s) => s.key);

const sectionSchema = labelled({
  stage: { type: String, enum: STAGE_KEYS, default: undefined },
  invite: { type: String, enum: ['pis', 'closedNight'], default: undefined },
});

const criterionSchema = labelled({ points: { type: [String], default: [] } });

const meetingGroupSchema = new mongoose.Schema(
  {
    n: { type: Number, enum: [1, 2], required: true },
    room: { type: String, trim: true, default: '' },
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    scribeId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    memberIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    standbyIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  },
  { _id: false }
);

const meetingSchema = new mongoose.Schema(
  {
    date: { type: String, required: true },
    stage: { type: String, enum: STAGE_KEYS, required: true },
    groups: { type: [meetingGroupSchema], default: [] },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedAt: { type: Date, default: null },
  },
  { _id: false }
);

const sortingSchema = new mongoose.Schema(
  {
    columns: [labelled()],
    tags: [labelled({ color: { type: String, enum: TAG_COLORS, default: 'gray' } })],
    brothersCanView: { type: Boolean, default: false },
  },
  { _id: false }
);

const thresholdSchema = new mongoose.Schema(
  { num: { type: Number, required: true }, den: { type: Number, required: true }, strict: { type: Boolean, default: false } },
  { _id: false }
);

const votingSchema = new mongoose.Schema(
  {
    discussionMinutes: { type: Number, min: 0, max: 30, default: 7 },
    bidThreshold: { type: thresholdSchema, default: () => defaultVoting().bidThreshold },
    inCloudThreshold: { type: thresholdSchema, default: () => defaultVoting().inCloudThreshold },
    allowChangeWhileOpen: { type: Boolean, default: true },
    sealedResults: { type: Boolean, default: true },
    anonymousMid: { type: Boolean, default: true },
  },
  { _id: false }
);

const conversionSchema = new mongoose.Schema(
  {
    pledgeClass: {
      type: new mongoose.Schema({ term: { type: String, enum: TERMS }, year: Number }, { _id: false }),
      default: undefined,
    },
    created: { type: Number, default: 0 },
    existing: { type: Number, default: 0 },
    existingRusheeIds: { type: [mongoose.Schema.Types.ObjectId], default: undefined },
  },
  { _id: false }
);

const voteLogSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['mid', 'skip'], required: true },
    rusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee' },
    column: { type: String, default: undefined },
    prevRank: { type: String, default: undefined },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
    undoneAt: { type: Date, default: undefined },
  },
  { _id: false }
);

const rushSeasonSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    term: { type: String, enum: TERMS, required: true },
    year: { type: Number, required: true },
    status: { type: String, enum: STATUSES, default: 'draft' },
    timezone: { type: String, default: 'America/New_York' },
    registrationOpensAt: { type: Date, default: null },
    registrationClosesAt: { type: Date, default: null },
    nights: { type: [nightSchema], default: [] },
    form: { type: formSchema, default: defaultForm },
    pis: { type: pisSchema, default: () => ({}) },
    contactEmail: { type: String, trim: true, lowercase: true, default: '' },
    rubric: { type: rubricSchema, default: defaultRubric },
    commentVisibility: { type: String, enum: VISIBILITIES, default: 'afterOwn' },
    releases: {
      type: new mongoose.Schema(Object.fromEntries(RELEASES.map((key) => [key, { type: Date, default: null }])), { _id: false }),
      default: () => ({}),
    },
    bidCommittee: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    blindFields: { type: [{ type: String, enum: BLINDABLE }], default: defaultBlindFields },
    bidcomSections: { type: [sectionSchema], default: defaultBidcomSections },
    bidcomCriteria: { type: [criterionSchema], default: defaultBidcomCriteria },
    bidcomNights: { type: [meetingSchema], default: undefined },
    bidcomVersion: { type: Number, default: 0 },
    sorting: { type: sortingSchema, default: defaultSorting },
    boardVersion: { type: Number, default: 0 },
    voting: { type: votingSchema, default: defaultVoting },
    voteVersion: { type: Number, default: 0 },
    voteHeadcount: { type: Number, min: 0, max: 500, default: null },
    currentBallotId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushBallot', default: null },
    lastBallotId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushBallot', default: null },
    floorRusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee', default: null },
    voteLog: { type: [voteLogSchema], default: undefined },
    midCall: {
      type: new mongoose.Schema({ rusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee' }, keys: { type: [String], default: [] } }, { _id: false }),
      default: null,
    },
    revealStartedAt: { type: Date, default: null },
    reveal: {
      type: new mongoose.Schema({ step: { type: Number, min: 0, default: 0 }, shown: { type: Boolean, default: false } }, { _id: false }),
      default: () => ({}),
    },
    votingFinalizedAt: { type: Date, default: null },
    rusheeCount: { type: Number, default: 0 },
    publishedVersion: { type: Number, default: 0 },
    publishedAt: { type: Date, default: null },
    invitesPublishedAt: {
      type: new mongoose.Schema({ pis: { type: Date, default: null }, closedNight: { type: Date, default: null } }, { _id: false }),
      default: () => ({}),
    },
    editedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    convertedAt: { type: Date, default: null },
    conversion: { type: conversionSchema, default: undefined },
    purgedAt: { type: Date, default: null },
    purged: { type: mongoose.Schema.Types.Mixed, default: undefined },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'rushseasons' }
);

rushSeasonSchema.index({ term: 1, year: 1 }, { unique: true });
rushSeasonSchema.index({ status: 1 }, { unique: true, partialFilterExpression: { status: 'live' } });

module.exports = mongoose.model('RushSeason', rushSeasonSchema);
module.exports.TERMS = TERMS;
module.exports.STATUSES = STATUSES;
module.exports.VISIBILITIES = VISIBILITIES;
module.exports.RELEASES = RELEASES;
