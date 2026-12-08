const mongoose = require('mongoose');

const STATUSES = ['scheduled', 'completed', 'noShow'];

const drawnSchema = new mongoose.Schema(
  { bucketId: String, bucketName: String, questionId: String, text: String },
  { _id: false }
);

const rushPisInterviewSchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    rusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee', required: true },
    slotId: { type: mongoose.Schema.Types.ObjectId, required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    interviewerIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    manual: { type: Boolean, default: false },
    drawn: { type: [drawnSchema], default: undefined },
    drawnAt: { type: Date, default: undefined },
    status: { type: String, enum: STATUSES, default: 'scheduled' },
    completedAt: { type: Date, default: null },
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
    publishedStartsAt: { type: Date, default: null },
    updatedAt: { type: Date, default: Date.now },
  },
  { collection: 'rushpisinterviews', versionKey: false }
);

rushPisInterviewSchema.index({ seasonId: 1, rusheeId: 1 }, { unique: true });
rushPisInterviewSchema.index({ seasonId: 1, interviewerIds: 1 });
rushPisInterviewSchema.index({ seasonId: 1, slotId: 1 });

module.exports = mongoose.model('RushPisInterview', rushPisInterviewSchema);
module.exports.STATUSES = STATUSES;
