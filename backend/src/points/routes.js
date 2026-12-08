const express = require('express');
const rateLimit = require('express-rate-limit');
const { authenticate } = require('../middleware/auth');
const { editLimiter, lookupLimiter, exportLimiter } = require('../middleware/rateLimit');
const { requireFeature } = require('../utils/features');
const { requirePoints, canViewPoints, canManagePoints, canManageEvents } = require('./permissions');
const points = require('./pointsController');
const events = require('./eventController');

const passLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: true, message: 'Too many check-ins from this network. Wait a moment and try again.' },
});

const byMethod = (req, res, next) => (req.method === 'GET' ? lookupLimiter : editLimiter)(req, res, next);

const view = requirePoints(canViewPoints);
const manage = requirePoints(canManagePoints);
const manageEvents = requirePoints(canManageEvents);

const pointsRouter = express.Router();

pointsRouter.use(authenticate, requireFeature('points', 'Points are turned off right now.'), byMethod);
pointsRouter.get('/me', points.me);
pointsRouter.get('/table', view, points.table);
pointsRouter.get('/semesters', view, points.listSemesters);
pointsRouter.post('/semesters', manage, points.createSemester);
pointsRouter.put('/semesters/:id', manage, points.updateSemester);
pointsRouter.post('/semesters/:id/seed', manage, points.seedSemester);
pointsRouter.get('/semesters/:id/categories', view, points.listCategories);
pointsRouter.put('/semesters/:id/categories', manage, points.saveCategories);
pointsRouter.get('/semesters/:id/members/:userId', view, points.memberEntries);
pointsRouter.get('/semesters/:id/entries', view, points.recentEntries);
pointsRouter.post('/semesters/:id/match', manage, points.matchNames);
pointsRouter.get('/semesters/:id/export', manage, exportLimiter, points.exportCsv);
pointsRouter.post('/entries', manage, points.addEntries);
pointsRouter.post('/entries/total', manage, points.setTotal);
pointsRouter.post('/entries/:id/void', manage, points.voidEntry);

const eventsRouter = express.Router();

eventsRouter.post('/checkin/pass', passLimiter, events.exchangePass);
eventsRouter.use(authenticate, requireFeature('events', 'Events are turned off right now.'), byMethod);
eventsRouter.get('/', events.listEvents);
eventsRouter.post('/', manageEvents, events.createEvent);
eventsRouter.get('/people', manageEvents, events.people);
eventsRouter.get('/:id', events.getEvent);
eventsRouter.put('/:id', manageEvents, events.updateEvent);
eventsRouter.delete('/:id', manageEvents, events.deleteEvent);
eventsRouter.get('/:id/roster', events.roster);
eventsRouter.put('/:id/attendance/:userId', events.markAttendance);
eventsRouter.delete('/:id/attendance/:userId', events.unmarkAttendance);
eventsRouter.get('/:id/screen', events.screen);
eventsRouter.post('/:id/checkin', events.checkIn);

module.exports = { pointsRouter, eventsRouter };
