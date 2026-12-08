const mongoose = require('mongoose');

const REASONS = ['vague', 'inconsistent', 'inappropriate', 'other'];
const FLAG_STATUSES = ['open', 'revised', 'dismissed'];

const rushCommentFlagSchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    commentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushComment', required: true },
    rusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee', required: true },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    flaggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, enum: REASONS, required: true },
    note: { type: String, maxlength: 500, default: '' },
    status: { type: String, enum: FLAG_STATUSES, default: 'open' },
    createdAt: { type: Date, default: Date.now },
    resolvedAt: { type: Date, default: null },
  },
  { collection: 'rushcommentflags', versionKey: false }
);

rushCommentFlagSchema.index({ authorId: 1, status: 1 });
rushCommentFlagSchema.index({ rusheeId: 1 });
rushCommentFlagSchema.index({ commentId: 1 }, { unique: true, partialFilterExpression: { status: 'open' } });

module.exports = mongoose.model('RushCommentFlag', rushCommentFlagSchema);
module.exports.REASONS = REASONS;
module.exports.FLAG_STATUSES = FLAG_STATUSES;
