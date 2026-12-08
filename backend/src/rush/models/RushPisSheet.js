const mongoose = require('mongoose');

const rushPisSheetSchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    interviewId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushPisInterview', required: true },
    rev: { type: Number, default: 0 },
    answers: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    leases: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    verdicts: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  },
  { collection: 'rushpissheets', versionKey: false, minimize: false }
);

rushPisSheetSchema.index({ interviewId: 1 }, { unique: true });
rushPisSheetSchema.index({ seasonId: 1 });

module.exports = mongoose.model('RushPisSheet', rushPisSheetSchema);
