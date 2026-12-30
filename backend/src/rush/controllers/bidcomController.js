const mongoose = require('mongoose');
const { handle } = require('../../controllers/alumniEditController');
const RushAttendance = require('../models/RushAttendance');
const RushComment = require('../models/RushComment');
const RushCommentFlag = require('../models/RushCommentFlag');
const RushBidcomReview = require('../models/RushBidcomReview');
const { intake } = require('../intake');
const { httpError, parse, flag: flagSchema, updateFlag: updateFlagSchema, namesQuery } = require('../schemas');
const { rubricOf } = require('../windows');
const { averages } = require('../ratings');
const { loadBoard, findByCode, namesFor } = require('../roster');
const { sortingOf, codeNumber } = require('../board');
const { presentBlind, revealFor, hiddenOf, canReveal, blindCleaner } = require('../blind');
const { sectionsOf, criteriaOf, currentStage, BIDCOM_STAGES } = require('../sections');
const { nightOf, groupLabel } = require('../meetingNight');
const { streamFrom, IMAGE_TYPES } = require('./registrationController');
const { eligibilityOf, pisForReview } = require('../pis');
const { rushNights } = require('../nights');
const { presentInvites, markers } = require('../invites');

const DUPLICATE_KEY = 11000;

const releasedNightIds = (season, permissions) =>
  rushNights(season).filter((n) => permissions.has('rush.release') || n.releasedToBidcomAt).map((n) => n.id);

const presentNights = (season, visible) =>
  rushNights(season).map((n) => ({ id: n.id, name: n.name, released: Boolean(n.releasedToBidcomAt), visible: visible.includes(n.id) }));

const reviewStatus = (keys, review) => (keys.some((key) => String(review?.sections?.[key]?.value || '').trim()) ? 'inProgress' : 'none');

const columnOf = (season, rushee) => {
  const columns = sortingOf(season).columns;
  return columns.some((c) => c.key === rushee.sort?.column) ? rushee.sort.column : columns[0].key;
};

const boardOrder = (season, rows) => {
  const columns = sortingOf(season).columns.map((c) => c.key);
  const position = (rushee) => columns.indexOf(columnOf(season, rushee));
  const sorted = rows
    .map(({ rushee }) => rushee)
    .sort((a, b) => position(a) - position(b) || (a.sort?.rank || '').localeCompare(b.sort?.rank || '') || codeNumber(a.anonCode) - codeNumber(b.anonCode));
  return new Map(sorted.map((r, index) => [String(r._id), index]));
};

const groupBy = (rows, key) =>
  rows.reduce((groups, row) => groups.set(String(row[key]), [...(groups.get(String(row[key])) || []), row]), new Map());

