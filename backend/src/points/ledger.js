const mongoose = require('mongoose');
const { User } = require('../models');
const { PointsSemester, PointsCategory, ChapterEvent, EventAttendance, PointsEntry, SOURCES } = require('./models');
const { httpError } = require('./schemas');

const OTHER = 'other';
const DUPLICATE_KEY = 11000;
const AUTOMATIC = ['event', 'rush', 'pis', 'oneOnOne', 'task', 'mockInterview'];
const TERM_RANK = { Spring: 0, Fall: 1 };

const isId = (id) => mongoose.isObjectIdOrHexString(id);
const keyOf = (categoryId) => (categoryId ? String(categoryId) : OTHER);
const nameOf = (user) => (user ? `${user.firstName} ${user.lastName}` : 'Former member');
const semesterLabel = (s) => `${s.term} ${s.year}`;

const newestFirst = (a, b) => b.year - a.year || TERM_RANK[b.term] - TERM_RANK[a.term];

const activeSemester = () => PointsSemester.findOne({ status: 'active' }).lean();

const pickSemester = async (id) => {
  if (id) {
    const semester = isId(id) ? await PointsSemester.findById(id).lean() : null;
    if (!semester) throw httpError(404, 'Semester not found.');
    return semester;
  }
  return activeSemester();
};

const requirementKey = (user) => user.directory?.status || (user.role === 'pledge' ? 'Pledge' : null);

const neededFor = (semester, user) => {
  const key = requirementKey(user);
  const row = key && (semester.requirements || []).find((r) => r.status === key);
  return row ? row.pointsNeeded : null;
};

const categoriesOf = (semesterId) => PointsCategory.find({ semesterId }).sort({ order: 1, createdAt: 1 }).lean();

const tally = () => new Map();

const add = (cells, key, points) => {
  const cell = cells.get(key) || { plus: 0, minus: 0 };
  if (points >= 0) cell.plus += points;
  else cell.minus += points;
  cells.set(key, cell);
};

const capped = (cell, cap) => Math.min(cell.plus, cap ?? Infinity) + cell.minus;

const rawContributions = async (semesterId, userIds) => {
  const userFilter = userIds ? { userId: { $in: userIds } } : {};
  const events = await ChapterEvent.find({ semesterId }).select('categoryId points').lean();
  const eventById = new Map(events.map((e) => [String(e._id), e]));
  const [attendance, entries] = await Promise.all([
    events.length ? EventAttendance.find({ eventId: { $in: events.map((e) => e._id) }, ...userFilter }).select('eventId userId').lean() : [],
    PointsEntry.find({ semesterId, voidedAt: null, ...userFilter }).select('userId categoryId points').lean(),
  ]);
  const byUser = new Map();
  const cellsFor = (userId) => {
    const id = String(userId);
    if (!byUser.has(id)) byUser.set(id, tally());
    return byUser.get(id);
  };
  attendance.forEach((a) => {
    const event = eventById.get(String(a.eventId));
    if (event?.points) add(cellsFor(a.userId), keyOf(event.categoryId), event.points);
  });
  entries.forEach((e) => add(cellsFor(e.userId), keyOf(e.categoryId), e.points));
  return byUser;
};

const ledger = async (semester, categories, userIds) => {
  const caps = new Map(categories.map((c) => [String(c._id), c.cap]));
  const raw = await rawContributions(semester._id, userIds);
  const result = new Map();
  raw.forEach((cells, userId) => {
    const out = {};
    let total = 0;
    cells.forEach((cell, key) => {
      const points = capped(cell, caps.get(key));
      out[key] = points;
      total += points;
    });
    result.set(userId, { cells: out, total });
  });
  return result;
};

const summaryFor = (semester, user, row) => {
  const total = row?.total || 0;
  const needed = neededFor(semester, user);
  return { total, needed, difference: needed === null ? null : total - needed };
};

