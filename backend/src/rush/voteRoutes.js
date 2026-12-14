const express = require('express');
const { withLive, withLiveCached } = require('./loaders');
const { createStateCache } = require('./voteState');
const { createVoteHandlers } = require('./controllers/voteController');
const { createRunHandlers } = require('./controllers/runController');
const { createRevealHandlers } = require('./controllers/revealController');
const presenter = require('./controllers/presenterController');
const { createFloorNotesHandlers } = require('./controllers/floorNotesController');

const createVoteRouter = () => {
  const router = express.Router();
  const cache = createStateCache();
  const vote = createVoteHandlers(cache);
  const run = createRunHandlers(cache);
  const reveal = createRevealHandlers(cache);
  const notes = createFloorNotesHandlers(cache);
  const runner = withLive('rush.vote.run');

  router.get('/state', withLiveCached('rush.view'), vote.state);
  router.get('/floor-notes', withLiveCached('rush.view'), notes.floorNotes);
  router.post('/', withLiveCached('rush.view'), vote.castVote);
  router.post('/mid-call', withLiveCached('rush.view'), vote.callMid);

  router.get('/queue', runner, run.queue);
  router.get('/present', runner, presenter.summary);
  router.post('/floor', runner, run.setFloor);
  router.post('/mid', runner, run.mid);
  router.post('/mid-call/dismiss', runner, run.dismissMid);
  router.post('/skip', runner, run.skip);
  router.post('/undo', runner, run.undo);
  router.put('/headcount', runner, run.headcount);
  router.post('/ballots', runner, run.createBallot);
  router.post('/ballots/:ballotId/open', runner, run.openBallot);
  router.post('/ballots/:ballotId/timer', runner, run.timer);
  router.post('/ballots/:ballotId/close', runner, run.closeBallot);

  router.get('/reveal', runner, reveal.reveal);
  router.post('/reveal/start', runner, reveal.startReveal);
  router.post('/reveal/cursor', runner, reveal.moveCursor);
  router.post('/finalize', runner, reveal.finalize);

  return router;
};

module.exports = { createVoteRouter };
