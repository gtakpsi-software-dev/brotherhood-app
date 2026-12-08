const mongoose = require('mongoose');
const { handle } = require('../../controllers/alumniEditController');
const RushComment = require('../models/RushComment');
const RushCommentFlag = require('../models/RushCommentFlag');
const { httpError, parse, createComment: createSchema, updateComment: updateSchema } = require('../schemas');
const { commentNight, commentsOpen, rubricOf } = require('../windows');
const { findRushee, namesFor, withRegistrations } = require('../roster');
const { presentRushee, BROTHER_FIELDS } = require('../present');

const DUPLICATE_KEY = 11000;

const nightName = (season, nightId) => (season.nights || []).find((n) => n.id === nightId)?.name || 'that night';

const presentFlag = (flag) => ({ id: flag._id, reason: flag.reason, note: flag.note || '', createdAt: flag.createdAt });

const presentComment = (comment, { season, names, userId, now, flags = new Map() }) => {
  const mine = String(comment.authorId) === String(userId);
  const flag = mine ? flags.get(String(comment._id)) : null;
  return {
    id: comment._id,
    nightId: comment.nightId,
    author: { id: comment.authorId, name: names.get(String(comment.authorId)) || 'A brother' },
    text: comment.text,
    ratings: comment.ratings || {},
    createdAt: comment.createdAt,
    editedAt: comment.editedAt || null,
    mine,
    editable: mine && (Boolean(flag) || commentsOpen(season, comment.nightId, now)),
    ...(flag && { flag: presentFlag(flag) }),
  };
};

const openFlagsFor = async (userId, filter = {}) => {
  const flags = await RushCommentFlag.find({ authorId: userId, status: 'open', ...filter }).sort({ createdAt: 1 }).lean();
  return new Map(flags.map((f) => [String(f.commentId), f]));
};

const cleanRatings = (input, rubric) => {
  const known = new Set(rubric.categories.map((c) => c.key));
  const unknown = Object.keys(input).find((key) => !known.has(key));
  if (unknown) throw httpError(400, `Unknown rating: ${unknown}.`);
  return Object.fromEntries(
    rubric.categories.map(({ key, label }) => {
      const value = input[key] ?? null;
      if (value === null) {
        if (!rubric.allowNotSeen) throw httpError(400, `Rate ${label}.`);
        return [key, null];
      }
      if (value < rubric.min || value > rubric.max) throw httpError(400, `${label} must be ${rubric.min} to ${rubric.max}.`);
      return [key, value];
    })
  );
};

const respond = async (res, status, comment, req) => {
  const [names, flags] = await Promise.all([namesFor([comment.authorId]), openFlagsFor(req.user.id, { commentId: comment._id })]);
  res.status(status).json({ error: false, data: presentComment(comment, { season: req.season, names, userId: req.user.id, now: new Date(), flags }) });
};

const createComment = handle('Saving comment', async (req, res) => {
  const body = parse(createSchema, req.body);
  const season = req.season;
  const night = commentNight(season);
  if (!night) throw httpError(403, 'Comments are closed right now.');
  const found = await findRushee(season, req.params.id, 'firstName');
  if (!found) throw httpError(404, 'Rushee not found.');
  const ratings = cleanRatings(body.ratings, rubricOf(season));
  try {
    const comment = await RushComment.create({
      seasonId: season._id,
      rusheeId: found.rushee._id,
      authorId: req.user.id,
      nightId: night.id,
      text: body.text,
      ratings,
    });
    await respond(res, 201, comment.toObject(), req);
  } catch (error) {
    if (error.code === DUPLICATE_KEY) {
      throw httpError(409, `You already commented on ${found.registration.firstName} for ${night.name}. Edit that comment instead.`);
    }
    throw error;
  }
});

const ownComment = async (req, { revising = false } = {}) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw httpError(404, 'Comment not found.');
  const comment = await RushComment.findOne({ _id: req.params.id, seasonId: req.season._id }).lean();
  if (!comment) throw httpError(404, 'Comment not found.');
  if (String(comment.authorId) !== req.user.id) throw httpError(403, 'You can only change your own comments.');
  if (commentsOpen(req.season, comment.nightId)) return comment;
  if (revising && (await RushCommentFlag.exists({ commentId: comment._id, status: 'open' }))) return comment;
  throw httpError(403, `Comments for ${nightName(req.season, comment.nightId)} are closed.`);
};

const updateComment = handle('Saving comment', async (req, res) => {
  const body = parse(updateSchema, req.body);
  const comment = await ownComment(req, { revising: true });
  const set = { editedAt: new Date() };
  if (body.text !== undefined) set.text = body.text;
  if (body.ratings !== undefined) set.ratings = cleanRatings(body.ratings, rubricOf(req.season));
  const saved = await RushComment.findOneAndUpdate({ _id: comment._id, authorId: req.user.id }, { $set: set }, { new: true }).lean();
  if (!saved) throw httpError(404, 'Comment not found.');
  await RushCommentFlag.updateMany({ commentId: saved._id, status: 'open' }, { $set: { status: 'revised', resolvedAt: set.editedAt } });
  await respond(res, 200, saved, req);
});

const deleteComment = handle('Deleting comment', async (req, res) => {
  const comment = await ownComment(req);
  await RushComment.deleteOne({ _id: comment._id, authorId: req.user.id });
  await RushCommentFlag.deleteMany({ commentId: comment._id });
  res.status(200).json({ error: false });
});

const myFlags = handle('Loading your flagged comments', async (req, res) => {
  const season = req.season;
  const flags = await RushCommentFlag.find({ seasonId: season._id, authorId: req.user.id, status: 'open' }).sort({ createdAt: 1 }).lean();
  const comments = await RushComment.find({ _id: { $in: flags.map((f) => f.commentId) }, authorId: req.user.id }).lean();
  const byId = new Map(comments.map((c) => [String(c._id), c]));
  const cards = await withRegistrations(season, comments.map((c) => c.rusheeId), BROTHER_FIELDS);
  const data = flags
    .filter((f) => byId.has(String(f.commentId)) && cards.has(String(f.rusheeId)))
    .map((f) => {
      const comment = byId.get(String(f.commentId));
      const { rushee, registration } = cards.get(String(f.rusheeId));
      return {
        ...presentFlag(f),
        comment: { id: comment._id, nightId: comment.nightId, text: comment.text },
        rushee: presentRushee(registration, rushee),
      };
    });
  res.status(200).json({ error: false, data });
});

module.exports = { presentComment, openFlagsFor, createComment, updateComment, deleteComment, myFlags };