const listRushees = handle('Loading bid committee', async (req, res) => {
  parse(namesQuery, req.query);
  const season = req.season;
  const reveal = revealFor(req);
  const visible = releasedNightIds(season, req.permissions);
  const rows = await loadBoard(season);
  const [comments, flags, reviews, eligible, stage] = await Promise.all([
    RushComment.find({ seasonId: season._id, nightId: { $in: visible } }).select('rusheeId nightId ratings').lean(),
    RushCommentFlag.find({ seasonId: season._id, status: 'open' }).select('rusheeId commentId').lean(),
    RushBidcomReview.find({ seasonId: season._id }).select('rusheeId sections discussed').lean(),
    eligibilityOf(season),
    currentStage(season),
  ]);
  const stageKeys = sectionsOf(season).filter((s) => s.stage === stage && !s.invite).map((s) => s.key);
  const visibleIds = new Set(comments.map((c) => String(c._id)));
  const byRushee = groupBy(comments, 'rusheeId');
  const flagsByRushee = groupBy(flags.filter((f) => visibleIds.has(String(f.commentId))), 'rusheeId');
  const reviewByRushee = new Map(reviews.map((r) => [String(r.rusheeId), r]));
  const rubric = rubricOf(season);
  const order = boardOrder(season, rows);
  const date = nightOf(season);
  const data = rows.map(({ rushee, registration }) => {
    const mine = byRushee.get(String(rushee._id)) || [];
    const discussed = (reviewByRushee.get(String(rushee._id))?.discussed || []).find((d) => d.date === date);
    return {
      ...presentBlind(season, rushee, registration, { reveal }),
      counts: Object.fromEntries(visible.map((id) => [id, mine.filter((c) => c.nightId === id).length])),
      averages: averages(rubric, mine),
      openFlags: (flagsByRushee.get(String(rushee._id)) || []).length,
      status: reviewStatus(stageKeys, reviewByRushee.get(String(rushee._id))),
      column: columnOf(season, rushee),
      eligible: eligible(rushee._id),
      invited: { pis: Boolean(rushee.invites?.pis?.invited), closedNight: Boolean(rushee.invites?.closedNight?.invited) },
      boardIndex: order.get(String(rushee._id)),
      discussed: discussed ? { group: discussed.group, groupLabel: groupLabel(discussed.group), at: discussed.at } : null,
    };
  });
  res.status(200).json({
    error: false,
    data: {
      nights: presentNights(season, visible),
      columns: sortingOf(season).columns.map((c) => ({ key: c.key, label: c.label })),
      revealed: reveal,
      canReveal: canReveal(req),
      stage: BIDCOM_STAGES.find((s) => s.key === stage),
      criteria: criteriaOf(season),
      canEditCriteria: req.permissions.has('rush.bidcom.manage'),
      rushees: data,
    },
  });
});

const presentFlag = (flag, names) => ({
  id: flag._id,
  reason: flag.reason,
  note: flag.note || '',
  status: flag.status,
  flaggedBy: { id: flag.flaggedBy, name: names.get(String(flag.flaggedBy)) || 'A brother' },
  createdAt: flag.createdAt,
  resolvedAt: flag.resolvedAt || null,
});

const cleanPis = (pis, clean) =>
  pis && {
    ...pis,
    questions: pis.questions.map((q) => ({ ...q, value: clean(q.value) })),
    verdicts: pis.verdicts.map((v) => ({ ...v, answers: Object.fromEntries(Object.entries(v.answers).map(([key, value]) => [key, clean(value)])) })),
  };

const getRushee = handle('Loading rushee', async (req, res) => {
  parse(namesQuery, req.query);
  const season = req.season;
  const reveal = revealFor(req);
  const found = await findByCode(season, req.params.code);
  if (!found) throw httpError(404, 'Rushee not found.');
  const { rushee, registration } = found;
  const visible = releasedNightIds(season, req.permissions);
  const [comments, attendance, pis, eligible, published] = await Promise.all([
    RushComment.find({ rusheeId: rushee._id, nightId: { $in: visible } }).sort({ createdAt: 1 }).lean(),
    RushAttendance.find({ rusheeId: rushee._id }).select('nightId').lean(),
    pisForReview(season, rushee._id),
    eligibilityOf(season),
    intake().Registration.findOne({ _id: rushee.intakeId }).select('invites').lean(),
  ]);
  const flags = await RushCommentFlag.find({ commentId: { $in: comments.map((c) => c._id) } }).sort({ createdAt: 1 }).lean();
  const names = await namesFor([...comments.map((c) => c.authorId), ...flags.map((f) => f.flaggedBy), ...markers([rushee])]);
  const flagsByComment = groupBy(flags, 'commentId');
  const rubric = rubricOf(season);
  const clean = blindCleaner(season, rushee, registration, { reveal });
  const hidden = hiddenOf(season);
  res.status(200).json({
    error: false,
    data: {
      cleaned: !reveal && (hidden.includes('name') || hidden.includes('pronouns')),
      rushee: presentBlind(season, rushee, registration, { reveal }),
      revealed: reveal,
      canReveal: canReveal(req),
      columns: sortingOf(season).columns.map((c) => ({ key: c.key, label: c.label })),
      nights: presentNights(season, visible),
      attendedNights: [...new Set(attendance.map((a) => a.nightId))],
      column: columnOf(season, rushee),
      averages: averages(rubric, comments),
      nightAverages: Object.fromEntries(visible.map((id) => [id, averages(rubric, comments.filter((c) => c.nightId === id))])),
      comments: comments.map((c) => ({
        id: c._id,
        nightId: c.nightId,
        author: { id: c.authorId, name: names.get(String(c.authorId)) || 'A brother' },
        text: clean(c.text),
        ratings: c.ratings || {},
        createdAt: c.createdAt,
        editedAt: c.editedAt || null,
        flags: (flagsByComment.get(String(c._id)) || []).map((f) => ({ ...presentFlag(f, names), note: clean(f.note || '') })),
      })),
      sections: sectionsOf(season).map((s) => ({ key: s.key, label: s.label, stage: s.stage, ...(s.invite && { invite: s.invite }) })),
      stages: BIDCOM_STAGES,
      criteria: criteriaOf(season),
      canEditCriteria: req.permissions.has('rush.bidcom.manage'),
      pis: cleanPis(pis, clean),
      eligible: eligible(rushee._id),
      invites: presentInvites(season, rushee, published?.invites, names),
      canPublishInvites: req.permissions.has('rush.bidcom.manage'),
    },
  });
});

