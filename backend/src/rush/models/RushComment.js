const mongoose = require('mongoose');

const rushCommentSchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    rusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee', required: true },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    nightId: { type: String, required: true },
    text: { type: String, required: true, maxlength: 2000 },
    ratings: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    createdAt: { type: Date, default: Date.now },
    editedAt: { type: Date, default: null },
  },
  { collection: 'rushcomments', versionKey: false, minimize: false }
);

rushCommentSchema.index({ rusheeId: 1, authorId: 1, nightId: 1 }, { unique: true });
rushCommentSchema.index({ seasonId: 1, authorId: 1 });

module.exports = mongoose.model('RushComment', rushCommentSchema);
