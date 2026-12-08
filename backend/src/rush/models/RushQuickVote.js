const mongoose = require('mongoose');

const KINDS = ['move', 'pisInvite', 'closedInvite', 'custom'];

const choiceSchema = new mongoose.Schema({ key: { type: String, required: true }, label: { type: String, required: true } }, { _id: false });

const ballotSchema = new mongoose.Schema(
  { voterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, choice: { type: String, required: true } },
  { _id: false }
);

const rushQuickVoteSchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    rusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee', required: true },
    anonCode: { type: String, required: true },
    date: { type: String, required: true },
    stage: { type: String, required: true },
    group: { type: Number, enum: [1, 2], required: true },
    kind: { type: String, enum: KINDS, required: true },
    question: { type: String, required: true },
    choices: { type: [choiceSchema], required: true },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    eligibleIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    eligibleCount: { type: Number, default: null },
    ballots: { type: [ballotSchema], default: [] },
    startedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    startedAt: { type: Date, default: Date.now },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    closedAt: { type: Date, default: null },
    closedReason: { type: String, enum: ['allVoted', 'ended'], default: undefined },
    result: {
      type: new mongoose.Schema(
        {
          counts: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
          cast: Number,
          outcome: { type: String, default: null },
          passed: { type: Boolean, default: undefined },
          text: String,
          prefilled: { type: new mongoose.Schema({ stage: String, invited: Boolean }, { _id: false }), default: undefined },
        },
        { _id: false, minimize: false }
      ),
      default: null,
    },
  },
  { collection: 'rushquickvotes', versionKey: false }
);

rushQuickVoteSchema.index({ seasonId: 1, date: 1, group: 1 }, { unique: true, partialFilterExpression: { status: 'open' } });
rushQuickVoteSchema.index({ seasonId: 1, date: 1, closedAt: -1 });

module.exports = mongoose.model('RushQuickVote', rushQuickVoteSchema);
module.exports.KINDS = KINDS;
