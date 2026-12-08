const mongoose = require('mongoose');
const { STATUSES } = require('../utils/directoryValues');

const { ObjectId } = mongoose.Schema.Types;

const TERMS = ['Spring', 'Fall'];
const SEMESTER_STATUSES = ['active', 'closed'];
const REQUIREMENT_KEYS = [...STATUSES, 'Pledge'];
const CATEGORY_TYPES = ['Attendance', 'Leadership', 'Professional', 'Philanthropy', 'Pledge Interview', 'Other'];
const AUDIENCES = ['brothers', 'pledges', 'everyone'];
const METHODS = ['qr', 'manual'];
const SOURCES = ['manual', 'bulk', 'directorship', 'event', 'rush', 'pis', 'oneOnOne', 'task', 'mockInterview'];

const requirementSchema = new mongoose.Schema(
  {
    status: { type: String, enum: REQUIREMENT_KEYS, required: true },
    pointsNeeded: { type: Number, min: 0, required: true },
  },
  { _id: false }
);

const semesterSchema = new mongoose.Schema(
  {
    term: { type: String, enum: TERMS, required: true },
    year: { type: Number, required: true },
    status: { type: String, enum: SEMESTER_STATUSES, default: 'closed' },
    requirements: { type: [requirementSchema], default: [] },
    finesNote: { type: String, default: '' },
    createdBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

semesterSchema.index({ term: 1, year: 1 }, { unique: true });
semesterSchema.index({ status: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });

const categorySchema = new mongoose.Schema(
  {
    semesterId: { type: ObjectId, ref: 'PointsSemester', required: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: CATEGORY_TYPES, default: 'Other' },
    defaultPoints: { type: Number, default: 0 },
    cap: { type: Number, min: 0, default: null },
    notes: { type: String, default: '' },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

categorySchema.index({ semesterId: 1, name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

const eventSchema = new mongoose.Schema(
  {
    semesterId: { type: ObjectId, ref: 'PointsSemester', required: true },
    name: { type: String, required: true, trim: true },
    categoryId: { type: ObjectId, ref: 'PointsCategory', default: null },
    points: { type: Number, min: 0, default: 0 },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    location: { type: String, default: '' },
    audience: { type: String, enum: AUDIENCES, default: 'everyone' },
    checkInOpensAt: { type: Date, required: true },
    checkInClosesAt: { type: Date, required: true },
    createdBy: { type: ObjectId, ref: 'User' },
    hosts: { type: [{ type: ObjectId, ref: 'User' }], default: [] },
  },
  { timestamps: true }
);

eventSchema.index({ semesterId: 1, startsAt: 1 });

const attendanceSchema = new mongoose.Schema(
  {
    eventId: { type: ObjectId, ref: 'ChapterEvent', required: true },
    userId: { type: ObjectId, ref: 'User', required: true },
    method: { type: String, enum: METHODS, required: true },
    markedBy: { type: ObjectId, ref: 'User', default: null },
    at: { type: Date, default: Date.now },
    late: { type: Boolean, default: false },
  },
  { collection: 'eventattendance', versionKey: false }
);

attendanceSchema.index({ eventId: 1, userId: 1 }, { unique: true });
attendanceSchema.index({ eventId: 1, at: -1 });
attendanceSchema.index({ userId: 1 });

const entrySchema = new mongoose.Schema(
  {
    semesterId: { type: ObjectId, ref: 'PointsSemester', required: true },
    userId: { type: ObjectId, ref: 'User', required: true },
    categoryId: { type: ObjectId, ref: 'PointsCategory', default: null },
    points: { type: Number, required: true },
    reason: { type: String, required: true, trim: true },
    source: { type: String, enum: SOURCES, required: true },
    sourceId: { type: String, default: undefined },
    createdBy: { type: ObjectId, ref: 'User', default: null },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: ObjectId, ref: 'User', default: null },
    voidReason: { type: String, default: '' },
  },
  { timestamps: true }
);

entrySchema.index({ semesterId: 1, userId: 1 });
entrySchema.index({ semesterId: 1, createdAt: -1 });
entrySchema.index({ source: 1, sourceId: 1, userId: 1 }, { unique: true, partialFilterExpression: { sourceId: { $type: 'string' } } });

const PointsSemester = mongoose.model('PointsSemester', semesterSchema);
const PointsCategory = mongoose.model('PointsCategory', categorySchema);
const ChapterEvent = mongoose.model('ChapterEvent', eventSchema);
const EventAttendance = mongoose.model('EventAttendance', attendanceSchema);
const PointsEntry = mongoose.model('PointsEntry', entrySchema);

module.exports = {
  PointsSemester,
  PointsCategory,
  ChapterEvent,
  EventAttendance,
  PointsEntry,
  TERMS,
  SEMESTER_STATUSES,
  REQUIREMENT_KEYS,
  CATEGORY_TYPES,
  AUDIENCES,
  METHODS,
  SOURCES,
};
