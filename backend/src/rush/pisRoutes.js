const express = require('express');
const { seasonWith, withLive, withLiveCached } = require('./loaders');
const pis = require('./controllers/pisController');
const admin = require('./controllers/pisAdminController');

const createPisRouter = () => {
  const router = express.Router();
  const brother = withLive('rush.view');
  const manager = withLive('rush.pis.manage');

  router.get('/availability', brother, pis.getAvailability);
  router.put('/availability', brother, pis.putAvailability);
  router.get('/mine', brother, pis.myInterviews);
  router.get('/interviews/:id', withLiveCached('rush.view'), pis.getInterview);
  router.post('/interviews/:id/lease/:key', brother, pis.takeLease);
  router.delete('/interviews/:id/lease/:key', brother, pis.dropLease);
  router.put('/interviews/:id/answers/:key', brother, pis.saveAnswer);
  router.put('/interviews/:id/verdict', brother, pis.saveVerdict);
  router.put('/interviews/:id/status', brother, pis.setStatus);

  router.get('/eligibility', withLiveCached('rush.sorting.view'), admin.eligibility);
  router.get('/questions', manager, admin.questionBank);
  router.get('/board', manager, admin.board);
  router.post('/schedule/build', manager, admin.buildSchedule);
  router.post('/schedule/publish', manager, admin.publishSchedule);
  router.post('/interviews', manager, admin.placeRushee);
  router.patch('/interviews/:id', manager, admin.patchInterview);
  router.delete('/interviews/:id', manager, admin.removeInterview);
  router.post('/rushees/:id/reopen', manager, admin.reopenRushee);

  router.get('/seasons/:id/settings', seasonWith('rush.pis.manage'), admin.getSettings);
  router.put('/seasons/:id/settings', seasonWith('rush.pis.manage'), admin.putSettings);

  return router;
};

module.exports = { createPisRouter };
