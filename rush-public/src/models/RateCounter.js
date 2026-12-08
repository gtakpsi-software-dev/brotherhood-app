const mongoose = require('mongoose');

const rateCounterSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

rateCounterSchema.index({ key: 1 }, { unique: true });
rateCounterSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('RateCounter', rateCounterSchema, 'ratecounters');
