const express = require('express');
const { authenticate, authenticatePoll, isBrother } = require('../middleware/auth');
const { editLimiter, lookupLimiter, rushPhotoLimiter, rushLiveLimiter } = require('../middleware/rateLimit');
const { requireFeature } = require('../utils/features');
const { requireManageAny, requireStaffAny } = require('./permissions');
const { seasonWith, withSeason, withSeasonStaff, withClosingSeason, withSlot, withRegistration, withLive, withLiveCached } = require('./loaders');
const seasons = require('./controllers/seasonController');
const close = require('./controllers/closeController');
const slots = require('./controllers/slotController');
const registrations = require('./controllers/registrationController');
const roster = require('./controllers/rosterController');
const comments = require('./controllers/commentController');
const checkin = require('./controllers/checkinController');
const bidcom = require('./controllers/bidcomController');
const reviews = require('./controllers/reviewController');
const invites = require('./controllers/inviteController');
const rooms = require('./controllers/roomController');
const sorting = require('./controllers/sortingController');
const { createVoteRouter } = require('./voteRoutes');
const { createPisRouter } = require('./pisRoutes');

const router = express.Router();

const BIDCOM_ROOM = ['rush.bidcom', 'rush.bidcom.manage'];

const isPhoto = (req) => req.method === 'GET' && /\/photo$/.test(req.path);
const isLive = (req) => /^\/sorting$/.test(req.path) || /^\/vote(\/|$)/.test(req.path) || /^\/bidcom\/reviews\/[^/]+(\/(lease|sections)\/[^/]+)?$/.test(req.path) || /^\/bidcom\/(room|votes\/[^/]+\/cast)$/.test(req.path) || /^\/pis\/interviews\/[^/]+(\/(lease|answers)\/[^/]+)?$/.test(req.path);
const limit = (req, res, next) => {
  if (isPhoto(req)) return rushPhotoLimiter(req, res, next);
  if (isLive(req)) return rushLiveLimiter(req, res, next);
  return (req.method === 'GET' ? lookupLimiter : editLimiter)(req, res, next);
};

const signedIn = (req, res, next) => (req.method === 'GET' && isLive(req) ? authenticatePoll : authenticate)(req, res, next);

router.use(signedIn, requireFeature('rush', 'Rush is turned off right now.'), isBrother, limit);

router.get('/me', seasons.access);
router.get('/live', roster.live);

router.get('/rushees', withLive('rush.view'), roster.listRushees);
router.get('/rushees/:id', withLive('rush.view'), roster.getRushee);
router.get('/rushees/:id/photo', withLive('rush.view'), roster.rusheePhoto);
router.get('/me/comments', withLive('rush.view'), roster.myComments);
router.get('/me/flags', withLive('rush.comment'), comments.myFlags);

router.post('/rushees/:id/comments', withLive('rush.comment'), comments.createComment);
router.patch('/comments/:id', withLive('rush.comment'), comments.updateComment);

router.get('/checkin/token/:token', withLive('rush.checkin'), checkin.byToken);
router.get('/checkin/search', withLive('rush.checkin'), checkin.search);
router.get('/checkin/tonight', withLive('rush.checkin'), checkin.tonight);
router.post('/checkin', withLive('rush.checkin'), checkin.checkIn);

router.get('/bidcom/rushees', withLive('rush.bidcom'), bidcom.listRushees);
router.get('/bidcom/rushees/:code', withLive('rush.bidcom'), bidcom.getRushee);
router.get('/bidcom/rushees/:code/photo', withLive('rush.bidcom'), bidcom.rusheePhoto);
router.post('/bidcom/comments/:id/flag', withLive('rush.bidcom'), bidcom.flagComment);
router.patch('/bidcom/flags/:id', withLive('rush.bidcom'), bidcom.updateFlag);

