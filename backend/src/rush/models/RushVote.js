const mongoose = require('mongoose');

const rushVoteSchema = new mongoose.Schema(
  {
    ballotId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushBallot', required: true },
    voterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    choice: { type: String, required: true },
    at: { type: Date },
  },
  { collection: 'rushvotes', versionKey: false }
);

rushVoteSchema.index({ ballotId: 1, voterId: 1 }, { unique: true, partialFilterExpression: { voterId: { $exists: true } } });

module.exports = mongoose.model('RushVote', rushVoteSchema);
