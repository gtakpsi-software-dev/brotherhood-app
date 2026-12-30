const mongoose = require('mongoose');
const { handle } = require('../../controllers/alumniEditController');
const RushSeason = require('../models/RushSeason');
const Rushee = require('../models/Rushee');
const { httpError, parse, sortingMove, sinceQuery, anonCode } = require('../schemas');
const { loadBoard, namesFor } = require('../roster');
const { sortingOf, bumpBoard, bumpRoomCards, codeNumber } = require('../board');
const { presentBlind, revealFor, canReveal } = require('../blind');
const { rankBetween } = require('../ranks');
const { presentSorting } = require('../present');
const { voteLock } = require('../voteState');

const byRank = (a, b) => {
  const ra = a.sort?.rank || '';
  const rb = b.sort?.rank || '';
  if (ra !== rb) return ra < rb ? -1 : 1;
  return codeNumber(a.anonCode) - codeNumber(b.anonCode);
};

const presentCard = (season, rushee, registration, { reveal, canEdit, names }) => {
  const sorting = sortingOf(season);
  const tags = new Set(sorting.tags.map((t) => t.key));
  const sort = rushee.sort || {};
  return {
    ...presentBlind(season, rushee, registration, { reveal }),
    column: sorting.columns.some((c) => c.key === sort.column) ? sort.column : sorting.columns[0].key,
    rank: sort.rank || '',
    tags: (sort.tags || []).filter((t) => tags.has(t)),
    ...(canEdit && { notes: sort.notes || '' }),
    version: sort.version || 0,
    movedBy: sort.movedBy ? { id: String(sort.movedBy), name: names.get(String(sort.movedBy)) || 'A brother' } : null,
    movedAt: sort.movedAt || null,
    updatedAt: sort.updatedAt || null,
  };
};

const BOARD_TTL_MS = 10000;
const boards = new Map();

const buildBoard = async (season) => {
  const versionNow = async () => (await RushSeason.findById(season._id).select('boardVersion').lean())?.boardVersion || 0;
  const before = await versionNow();
  let rows = await loadBoard(season);
  const version = await versionNow();
  if (version !== before) rows = await loadBoard(season);
  const names = await namesFor(rows.map(({ rushee }) => rushee.sort?.movedBy).filter(Boolean));
  return { version, rows, names };
};

const sharedBoard = (season) => {
  const key = String(season._id);
  const wanted = season.boardVersion || 0;
  const entry = boards.get(key);
  if (entry && entry.version >= wanted && (entry.building || entry.expires > Date.now())) return entry.promise;
  const fresh = { version: wanted, building: true, expires: 0 };
  fresh.promise = buildBoard(season).then((built) => {
    Object.assign(fresh, { version: Math.max(wanted, built.version), building: false, expires: Date.now() + BOARD_TTL_MS });
    return built;
  });
  fresh.promise.catch(() => boards.get(key) === fresh && boards.delete(key));
  boards.set(key, fresh);
  return fresh.promise;
};

const board = handle('Loading the sorting board', async (req, res) => {
  const { since } = parse(sinceQuery, req.query);
  const season = req.season;
  const cachedVersion = season.boardVersion || 0;
  if (since !== undefined && since === cachedVersion) {
    return res.status(200).json({ error: false, data: { unchanged: true, version: cachedVersion, now: new Date() } });
  }
  const { version, rows, names } = await sharedBoard(season);
  const reveal = revealFor(req);
  const canEdit = req.permissions.has('rush.sorting.edit');
  const cards = [...rows]
    .sort((a, b) => byRank(a.rushee, b.rushee))
    .map(({ rushee, registration }) => presentCard(season, rushee, registration, { reveal, canEdit, names }));
  res.status(200).json({
    error: false,
    data: {
      version,
      now: new Date(),
      ...presentSorting(season),
      canEdit,
      canWrite: req.permissions.has('rush.bidcom.write'),
      canReveal: canReveal(req),
      revealed: reveal,
      cards,
    },
  });
});

const rankIn = async (season, rushee, column, beforeCode) => {
  const others = (
    await Rushee.find({ seasonId: season._id, 'sort.column': column, _id: { $ne: rushee._id } }).select('anonCode sort.rank').lean()
  ).sort(byRank);
  const index = beforeCode ? others.findIndex((c) => c.anonCode === beforeCode) : others.length;
  if (index < 0) throw httpError(400, "That card isn't in this column anymore. Refresh and try again.");
  return rankBetween(others[index - 1]?.sort?.rank || null, others[index]?.sort?.rank || null);
};

const moveCard = handle('Moving card', async (req, res) => {
  const body = parse(sortingMove, req.body);
  if (body.notes !== undefined && !req.permissions.has('rush.bidcom.write')) {
    throw httpError(403, 'Only bid committee leads, scribes and chairs can write notes.');
  }
  const season = req.season;
  const sorting = sortingOf(season);
  const code = anonCode.safeParse(req.params.code);
  const rushee = code.success ? await Rushee.findOne({ seasonId: season._id, anonCode: code.data }).lean() : null;
  if (!rushee) throw httpError(404, 'Card not found.');
  if (body.column !== undefined && !sorting.columns.some((c) => c.key === body.column)) throw httpError(400, 'Unknown board column.');
  const known = new Set(sorting.tags.map((t) => t.key));
  const unknown = (body.tags || []).find((t) => !known.has(t));
  if (unknown) throw httpError(400, `Unknown tag: ${unknown}.`);

  if (body.column !== undefined && body.column !== rushee.sort?.column) {
    const locked = await voteLock(season._id, rushee._id);
    if (locked) throw httpError(409, locked);
  }

  const now = new Date();
  const userId = new mongoose.Types.ObjectId(req.user.id);
  const set = { 'sort.updatedBy': userId, 'sort.updatedAt': now };
  const moving = body.column !== undefined || body.beforeId !== undefined;
  if (moving) {
    const column = body.column ?? rushee.sort?.column ?? sorting.columns[0].key;
    Object.assign(set, {
      'sort.column': column,
      'sort.rank': await rankIn(season, rushee, column, body.beforeId ?? null),
      'sort.movedBy': userId,
      'sort.movedAt': now,
    });
  }
  if (body.tags !== undefined) set['sort.tags'] = body.tags;
  if (body.notes !== undefined) set['sort.notes'] = body.notes;

  const versionFilter = body.version === 0 ? { $in: [0, null] } : body.version;
  const saved = await Rushee.findOneAndUpdate(
    { _id: rushee._id, 'sort.version': versionFilter },
    { $set: set, $inc: { 'sort.version': 1 } },
    { new: true }
  ).lean();
  if (!saved) throw httpError(409, 'Someone else just changed this card. The board has been refreshed.');
  if (saved.sort.column !== rushee.sort?.column) await bumpRoomCards(season._id);
  const version = await bumpBoard(season._id);
  res.status(200).json({ error: false, data: { version, card: { code: saved.anonCode, column: saved.sort.column, rank: saved.sort.rank, version: saved.sort.version } } });
});

module.exports = { board, moveCard };