router.get('/bidcom/invites', withLive('rush.bidcom'), invites.list);
router.put('/bidcom/invites/:stage/:code', withLive('rush.bidcom.write'), invites.mark);
router.post('/bidcom/invites/:stage/fill', withLive('rush.bidcom.write'), invites.fill);
router.post('/bidcom/invites/:stage/publish', withLive('rush.bidcom.manage'), invites.publish);
router.get('/bidcom/invites/:stage/emails', withLive('rush.pii'), invites.emails);

router.get('/bidcom/reviews/:code', withLiveCached('rush.bidcom'), reviews.getReview);
router.post('/bidcom/reviews/:code/lease/:section', withLive('rush.bidcom.write'), reviews.takeLease);
router.delete('/bidcom/reviews/:code/lease/:section', withLive('rush.bidcom'), reviews.dropLease);
router.put('/bidcom/reviews/:code/sections/:section', withLive('rush.bidcom.write'), reviews.saveSection);

router.get('/bidcom/room', withLiveCached(BIDCOM_ROOM), rooms.room);
router.get('/bidcom/nights', withLive(BIDCOM_ROOM), rooms.listNights);
router.put('/bidcom/nights/:date', withLive('rush.bidcom.manage'), rooms.saveNight);
router.delete('/bidcom/nights/:date', withLive('rush.bidcom.manage'), rooms.removeNight);
router.post('/bidcom/rushees/:code/discussed', withLive(BIDCOM_ROOM), rooms.markDiscussed);
router.delete('/bidcom/rushees/:code/discussed', withLive(BIDCOM_ROOM), rooms.undoDiscussed);
router.post('/bidcom/votes', withLive(BIDCOM_ROOM), rooms.startVote);
router.post('/bidcom/votes/:voteId/cast', withLive(BIDCOM_ROOM), rooms.castVote);
router.post('/bidcom/votes/:voteId/end', withLive(BIDCOM_ROOM), rooms.endVote);

router.get('/sorting', withLiveCached('rush.sorting.view'), sorting.board);
router.patch('/sorting/:code', withLive('rush.sorting.edit'), sorting.moveCard);

router.use('/vote', createVoteRouter());
router.use('/pis', createPisRouter());

router.get('/seasons', requireStaffAny, seasons.listSeasons);
router.post('/seasons', requireManageAny, seasons.createSeason);
router.get('/seasons/:id', withSeasonStaff, seasons.getSeason);
router.put('/seasons/:id', withSeason, seasons.updateSeason);
router.delete('/seasons/:id', withSeason, seasons.deleteSeason);
router.post('/seasons/:id/publish', withSeason, seasons.publishSeason);
router.post('/seasons/:id/unpublish', withSeason, seasons.unpublishSeason);
router.get('/seasons/:id/close', withClosingSeason, close.preview);
router.post('/seasons/:id/close/convert', withClosingSeason, close.convert);
router.post('/seasons/:id/close/match', withClosingSeason, close.match);
router.post('/seasons/:id/close/purge', withClosingSeason, close.purge);
router.put('/seasons/:id/bid-committee', seasonWith('rush.bidcom.manage'), seasons.updateBidCommittee);
router.put('/seasons/:id/bidcom-criteria', seasonWith('rush.bidcom.manage'), seasons.updateBidcomCriteria);
router.put('/seasons/:id/releases', seasonWith('rush.release'), seasons.updateReleases);
router.post('/seasons/:id/nights/:nightId/release', seasonWith('rush.release'), seasons.releaseNight);
router.post('/seasons/:id/nights/:nightId/unrelease', seasonWith('rush.release'), seasons.unreleaseNight);

router.get('/seasons/:id/slots', seasonWith('rush.pis.manage'), slots.listSlots);
router.post('/seasons/:id/slots/generate', seasonWith('rush.pis.manage'), slots.generateSlots);
router.patch('/slots/:slotId', withSlot, slots.updateSlot);
router.delete('/slots/:slotId', withSlot, slots.deleteSlot);

router.get('/seasons/:id/registrations', seasonWith('rush.pii'), registrations.listRegistrations);
router.get('/registrations/:id/photo', withRegistration, registrations.registrationPhoto);

module.exports = router;
