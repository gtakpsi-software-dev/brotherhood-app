const mongoose = require('mongoose');

const discussedSchema = new mongoose.Schema(
  {
    date: { type: String, required: true },
    group: { type: Number, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const quickResultSchema = new mongoose.Schema(
  {
    voteId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushQuickVote' },
    date: String,
    stage: String,
    group: Number,
    kind: String,
    question: String,
    counts: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    cast: Number,
    outcome: { type: String, default: null },
    text: String,
    at: Date,
  },
  { _id: false }
);

const rushBidcomReviewSchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    rusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee', required: true },
    anonCode: { type: String, required: true },
    rev: { type: Number, default: 0 },
    sections: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    leases: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    placementVotes: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    placedColumn: { type: String, default: null },
    placedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    placedAt: { type: Date, default: null },
    discussed: { type: [discussedSchema], default: undefined },
    quickResults: { type: [quickResultSchema], default: undefined },
  },
  { collection: 'rushbidcomreviews', versionKey: false, minimize: false }
);

rushBidcomReviewSchema.index({ seasonId: 1, rusheeId: 1 }, { unique: true });
rushBidcomReviewSchema.index({ seasonId: 1, anonCode: 1 }, { unique: true });
rushBidcomReviewSchema.index({ seasonId: 1, 'discussed.date': 1 });

module.exports = mongoose.model('RushBidcomReview', rushBidcomReviewSchema);
