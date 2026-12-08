const mongoose = require('mongoose');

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
  },
  { collection: 'rushbidcomreviews', versionKey: false, minimize: false }
);

rushBidcomReviewSchema.index({ seasonId: 1, rusheeId: 1 }, { unique: true });
rushBidcomReviewSchema.index({ seasonId: 1, anonCode: 1 }, { unique: true });

module.exports = mongoose.model('RushBidcomReview', rushBidcomReviewSchema);
