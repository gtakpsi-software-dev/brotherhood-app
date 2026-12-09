const mongoose = require('mongoose');

const KINDS = ['bid', 'inCloud', 'midterm', 'custom'];
const STATUSES = ['discussion', 'open', 'closed'];
const SUBJECTS = ['rushee', 'group', 'pledge', 'none'];

const choiceSchema = new mongoose.Schema({ key: { type: String, required: true }, label: { type: String, required: true } }, { _id: false });

const rushBallotSchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    kind: { type: String, enum: KINDS, required: true },
    subject: {
      type: { type: String, enum: SUBJECTS, required: true },
      rusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee' },
      rusheeIds: { type: [mongoose.Schema.Types.ObjectId], default: undefined },
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      column: { type: String, default: undefined },
    },
    motion: { type: String, default: null },
    motionText: { type: String, required: true },
    stipulations: { type: String, default: '' },
    choices: { type: [choiceSchema], required: true },
    threshold: {
      num: { type: Number, required: true },
      den: { type: Number, required: true },
      strict: { type: Boolean, default: false },
      of: { type: String, enum: ['cast'], default: 'cast' },
    },
    parentBallotId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushBallot', default: null },
    allowChange: { type: Boolean, default: true },
    status: { type: String, enum: STATUSES, required: true },
    timer: {
      durationMs: { type: Number, default: 0 },
      remainingMs: { type: Number, default: 0 },
      runningSince: { type: Date, default: null },
      paused: { type: Boolean, default: false },
    },
    openedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    openedAt: { type: Date, default: null },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    closedAt: { type: Date, default: null },
    sealed: { type: Boolean, default: true },
    result: {
      type: new mongoose.Schema({ yes: Number, no: Number, abstain: Number, passed: Boolean }, { _id: false }),
      default: null,
    },
    revealedAt: { type: Date, default: null },
    votes: { type: mongoose.Schema.Types.Mixed, default: undefined },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'rushballots', versionKey: false }
);

rushBallotSchema.index({ seasonId: 1, kind: 1, closedAt: 1 });
rushBallotSchema.index({ seasonId: 1, kind: 1 }, { unique: true, partialFilterExpression: { kind: 'inCloud' } });

module.exports = mongoose.model('RushBallot', rushBallotSchema);
module.exports.KINDS = KINDS;
