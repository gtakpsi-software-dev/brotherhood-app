const mongoose = require('mongoose');

const { GridFSBucket } = mongoose.mongo;
const PHOTO_BUCKET = 'rushphotos';

const intakeDbName = () => process.env.RUSH_DB_NAME || 'rush_public';

const nightSchema = new mongoose.Schema(
  { id: String, kind: String, name: String, startsAt: Date, endsAt: Date, location: String, details: String },
  { _id: false }
);

const seasonSchema = new mongoose.Schema(
  {
    _id: String,
    seasonId: String,
    name: String,
    status: { type: String, enum: ['open', 'closed'] },
    timezone: String,
    registrationOpensAt: Date,
    registrationClosesAt: Date,
    nights: [nightSchema],
    form: {
      type: new mongoose.Schema(
        { majors: [String], classYears: [String], pronouns: [String], exposure: [String] },
        { _id: false }
      ),
    },
    pis: {
      type: new mongoose.Schema(
        { intro: String, locationText: String, rescheduleCutoffHours: Number, flexWindowMinutes: Number, availabilityClosesAt: Date, schedulePublishedAt: Date },
        { _id: false }
      ),
    },
    contactEmail: String,
    version: Number,
    publishedAt: Date,
  },
  { collection: 'season', versionKey: false }
);

const slotSchema = new mongoose.Schema(
  {
    seasonId: { type: String, required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    capacity: { type: Number, required: true, min: 0 },
    booked: { type: Number, default: 0, min: 0 },
    closed: { type: Boolean, default: false },
    fallback: { type: Boolean, default: false },
  },
  { collection: 'pisslots', versionKey: false }
);

slotSchema.index({ seasonId: 1, startsAt: 1 }, { unique: true });

const registrationSchema = new mongoose.Schema(
  {
    seasonId: String,
    email: String,
    firstName: String,
    lastName: String,
    pronouns: String,
    phone: String,
    housing: String,
    major: String,
    classYear: String,
    exposure: String,
    photo: { fileId: mongoose.Schema.Types.ObjectId, contentType: String, updatedAt: Date },
    pis: {
      availability: [mongoose.Schema.Types.ObjectId],
      flexWindow: Boolean,
      updatedAt: Date,
    },
    pisAssigned: { startsAt: Date, endsAt: Date, locationText: String, publishedAt: Date },
    pisReopenedAt: Date,
    invites: {
      pis: { publishedAt: Date },
      closedNight: { publishedAt: Date, name: String, startsAt: Date, endsAt: Date, location: String, details: String },
    },
    checkinToken: String,
    createdAt: Date,
    updatedAt: Date,
  },
  { collection: 'registrations', versionKey: false, autoIndex: false, autoCreate: false }
);

let bound = null;

const intake = () => {
  const name = intakeDbName();
  if (bound?.name === name) return bound;
  const db = mongoose.connection.useDb(name, { useCache: true });
  bound = {
    name,
    db,
    Season: db.models.IntakeSeason || db.model('IntakeSeason', seasonSchema),
    Slot: db.models.IntakeSlot || db.model('IntakeSlot', slotSchema),
    Registration: db.models.IntakeRegistration || db.model('IntakeRegistration', registrationSchema),
    photos: () => new GridFSBucket(db.db, { bucketName: PHOTO_BUCKET }),
  };
  return bound;
};

module.exports = { intake, PHOTO_BUCKET };
