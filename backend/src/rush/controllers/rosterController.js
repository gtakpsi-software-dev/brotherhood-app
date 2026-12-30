const { handle } = require('../../controllers/alumniEditController');
const RushAttendance = require('../models/RushAttendance');
const RushComment = require('../models/RushComment');
const RushPisInterview = require('../models/RushPisInterview');
const RushBidcomReview = require('../models/RushBidcomReview');
const { intake } = require('../intake');
const { liveSeason } = require('../loaders');
const { rushPermissions, can } = require('../permissions');
const { httpError, parse, searchQuery } = require('../schemas');
const { presentLiveSeason, presentRushee, presentAttendance, BROTHER_FIELDS, DETAIL_FIELDS } = require('../present');
const { commentNight, checkinNight, rubricOf, brotherVisibility } = require('../windows');
const { scoreSummary } = require('../ratings');
const { stageNotes } = require('../sections');
const { syncRoster, fieldsFor, nameFilter, registrationsFor, findRushee, withRegistrations, namesFor } = require('../roster');
const { presentComment, openFlagsFor } = require('./commentController');
const { streamFrom, IMAGE_TYPES } = require('./registrationController');

const PHOTO_CACHE = 'private, max-age=600';

const nightIds = (rows) => [...new Set(rows.map((row) => row.nightId))];

const groupBy = (rows, key) =>
  rows.reduce((groups, row) => {
    const id = String(row[key]);
    groups.set(id, [...(groups.get(id) || []), row]);
    return groups;
  }, new Map());

const live = handle('Loading rush', async (req, res) => {
  const season = await liveSeason();
  const canManage = can(req.user, 'rush.manage', season);
  if (!season) return res.status(200).json({ error: false, data: { season: null, permissions: [], canManage } });
  const now = new Date();
  const comment = commentNight(season, now);
  const checkin = checkinNight(season, now);
  const myPis = await RushPisInterview.find({ seasonId: season._id, interviewerIds: req.user.id }).select('status').lean();
  res.status(200).json({
    error: false,
    data: {
      season: presentLiveSeason(season),
      commentNightId: comment?.id || null,
      checkinNightId: checkin?.id || null,
      tonightId: (checkin || comment)?.id || null,
      myPis: { assigned: myPis.length, upcoming: myPis.filter((i) => i.status === 'scheduled').length },
      voteLive: Boolean(season.currentBallotId || season.floorRusheeId),
      now,
      permissions: [...rushPermissions(req.user, season)].sort(),
      canManage,
    },
  });
});

const listRushees = handle('Loading rushees', async (req, res) => {
  const { q } = parse(searchQuery, req.query);
  const season = req.season;
  const registrations = await registrationsFor(season, { filter: nameFilter(q), select: fieldsFor(req.permissions) });
  const rushees = await syncRoster(season, registrations);
  const ids = [...rushees.values()].map((r) => r._id);
  const [attendance, mine] = await Promise.all([
    RushAttendance.find({ rusheeId: { $in: ids } }).select('rusheeId nightId').lean(),
    RushComment.find({ seasonId: season._id, authorId: req.user.id }).select('rusheeId nightId').lean(),
  ]);
  const attended = groupBy(attendance, 'rusheeId');
  const commented = groupBy(mine, 'rusheeId');
  const pii = req.permissions.has('rush.pii');
  const data = registrations
    .filter((reg) => rushees.has(String(reg._id)))
    .map((reg) => {
      const rushee = rushees.get(String(reg._id));
      return {
        ...presentRushee(reg, rushee, { pii }),
        attendedNights: nightIds(attended.get(String(rushee._id)) || []),
        myCommentNights: nightIds(commented.get(String(rushee._id)) || []),
      };
    })
    .sort((a, b) => (a.rushNumber ?? Infinity) - (b.rushNumber ?? Infinity));
  res.status(200).json({ error: false, data });
});

const visibleComments = async (season, rusheeId, userId) => {
  const all = await RushComment.find({ rusheeId }).sort({ createdAt: 1 }).lean();
  const mine = all.filter((c) => String(c.authorId) === String(userId));
  const visibility = brotherVisibility(season);
  if (visibility === 'all') return { comments: all, othersHidden: false };
  if (visibility === 'afterOwn' && mine.length) return { comments: all, othersHidden: false };
  return { comments: mine, othersHidden: true };
};

const releasedNotes = async (season, rusheeId) => {
  if (!season.releases?.bidcom) return null;
  const review = await RushBidcomReview.findOne({ seasonId: season._id, rusheeId }).select('sections').lean();
  return review ? stageNotes(season, review) : [];
};

const getRushee = handle('Loading rushee', async (req, res) => {
  const season = req.season;
  const found = await findRushee(season, req.params.id, fieldsFor(req.permissions, DETAIL_FIELDS));
  if (!found) throw httpError(404, 'Rushee not found.');
  const { rushee, registration } = found;
  const [{ comments, othersHidden }, attendance, flags, bidcom] = await Promise.all([
    visibleComments(season, rushee._id, req.user.id),
    RushAttendance.find({ rusheeId: rushee._id }).sort({ at: 1 }).lean(),
    openFlagsFor(req.user.id, { rusheeId: rushee._id }),
    releasedNotes(season, rushee._id),
  ]);
  const names = await namesFor([...comments.map((c) => c.authorId), ...attendance.map((a) => a.checkedInBy)]);
  res.status(200).json({
    error: false,
    data: {
      rushee: {
        ...presentRushee(registration, rushee, { pii: req.permissions.has('rush.pii') }),
        pisStartsAt: registration.pisAssigned?.startsAt || null,
      },
      attendance: attendance.map((a) => presentAttendance(a, names)),
      comments: comments.map((c) => presentComment(c, { names, userId: req.user.id, flags })),
      visibility: brotherVisibility(season),
      othersHidden,
      scores: season.releases?.comments ? scoreSummary(rubricOf(season), comments) : null,
      bidcom,
    },
  });
});

const rusheePhoto = handle('Loading rushee photo', async (req, res) => {
  const found = await findRushee(req.season, req.params.id, 'photo');
  const photo = found?.registration.photo;
  if (!photo?.fileId) return res.status(404).json({ error: true, message: 'No photo yet.' });
  res.set({
    'Content-Type': IMAGE_TYPES.includes(photo.contentType) ? photo.contentType : 'application/octet-stream',
    'Cache-Control': PHOTO_CACHE,
  });
  if (!(await streamFrom(intake().photos(), photo.fileId, res)) && !res.headersSent) {
    res.removeHeader('Content-Type');
    res.set('Cache-Control', 'no-store');
    res.status(404).json({ error: true, message: 'No photo yet.' });
  }
});

const myComments = handle('Loading your comments', async (req, res) => {
  const season = req.season;
  const comments = await RushComment.find({ seasonId: season._id, authorId: req.user.id }).sort({ createdAt: -1 }).lean();
  const [cards, names, flags] = await Promise.all([
    withRegistrations(season, comments.map((c) => c.rusheeId), BROTHER_FIELDS),
    namesFor([req.user.id]),
    openFlagsFor(req.user.id, { seasonId: season._id }),
  ]);
  const data = comments
    .filter((c) => cards.has(String(c.rusheeId)))
    .map((c) => {
      const { rushee, registration } = cards.get(String(c.rusheeId));
      return { ...presentComment(c, { names, userId: req.user.id, flags }), rushee: presentRushee(registration, rushee) };
    });
  res.status(200).json({ error: false, data });
});

module.exports = { live, listRushees, getRushee, rusheePhoto, myComments };
