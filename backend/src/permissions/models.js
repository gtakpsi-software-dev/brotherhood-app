const mongoose = require('mongoose');

const { ObjectId, Mixed } = mongoose.Schema.Types;

const ACTIONS = ['group.create', 'group.update', 'group.delete', 'role.set'];

const groupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    permissions: { type: [String], default: [] },
    members: { type: [{ type: ObjectId, ref: 'User' }], default: [] },
    directorships: { type: [String], default: [] },
    createdBy: { type: ObjectId, ref: 'User' },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

groupSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

const auditSchema = new mongoose.Schema(
  {
    actor: { type: ObjectId, ref: 'User', required: true },
    action: { type: String, enum: ACTIONS, required: true },
    targetType: { type: String, enum: ['group', 'user'], required: true },
    targetId: { type: ObjectId, required: true },
    targetName: { type: String, default: '' },
    before: { type: Mixed, default: null },
    after: { type: Mixed, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

const PermissionGroup = mongoose.model('PermissionGroup', groupSchema);
const PermissionAudit = mongoose.model('PermissionAudit', auditSchema);

module.exports = { PermissionGroup, PermissionAudit, ACTIONS };
