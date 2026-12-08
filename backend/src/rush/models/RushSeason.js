const mongoose = require('mongoose');
const { BLINDABLE, TAG_COLORS, defaultForm, defaultRubric, defaultBlindFields, defaultBidcomSections, defaultSorting, defaultVoting } = require('../defaults');

const TERMS = ['Spring', 'Fall'];
const STATUSES = ['draft', 'live', 'closed'];
const VISIBILITIES = ['own', 'afterOwn', 'all'];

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
  },
  { _id: false }
);

const voteLogSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['mid', 'skip'], required: true },
    rusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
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
    bidCommittee: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    blindFields: { type: [{ type: String, enum: BLINDABLE }], default: defaultBlindFields },
    bidcomSections: { type: [labelled()], default: defaultBidcomSections },
    sorting: { type: sortingSchema, default: defaultSorting },
    boardVersion: { type: Number, default: 0 },
    voting: { type: votingSchema, default: defaultVoting },
    voteVersion: { type: Number, default: 0 },
    currentBallotId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushBallot', default: null },
    lastBallotId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushBallot', default: null },
    floorRusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee', default: null },
    voteLog: { type: [voteLogSchema], default: undefined },
    revealStartedAt: { type: Date, default: null },
    votingFinalizedAt: { type: Date, default: null },
    rusheeCount: { type: Number, default: 0 },
    publishedVersion: { type: Number, default: 0 },
    publishedAt: { type: Date, default: null },
    editedAt: { type: Date, default: null },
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
