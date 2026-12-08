const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const photoSchema = new mongoose.Schema(
  { fileId: { type: ObjectId, required: true }, contentType: String, updatedAt: Date },
  { _id: false }
);

const pisSchema = new mongoose.Schema(
  { availability: { type: [ObjectId], default: [] }, flexWindow: Boolean, updatedAt: Date },
  { _id: false }
);

const assignedSchema = new mongoose.Schema(
  { startsAt: Date, endsAt: Date, locationText: String, publishedAt: Date },
  { _id: false }
);

const registrationSchema = new mongoose.Schema(
  {
    seasonId: { type: String, required: true },
    email: { type: String, required: true },
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    pronouns: { type: String, default: '' },
    phone: { type: String, required: true },
    housing: { type: String, required: true },
    major: { type: String, required: true },
    classYear: { type: String, required: true },
    exposure: { type: String, required: true },
    photo: { type: photoSchema, default: null },
    pis: { type: pisSchema, default: null },
    pisAssigned: { type: assignedSchema, default: null },
    pisReopenedAt: { type: Date, default: null },
    checkinToken: { type: String, required: true },
  },
  { timestamps: true, versionKey: false }
);

registrationSchema.index({ seasonId: 1, email: 1 }, { unique: true });
registrationSchema.index({ checkinToken: 1 }, { unique: true });
registrationSchema.index({ updatedAt: 1 });

module.exports = mongoose.model('Registration', registrationSchema, 'registrations');
