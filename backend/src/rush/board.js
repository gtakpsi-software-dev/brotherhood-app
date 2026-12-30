const crypto = require('crypto');
const RushSeason = require('./models/RushSeason');
const Rushee = require('./models/Rushee');
const { defaultSorting } = require('./defaults');
const { rankBetween } = require('./ranks');
const { noteVersion } = require('./liveCache');

const DUPLICATE_KEY = 11000;
const CODE_TRIES = 5;
const MIN_POOL = 99;

const sortingOf = (season) => ({ ...defaultSorting(), ...(season?.sorting || {}), columns: season?.sorting?.columns?.length ? season.sorting.columns : defaultSorting().columns });

const firstColumn = (season) => sortingOf(season).columns[0].key;

const codeFor = (n) => `R-${String(n).padStart(2, '0')}`;

const codeNumber = (code) => Number(String(code || '').slice(2)) || 0;

const byCode = (a, b) => codeNumber(a.anonCode) - codeNumber(b.anonCode);

const shuffle = (items) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const freeCodes = (used, count, total) => {
  const size = Math.max(MIN_POOL, total * 2);
  const pool = [];
  for (let n = 1; n <= size; n += 1) if (!used.has(codeFor(n))) pool.push(codeFor(n));
  return shuffle(pool).slice(0, count);
};

const lastRank = async (season, column) => {
  const last = await Rushee.findOne({ seasonId: season._id, 'sort.column': column, 'sort.rank': { $type: 'string' } })
    .sort({ 'sort.rank': -1 })
    .select('sort.rank')
    .lean();
  return last?.sort?.rank || null;
};

const bump = (field) => async (seasonId) => {
  const saved = await RushSeason.findOneAndUpdate({ _id: seasonId }, { $inc: { [field]: 1 } }, { new: true, projection: { [field]: 1 } }).lean();
  if (saved) noteVersion(seasonId, field, saved[field]);
  return saved?.[field] ?? 0;
};

const bumpBoard = bump('boardVersion');

const bumpRoomCards = bump('bidcomVersion');

const placeNew = async (season, rows, total) => {
  const used = new Set((await Rushee.find({ seasonId: season._id, anonCode: { $type: 'string' } }).select('anonCode').lean()).map((r) => r.anonCode));
  const codes = freeCodes(used, rows.length, total);
  const column = firstColumn(season);
  let rank = await lastRank(season, column);
  const now = new Date();
  const ops = shuffle(rows).map((row, index) => {
    rank = rankBetween(rank, null);
    return {
      updateOne: {
        filter: { _id: row._id, anonCode: null },
        update: { $set: { anonCode: codes[index], sort: { column, rank, tags: [], notes: '', version: 0, updatedAt: now } } },
      },
    };
  });
  try {
    await Rushee.bulkWrite(ops, { ordered: false });
  } catch (error) {
    const failures = error.writeErrors ? [].concat(error.writeErrors) : null;
    if (!failures || failures.some((e) => e.code !== DUPLICATE_KEY)) throw error;
  }
};

const ensureBoard = async (season, rows) => {
  let current = rows;
  for (let attempt = 0; attempt < CODE_TRIES; attempt += 1) {
    const missing = current.filter((row) => !row.anonCode);
    if (!missing.length) return current;
    await placeNew(season, missing, current.length);
    current = await Rushee.find({ _id: { $in: current.map((r) => r._id) } }).lean();
    if (attempt === 0) await bumpBoard(season._id);
  }
  return current.filter((row) => row.anonCode);
};

module.exports = { ensureBoard, bumpBoard, bumpRoomCards, sortingOf, firstColumn, lastRank, byCode, codeNumber };
