const mongoose = require('mongoose');

const rushBidcomPresenceSchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    date: { type: String, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    seenAt: { type: Date, required: true },
  },
  { collection: 'rushbidcompresence', versionKey: false }
);

rushBidcomPresenceSchema.index({ seasonId: 1, date: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('RushBidcomPresence', rushBidcomPresenceSchema);
