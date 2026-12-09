const mongoose = require('mongoose');

const inviteMarkSchema = new mongoose.Schema(
  {
    invited: { type: Boolean, default: false },
    reason: { type: String, trim: true, default: '' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: Date,
  },
  { _id: false }
);

const rusheeSchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    intakeId: { type: mongoose.Schema.Types.ObjectId, required: true },
    rushNumber: { type: Number, default: null },
    anonCode: { type: String, default: null },
    sort: {
      column: String,
      rank: String,
      tags: { type: [String], default: undefined },
      notes: String,
      version: Number,
      updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      updatedAt: Date,
      movedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      movedAt: Date,
    },
    invites: {
      pis: { type: inviteMarkSchema, default: undefined },
      closedNight: { type: inviteMarkSchema, default: undefined },
    },
    outcome: { type: String, enum: ['bid', 'none'], default: undefined },
    outcomeAt: { type: Date, default: undefined },
    pledgeUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: undefined },
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'rushees', versionKey: false }
);

rusheeSchema.index({ intakeId: 1 }, { unique: true });
rusheeSchema.index({ seasonId: 1, rushNumber: 1 }, { unique: true, partialFilterExpression: { rushNumber: { $type: 'number' } } });

rusheeSchema.index({ seasonId: 1, anonCode: 1 }, { unique: true, partialFilterExpression: { anonCode: { $type: 'string' } } });
rusheeSchema.index({ seasonId: 1, 'sort.column': 1, 'sort.rank': 1 });

module.exports = mongoose.model('Rushee', rusheeSchema);
