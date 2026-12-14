const mongoose = require('mongoose');

const ACTIONS = ['invite.mark', 'invite.unmark', 'invite.fill', 'invite.publish', 'invite.vote', 'invite.emails'];

const rushAuditSchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, enum: ACTIONS, required: true },
    stage: { type: String, default: undefined },
    rusheeIds: { type: [mongoose.Schema.Types.ObjectId], default: undefined },
    count: { type: Number, default: undefined },
    at: { type: Date, default: Date.now },
  },
  { collection: 'rushaudit', versionKey: false }
);

rushAuditSchema.index({ seasonId: 1, at: -1 });

module.exports = mongoose.model('RushAudit', rushAuditSchema);
module.exports.ACTIONS = ACTIONS;
