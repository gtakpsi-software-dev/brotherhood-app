const express = require('express');
const rateLimit = require('express-rate-limit');
const { authenticate } = require('../middleware/auth');
const { editLimiter, lookupLimiter, photoViewLimiter } = require('../middleware/rateLimit');
const { requireFeature } = require('../utils/features');
const { requireManage, requirePledge, requireBrother } = require('./permissions');
const { serveFile, fileUpload } = require('./files');
const home = require('./home');
const tasks = require('./tasks');
const sessions = require('./sessions');
const mock = require('./mock');

const perUser = (windowMs, limit, message) =>
  rateLimit({ windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, keyGenerator: (req) => req.user.id, message: { error: true, message } });

const liveLimiter = perUser(60 * 1000, 600, 'Too many updates at once. Wait a moment and try again.');
const uploadLimiter = perUser(60 * 60 * 1000, 20, 'Too many uploads. Try again in an hour.');

const isLive = (req) => /^\/sessions\/[^/]+(\/sheets\/.+)?$/.test(req.path);

const limit = (req, res, next) => {
  if (req.is('multipart/form-data')) return uploadLimiter(req, res, next);
  if (isLive(req)) return liveLimiter(req, res, next);
  return (req.method === 'GET' ? lookupLimiter : editLimiter)(req, res, next);
};

const summariesOn = requireFeature('aiSummaries', 'AI summaries are turned off right now.');

const router = express.Router();

router.get('/files/:fileId', photoViewLimiter, serveFile);

router.use(authenticate, requireFeature('pledgeProgram', 'The pledge program is turned off right now.'), limit);

router.get('/access', home.access);
router.get('/me', requirePledge, home.pledgeHome);
router.get('/brother', requireBrother, home.brotherHome);
router.get('/overview', requireManage, home.overview);
router.get('/people', requireManage, home.people);

router.get('/tasks', requireManage, tasks.listTasks);
router.post('/tasks', requireManage, tasks.createTask);
router.get('/tasks/grid', requireManage, tasks.grid);
router.get('/tasks/:id', tasks.getTask);
router.put('/tasks/:id', requireManage, tasks.updateTask);
router.post('/tasks/:id/archive', requireManage, tasks.archiveTask);
router.post('/tasks/:id/duplicate', requireManage, tasks.duplicateTask);
router.put('/tasks/:id/attachment', requireManage, fileUpload, tasks.uploadAttachment);
router.delete('/tasks/:id/attachment', requireManage, tasks.removeAttachment);
router.put('/tasks/:id/submission', requirePledge, fileUpload, tasks.submit);
router.post('/submissions/:id/review', requireManage, tasks.reviewSubmission);

router.get('/sessions', requireManage, sessions.listSessions);
router.post('/sessions', requireManage, sessions.createSession);
router.get('/sessions/:id', sessions.getSession);
router.put('/sessions/:id', requireManage, sessions.updateSession);
router.delete('/sessions/:id', requireManage, sessions.deleteSession);
router.put('/sessions/:id/current', requireManage, sessions.setCurrent);
router.post('/sessions/:id/release', requireManage, sessions.releaseAll);
router.get('/sessions/:id/sheets/:pledgeId', sessions.getSheet);
router.post('/sessions/:id/sheets/:pledgeId/lease/:key', sessions.takeSection);
router.delete('/sessions/:id/sheets/:pledgeId/lease/:key', sessions.dropSection);
router.put('/sessions/:id/sheets/:pledgeId/sections/:key', sessions.saveSection);
router.put('/sessions/:id/sheets/:pledgeId/summary', requireManage, sessions.saveSummary);
router.post('/sessions/:id/sheets/:pledgeId/draft', requireManage, summariesOn, sessions.draftSummary);
router.post('/sessions/:id/sheets/:pledgeId/release', requireManage, sessions.releaseSheet);

router.get('/mock/rounds', requireManage, mock.listRounds);
router.post('/mock/rounds', requireManage, mock.createRound);
router.get('/mock/rounds/:id', requireManage, mock.getRound);
router.put('/mock/rounds/:id', requireManage, mock.updateRound);
router.delete('/mock/rounds/:id', requireManage, mock.deleteRound);
router.post('/mock/rounds/:id/pairs', requireManage, mock.addPair);
router.post('/mock/rounds/:id/match', requireManage, mock.matchPairs);
router.post('/mock/rounds/:id/pairs/bulk', requireManage, mock.addPairs);
router.post('/mock/rounds/:id/release', requireManage, mock.releaseRound);
router.get('/mock/pairs/:id', requireBrother, mock.getPair);
router.put('/mock/pairs/:id', requireManage, mock.updatePair);
router.delete('/mock/pairs/:id', requireManage, mock.deletePair);
router.put('/mock/pairs/:id/status', requireBrother, mock.setStatus);
router.put('/mock/pairs/:id/feedback', requireBrother, mock.submitFeedback);
router.post('/mock/pairs/:id/release', requireManage, mock.releasePair);

module.exports = router;