const rusheePhoto = handle('Loading rushee photo', async (req, res) => {
  const reveal = revealFor(req);
  if (!reveal && hiddenOf(req.season).includes('photo')) throw httpError(404, 'No photo.');
  const found = await findByCode(req.season, req.params.code, 'photo');
  const photo = found?.registration.photo;
  if (!photo?.fileId) throw httpError(404, 'No photo yet.');
  res.set({
    'Content-Type': IMAGE_TYPES.includes(photo.contentType) ? photo.contentType : 'application/octet-stream',
    'Cache-Control': 'private, max-age=600',
  });
  if (!(await streamFrom(intake().photos(), photo.fileId, res)) && !res.headersSent) {
    res.removeHeader('Content-Type');
    res.set('Cache-Control', 'no-store');
    res.status(404).json({ error: true, message: 'No photo yet.' });
  }
});

const visibleComment = async (req, id) => {
  if (!mongoose.isObjectIdOrHexString(id)) throw httpError(404, 'Comment not found.');
  const comment = await RushComment.findOne({ _id: id, seasonId: req.season._id }).lean();
  if (!comment || !releasedNightIds(req.season, req.permissions).includes(comment.nightId)) throw httpError(404, 'Comment not found.');
  return comment;
};

const flagComment = handle('Flagging comment', async (req, res) => {
  const body = parse(flagSchema, req.body);
  const comment = await visibleComment(req, req.params.id);
  try {
    const flag = await RushCommentFlag.create({
      seasonId: req.season._id,
      commentId: comment._id,
      rusheeId: comment.rusheeId,
      authorId: comment.authorId,
      flaggedBy: req.user.id,
      reason: body.reason,
      note: body.note,
    });
    const names = await namesFor([req.user.id]);
    res.status(201).json({ error: false, data: presentFlag(flag.toObject(), names) });
  } catch (error) {
    if (error.code === DUPLICATE_KEY) throw httpError(409, 'This comment is already flagged.');
    throw error;
  }
});

const updateFlag = handle('Updating flag', async (req, res) => {
  parse(updateFlagSchema, req.body);
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw httpError(404, 'Flag not found.');
  const existing = await RushCommentFlag.findOne({ _id: req.params.id, seasonId: req.season._id }).lean();
  if (!existing) throw httpError(404, 'Flag not found.');
  await visibleComment(req, existing.commentId);
  const flag =
    existing.status === 'dismissed'
      ? existing
      : await RushCommentFlag.findByIdAndUpdate(existing._id, { $set: { status: 'dismissed', resolvedAt: new Date() } }, { new: true }).lean();
  const names = await namesFor([flag.flaggedBy]);
  res.status(200).json({ error: false, data: presentFlag(flag, names) });
});

module.exports = { listRushees, getRushee, rusheePhoto, flagComment, updateFlag };
