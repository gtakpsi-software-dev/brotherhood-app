const mongoose = require('mongoose');
const { User } = require('../models');
const RushSeason = require('./models/RushSeason');
const Rushee = require('./models/Rushee');
const { intake } = require('./intake');
const { BROTHER_FIELDS, PII_FIELDS } = require('./present');
const { ensureBoard, bumpBoard, byCode } = require('./board');

const DUPLICATE_KEY = 11000;
const ROSTER_MAX = 2000;
const STALE_MS = 30 * 1000;
const SETTLE_TRIES = 40;
const SETTLE_WAIT_MS = 50;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const byRegistration = (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0) || String(a._id).localeCompare(String(b._id));

const claim = async (season, registrations) => {
  if (!registrations.length) return [];
  const docs = [...registrations].sort(byRegistration).map((reg) => ({
    _id: new mongoose.Types.ObjectId(),
    seasonId: season._id,
    intakeId: reg._id,
    rushNumber: null,
    createdAt: new Date(),
  }));
  try {
    await Rushee.collection.insertMany(docs, { ordered: false });
    return docs;
  } catch (error) {
    const failures = error.writeErrors ? [].concat(error.writeErrors) : null;
    if (!failures || failures.some((e) => e.code !== DUPLICATE_KEY)) throw error;
    const lost = new Set(failures.map((e) => e.index));
    return docs.filter((_, index) => !lost.has(index));
  }
};

const number = async (season, rows) => {
  if (!rows.length) return;
  const { rusheeCount } = await RushSeason.findOneAndUpdate(
    { _id: season._id },
    { $inc: { rusheeCount: rows.length } },
    { new: true, projection: { rusheeCount: 1 } }
  ).lean();
  const first = rusheeCount - rows.length + 1;
  await Rushee.bulkWrite(
    rows.map((row, index) => ({
      updateOne: { filter: { _id: row._id, rushNumber: null }, update: { $set: { rushNumber: first + index } } },
    })),
    { ordered: false }
  );
};

const numbered = (rows) => rows.every((row) => row.rushNumber !== null);

const settled = async (intakeIds) => {
  for (let attempt = 0; ; attempt += 1) {
    const rows = await Rushee.find({ intakeId: { $in: intakeIds } }).lean();
    if (numbered(rows) || attempt >= SETTLE_TRIES) return rows;
    await sleep(SETTLE_WAIT_MS);
  }
};

const syncRoster = async (season, registrations) => {
  const intakeIds = registrations.map((reg) => reg._id);
  const rows = await Rushee.find({ intakeId: { $in: intakeIds } }).lean();
  const known = new Set(rows.map((row) => String(row.intakeId)));
  const missing = registrations.filter((reg) => !known.has(String(reg._id)));
  const stale = rows.filter((row) => row.rushNumber === null && Date.now() - new Date(row.createdAt) > STALE_MS);
  let current = rows;
  if (missing.length || !numbered(rows)) {
    const mine = await claim(season, missing);
    await number(season, [...stale, ...mine]);
    if (mine.length) await bumpBoard(season._id);
    current = await settled(intakeIds);
  }
  return new Map(current.filter((row) => String(row.seasonId) === String(season._id)).map((row) => [String(row.intakeId), row]));
};

const fieldsFor = (permissions, extra = '') => [BROTHER_FIELDS, extra, permissions.has('rush.pii') ? PII_FIELDS : ''].join(' ').trim();

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const nameFilter = (q) => {
  const words = (q || '').split(/\s+/).filter(Boolean).slice(0, 4);
  if (!words.length) return {};
  return {
    $and: words.map((word) => {
      const start = new RegExp(`^${escape(word)}`, 'i');
      return { $or: [{ firstName: start }, { lastName: start }] };
    }),
  };
};

const registrationsFor = (season, { filter = {}, select, limit = ROSTER_MAX, sort = { createdAt: 1 } }) =>
  intake()
    .Registration.find({ seasonId: String(season._id), ...filter })
    .select(`${select} createdAt`)
    .sort(sort)
    .limit(limit)
    .lean();

const findRushee = async (season, rusheeId, select) => {
  if (!mongoose.isObjectIdOrHexString(rusheeId)) return null;
  const rushee = await Rushee.findOne({ _id: rusheeId, seasonId: season._id }).lean();
  if (!rushee) return null;
  const registration = await intake()
    .Registration.findOne({ _id: rushee.intakeId, seasonId: String(season._id) })
    .select(select)
    .lean();
  return registration ? { rushee, registration } : null;
};

const withRegistrations = async (season, rusheeIds, select) => {
  const rushees = await Rushee.find({ _id: { $in: rusheeIds }, seasonId: season._id }).lean();
  const registrations = await intake()
    .Registration.find({ _id: { $in: rushees.map((r) => r.intakeId) }, seasonId: String(season._id) })
    .select(select)
    .lean();
  const byIntake = new Map(registrations.map((reg) => [String(reg._id), reg]));
  return new Map(
    rushees
      .filter((rushee) => byIntake.has(String(rushee.intakeId)))
      .map((rushee) => [String(rushee._id), { rushee, registration: byIntake.get(String(rushee.intakeId)) }])
  );
};

const namesFor = async (ids) => {
  const unique = [...new Set(ids.map(String))];
  if (!unique.length) return new Map();
  const users = await User.find({ _id: { $in: unique } }).select('firstName lastName').lean();
  return new Map(users.map((u) => [String(u._id), `${u.firstName} ${u.lastName}`]));
};

const loadBoard = async (season) => {
  const registrations = await registrationsFor(season, { select: BROTHER_FIELDS });
  const synced = await syncRoster(season, registrations);
  const rows = await ensureBoard(season, [...synced.values()]);
  const byIntake = new Map(registrations.map((reg) => [String(reg._id), reg]));
  return rows
    .filter((row) => byIntake.has(String(row.intakeId)))
    .sort(byCode)
    .map((rushee) => ({ rushee, registration: byIntake.get(String(rushee.intakeId)) }));
};

const findByCode = async (season, code, select = BROTHER_FIELDS) => {
  if (typeof code !== 'string' || !/^R-\d{2,4}$/.test(code)) return null;
  const rushee = await Rushee.findOne({ seasonId: season._id, anonCode: code }).lean();
  if (!rushee) return null;
  const registration = await intake()
    .Registration.findOne({ _id: rushee.intakeId, seasonId: String(season._id) })
    .select(select)
    .lean();
  return registration ? { rushee, registration } : null;
};

module.exports = { loadBoard, findByCode, syncRoster, fieldsFor, nameFilter, registrationsFor, findRushee, withRegistrations, namesFor };
