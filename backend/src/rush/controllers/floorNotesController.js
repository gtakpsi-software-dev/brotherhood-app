const crypto = require('crypto');
const { handle } = require('../../controllers/alumniEditController');
const RushComment = require('../models/RushComment');
const RushBidcomReview = require('../models/RushBidcomReview');
const { httpError, parse } = require('../schemas');
const { floorNotesQuery } = require('../voteSchemas');
const { stageNotes } = require('../sections');
const { rubricOf } = require('../windows');
const { scoreSummary } = require('../ratings');
const { namesFor } = require('../roster');

const TTL_MS = 10000;

const stamped = (notes) => ({ ...notes, stamp: crypto.createHash('sha1').update(JSON.stringify(notes)).digest('hex').slice(0, 16) });

const NONE = { floorId: null, bidcom: [], comments: [], scores: null };

const released = (notes, season, runner) => {
  if (!notes.floorId) return notes;
  const comments = runner || Boolean(season.releases?.comments);
  const bidcom = runner || Boolean(season.releases?.bidcom);
  return { ...notes, bidcom: bidcom ? notes.bidcom : null, comments: comments ? notes.comments : null, scores: comments ? notes.scores : null };
};

const presentNote = (comment, names) => ({
  id: String(comment._id),
  nightId: comment.nightId,
  author: { id: String(comment.authorId), name: names.get(String(comment.authorId)) || 'A brother' },
  text: comment.text,
  ratings: comment.ratings || {},
  createdAt: comment.createdAt,
  editedAt: comment.editedAt || null,
});

const buildNotes = async (season, rusheeId) => {
  const [review, comments] = await Promise.all([
    RushBidcomReview.findOne({ seasonId: season._id, rusheeId }).select('sections').lean(),
    RushComment.find({ seasonId: season._id, rusheeId }).sort({ createdAt: 1 }).lean(),
  ]);
  const names = await namesFor(comments.map((c) => c.authorId));
  return {
    floorId: String(rusheeId),
    bidcom: review ? stageNotes(season, review) : [],
    comments: comments.map((c) => presentNote(c, names)),
    scores: scoreSummary(rubricOf(season), comments),
  };
};

const onFloor = (state) => {
  if (!state?.floor) return null;
  if (state.ballot && state.ballot.kind !== 'bid') return null;
  return state.floor.id;
};

const createNotesCache = () => {
  const entries = new Map();

  const get = (season, rusheeId, version) => {
    const key = String(season._id);
    const entry = entries.get(key);
    if (entry && entry.rusheeId === rusheeId && entry.version === version && entry.expires > Date.now()) return entry.notes;
    const notes = buildNotes(season, rusheeId);
    const fresh = { rusheeId, version, notes, expires: Date.now() + TTL_MS };
    entries.set(key, fresh);
    notes.catch(() => entries.get(key) === fresh && entries.delete(key));
    return notes;
  };

  return { get };
};

const createFloorNotesHandlers = (cache) => {
  const notesCache = createNotesCache();

  const floorNotes = handle('Loading the floor notes', async (req, res) => {
    const { since } = parse(floorNotesQuery, req.query);
    const view = await cache.get(req.season);
    if (!view) throw httpError(404, "Rush isn't live right now.");
    const { state } = view;
    const rusheeId = onFloor(state);
    const full = rusheeId ? await notesCache.get(req.season, rusheeId, state.version) : NONE;
    const notes = stamped(released(full, req.season, req.permissions.has('rush.vote.run')));
    if (since && since === notes.stamp) return res.status(200).json({ error: false, data: { unchanged: true, stamp: notes.stamp } });
    res.status(200).json({ error: false, data: notes });
  });

  return { floorNotes };
};

module.exports = { createFloorNotesHandlers };