const presentEntry = (entry, names, categories) => ({
  id: String(entry._id),
  points: entry.points,
  reason: entry.reason,
  source: entry.source,
  categoryId: entry.categoryId ? String(entry.categoryId) : null,
  category: entry.categoryId ? categories.get(String(entry.categoryId))?.name || 'Removed category' : 'Other',
  createdBy: entry.createdBy ? names.get(String(entry.createdBy)) || 'Former member' : null,
  createdAt: entry.createdAt,
  voided: Boolean(entry.voidedAt),
  voidedAt: entry.voidedAt,
  voidedBy: entry.voidedBy ? names.get(String(entry.voidedBy)) || 'Former member' : null,
  voidReason: entry.voidReason || '',
});

const namesFor = async (ids) => {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const users = await User.find({ _id: { $in: unique } }).select('firstName lastName').lean();
  return new Map(users.map((u) => [String(u._id), nameOf(u)]));
};

const memberDetail = async (semester, userId, { categoryKey = null, includeVoided = false } = {}) => {
  const categories = await categoriesOf(semester._id);
  const byId = new Map(categories.map((c) => [String(c._id), c]));
  const keyFilter = (categoryId) => !categoryKey || keyOf(categoryId) === categoryKey;
  const events = (await ChapterEvent.find({ semesterId: semester._id }).select('name categoryId points startsAt').lean()).filter((e) => keyFilter(e.categoryId));
  const eventById = new Map(events.map((e) => [String(e._id), e]));
  const attendance = events.length
    ? await EventAttendance.find({ userId, eventId: { $in: events.map((e) => e._id) } }).sort({ at: 1 }).lean()
    : [];
  const entries = (
    await PointsEntry.find({ semesterId: semester._id, userId, ...(includeVoided ? {} : { voidedAt: null }) }).sort({ createdAt: -1 }).lean()
  ).filter((e) => keyFilter(e.categoryId));
  const names = await namesFor(entries.flatMap((e) => [e.createdBy, e.voidedBy]));
  return {
    attended: attendance.map((a) => {
      const event = eventById.get(String(a.eventId));
      return {
        eventId: String(a.eventId),
        name: event.name,
        startsAt: event.startsAt,
        points: event.points,
        categoryId: event.categoryId ? String(event.categoryId) : null,
        category: event.categoryId ? byId.get(String(event.categoryId))?.name || 'Removed category' : 'Other',
        at: a.at,
        late: a.late,
        method: a.method,
      };
    }),
    entries: entries.map((e) => presentEntry(e, names, byId)),
  };
};

const awardPoints = async ({ userId, semesterId, categoryName, points, source, sourceId, reason }) => {
  if (!SOURCES.includes(source) || !AUTOMATIC.includes(source)) throw new Error(`awardPoints source must be one of ${AUTOMATIC.join(', ')}.`);
  if (!sourceId) throw new Error('awardPoints needs a sourceId.');
  if (!isId(userId)) throw new Error('awardPoints needs a userId.');
  if (!Number.isFinite(points)) throw new Error('awardPoints needs a number of points.');
  const semester = semesterId ? await PointsSemester.findById(semesterId).lean() : await activeSemester();
  if (!semester) return null;
  const category = categoryName
    ? await PointsCategory.findOne({ semesterId: semester._id, name: String(categoryName).trim() }).collation({ locale: 'en', strength: 2 }).lean()
    : null;
  const filter = { source, sourceId: String(sourceId), userId: new mongoose.Types.ObjectId(String(userId)) };
  const doc = {
    ...filter,
    semesterId: semester._id,
    categoryId: category?._id || null,
    points,
    reason: String(reason || categoryName || source).trim().slice(0, 300),
  };
  try {
    return await PointsEntry.findOneAndUpdate(filter, { $setOnInsert: doc }, { upsert: true, new: true }).lean();
  } catch (error) {
    if (error.code !== DUPLICATE_KEY) throw error;
    return PointsEntry.findOne(filter).lean();
  }
};

module.exports = {
  OTHER,
  isId,
  keyOf,
  nameOf,
  namesFor,
  semesterLabel,
  newestFirst,
  activeSemester,
  pickSemester,
  requirementKey,
  neededFor,
  categoriesOf,
  ledger,
  summaryFor,
  memberDetail,
  presentEntry,
  awardPoints,
};
