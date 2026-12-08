const mongoose = require('mongoose');

const rushPisAvailabilitySchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    slotIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    updatedAt: { type: Date, default: Date.now },
  },
  { collection: 'rushpisavailability', versionKey: false }
);

rushPisAvailabilitySchema.index({ seasonId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('RushPisAvailability', rushPisAvailabilitySchema);
