const { User } = require('../models');
const { handle } = require('../controllers/alumniEditController');
const { ChapterEvent, EventAttendance, PointsCategory, PointsSemester } = require('./models');
const schemas = require('./schemas');
const { parse, httpError } = schemas;
const { canManageEvents } = require('./permissions');
const { isId, nameOf, namesFor, semesterLabel, newestFirst, activeSemester } = require('./ledger');
const { qrToken, refreshInMs, validQrToken, issuePass, readPass } = require('./checkinToken');

const DUPLICATE_KEY = 11000;
const OPEN_BEFORE_MS = 30 * 60 * 1000;
const RECENT_MAX = 8;
const NOT_FOUND = 'Event not found.';

const isPledge = (user) => user.role === 'pledge';

const forAudience = (audience, user) => audience === 'everyone' || (audience === 'pledges') === isPledge(user);

const hostsOf = (event) => (event.hosts || []).map(String);

const isHost = (req, event) => !isPledge(req.user) && (canManageEvents(req) || hostsOf(event).includes(req.user.id));

const windowState = (event, at = Date.now()) => {
  if (at < new Date(event.checkInOpensAt).getTime()) return 'early';
  if (at > new Date(event.checkInClosesAt).getTime()) return 'closed';
  return 'open';
};

const closedMessage = (event, state) =>
  state === 'early' ? `Check-in for ${event.name} hasn't opened yet.` : `Check-in for ${event.name} has closed. Ask a host to mark you present.`;

const findEvent = async (req) => {
  const event = isId(req.params.id) ? await ChapterEvent.findById(req.params.id).lean() : null;
  if (!event || !(canManageEvents(req) || hostsOf(event).includes(req.user.id) || forAudience(event.audience, req.user))) {
    throw httpError(404, NOT_FOUND);
  }
  return event;
};

const hostOnly = (req, event) => {
  if (!isHost(req, event)) throw httpError(403, 'Only hosts can do this.');
};

const presentEvent = (event, { categories, mine, counts, host, hostNames }) => ({
  id: String(event._id),
  semesterId: String(event.semesterId),
  name: event.name,
  categoryId: event.categoryId ? String(event.categoryId) : null,
  category: event.categoryId ? categories.get(String(event.categoryId))?.name || null : null,
  points: event.points,
  startsAt: event.startsAt,
  endsAt: event.endsAt,
  location: event.location || '',
  audience: event.audience,
  checkInOpensAt: event.checkInOpensAt,
  checkInClosesAt: event.checkInClosesAt,
  checkIn: windowState(event),
  hosts: hostsOf(event),
  ...(hostNames && { hostNames: hostsOf(event).map((id) => hostNames.get(id) || 'Former member') }),
  isHost: host,
  attended: mine ? { at: mine.at, late: mine.late, method: mine.method } : null,
  ...(host && counts && { attendance: counts.get(String(event._id)) || 0 }),
});

const categoryMap = async (semesterId) => new Map((await PointsCategory.find({ semesterId }).lean()).map((c) => [String(c._id), c]));

const listEvents = handle('Loading events', async (req, res) => {
  const manage = canManageEvents(req);
  const requested = req.query.semester ? String(req.query.semester) : null;
  const semester = requested ? (isId(requested) ? await PointsSemester.findById(requested).lean() : null) : await activeSemester();
  const semesters = manage ? (await PointsSemester.find({}).lean()).sort(newestFirst).map((s) => ({ id: String(s._id), label: semesterLabel(s), status: s.status })) : [];
  if (!semester) return res.status(200).json({ error: false, data: { can: { manage }, semester: null, semesters, categories: [], events: [] } });

  const all = await ChapterEvent.find({ semesterId: semester._id }).sort({ startsAt: 1 }).lean();
  const events = all.filter((e) => manage || hostsOf(e).includes(req.user.id) || forAudience(e.audience, req.user));
  const ids = events.map((e) => e._id);
  const [categories, mine, countRows] = await Promise.all([
    categoryMap(semester._id),
    EventAttendance.find({ userId: req.user.id, eventId: { $in: ids } }).lean(),
    EventAttendance.aggregate([{ $match: { eventId: { $in: ids } } }, { $group: { _id: '$eventId', n: { $sum: 1 } } }]),
  ]);
  const mineBy = new Map(mine.map((a) => [String(a.eventId), a]));
  const counts = new Map(countRows.map((r) => [String(r._id), r.n]));
  res.status(200).json({
    error: false,
    data: {
      can: { manage },
      semester: { id: String(semester._id), label: semesterLabel(semester), status: semester.status },
      semesters,
      categories: manage ? [...categories.values()].sort((a, b) => a.order - b.order).map((c) => ({ id: String(c._id), name: c.name, defaultPoints: c.defaultPoints })) : [],
      events: events.map((e) => presentEvent(e, { categories, mine: mineBy.get(String(e._id)), counts, host: isHost(req, e) })),
    },
  });
});

const getEvent = handle('Loading event', async (req, res) => {
  const event = await findEvent(req);
  const host = isHost(req, event);
  const [categories, mine, count, hostNames] = await Promise.all([
    categoryMap(event.semesterId),
    EventAttendance.findOne({ eventId: event._id, userId: req.user.id }).lean(),
    EventAttendance.countDocuments({ eventId: event._id }),
    namesFor(hostsOf(event)),
  ]);
  res.status(200).json({
    error: false,
    data: {
      ...presentEvent(event, { categories, mine, counts: new Map([[String(event._id), count]]), host, hostNames }),
      canManage: canManageEvents(req),
    },
  });
});

const checkHosts = async (hosts) => {
  const unique = [...new Set(hosts)];
  if (!unique.length) return [];
  const found = await User.countDocuments({ _id: { $in: unique }, isActive: true, role: { $in: ['brother', 'admin'] } });
  if (found !== unique.length) throw httpError(400, 'Hosts have to be brothers on the roster.');
  return unique;
};

const eventFields = async (input, semesterId) => {
  let category = null;
  if (input.categoryId) {
    category = await PointsCategory.findOne({ _id: input.categoryId, semesterId }).lean();
    if (!category) throw httpError(400, "That category isn't in this event's semester.");
  }
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  const checkInOpensAt = input.checkInOpensAt ? new Date(input.checkInOpensAt) : new Date(startsAt.getTime() - OPEN_BEFORE_MS);
  const checkInClosesAt = input.checkInClosesAt ? new Date(input.checkInClosesAt) : endsAt;
  if (checkInClosesAt <= checkInOpensAt) throw httpError(400, 'Check-in has to close after it opens.');
  return {
    name: input.name,
    categoryId: category?._id || null,
    points: input.points ?? Math.max(0, category?.defaultPoints || 0),
    startsAt,
    endsAt,
    location: input.location,
    audience: input.audience,
    checkInOpensAt,
    checkInClosesAt,
    hosts: await checkHosts(input.hosts),
  };
};

const createEvent = handle('Creating event', async (req, res) => {
  const input = parse(schemas.eventBody, req.body);
  const semester = input.semesterId ? await PointsSemester.findById(input.semesterId).lean() : await activeSemester();
  if (!semester) throw httpError(400, 'Ask the points chair to set up this semester first.');
  const event = await ChapterEvent.create({ ...(await eventFields(input, semester._id)), semesterId: semester._id, createdBy: req.user.id });
  res.status(201).json({ error: false, data: { id: String(event._id) } });
});

const updateEvent = handle('Saving event', async (req, res) => {
  const event = await findEvent(req);
  const input = parse(schemas.eventBody, req.body);
  if (input.semesterId && input.semesterId !== String(event.semesterId)) throw httpError(400, "Events can't move between semesters.");
  await ChapterEvent.updateOne({ _id: event._id }, { $set: await eventFields(input, event.semesterId) }, { runValidators: true });
  res.status(200).json({ error: false, data: { id: String(event._id) } });
});

const deleteEvent = handle('Deleting event', async (req, res) => {
  const event = await findEvent(req);
  if (await EventAttendance.exists({ eventId: event._id })) throw httpError(409, 'People have checked in to this event. Unmark them first.');
  await ChapterEvent.deleteOne({ _id: event._id });
  res.status(200).json({ error: false, data: { id: String(event._id) } });
});

const people = handle('Loading members', async (req, res) => {
  const users = await User.find({ isActive: true, role: { $in: ['brother', 'admin'] } })
    .select('firstName lastName role')
    .collation({ locale: 'en', strength: 2 })
    .sort({ firstName: 1, lastName: 1 })
    .lean();
  res.status(200).json({ error: false, data: users.map((u) => ({ id: String(u._id), firstName: u.firstName, lastName: u.lastName, role: u.role })) });
});

const audienceRoles = { brothers: ['brother', 'admin'], pledges: ['pledge'], everyone: ['pledge', 'brother', 'admin'] };

const roster = handle('Loading roster', async (req, res) => {
  const event = await findEvent(req);
  hostOnly(req, event);
  const rows = await EventAttendance.find({ eventId: event._id }).lean();
  const users = await User.find({ $or: [{ isActive: true, role: { $in: audienceRoles[event.audience] } }, { _id: { $in: rows.map((r) => r.userId) } }] })
    .select('firstName lastName role directory.status')
    .collation({ locale: 'en', strength: 2 })
    .sort({ firstName: 1, lastName: 1 })
    .lean();
  const byUser = new Map(rows.map((r) => [String(r.userId), r]));
  const markers = await namesFor(rows.map((r) => r.markedBy));
  res.status(200).json({
    error: false,
    data: users.map((u) => {
      const row = byUser.get(String(u._id));
      return {
        id: String(u._id),
        name: nameOf(u),
        role: u.role,
        status: u.directory?.status || '',
        attendance: row ? { at: row.at, late: row.late, method: row.method, markedBy: row.markedBy ? markers.get(String(row.markedBy)) || null : null } : null,
      };
    }),
  });
});

const markAttendance = handle('Marking attendance', async (req, res) => {
  const event = await findEvent(req);
  hostOnly(req, event);
  const { late } = parse(schemas.mark, req.body);
  if (!isId(req.params.userId) || !(await User.exists({ _id: req.params.userId, isActive: true }))) throw httpError(404, 'Member not found.');
  const filter = { eventId: event._id, userId: req.params.userId };
  const row = await EventAttendance.findOneAndUpdate(
    filter,
    { $set: { late }, $setOnInsert: { method: 'manual', markedBy: req.user.id, at: new Date() } },
    { upsert: true, new: true }
  )
    .lean()
    .catch((error) => {
      if (error.code === DUPLICATE_KEY) return EventAttendance.findOneAndUpdate(filter, { $set: { late } }, { new: true }).lean();
      throw error;
    });
  res.status(200).json({ error: false, data: { at: row.at, late: row.late, method: row.method } });
});

const unmarkAttendance = handle('Removing attendance', async (req, res) => {
  const event = await findEvent(req);
  hostOnly(req, event);
  if (!isId(req.params.userId)) throw httpError(404, 'Member not found.');
  await EventAttendance.deleteOne({ eventId: event._id, userId: req.params.userId });
  res.status(200).json({ error: false, data: null });
});

const screen = handle('Loading check-in screen', async (req, res) => {
  const event = await findEvent(req);
  hostOnly(req, event);
  const now = Date.now();
  const state = windowState(event, now);
  const [count, recent] = await Promise.all([
    EventAttendance.countDocuments({ eventId: event._id }),
    EventAttendance.find({ eventId: event._id }).sort({ at: -1 }).limit(RECENT_MAX).lean(),
  ]);
  const names = await namesFor(recent.map((r) => r.userId));
  res.status(200).json({
    error: false,
    data: {
      event: { id: String(event._id), name: event.name, location: event.location || '', startsAt: event.startsAt, endsAt: event.endsAt, checkInOpensAt: event.checkInOpensAt, checkInClosesAt: event.checkInClosesAt },
      checkIn: state,
      token: state === 'open' ? qrToken(event._id, now) : null,
      refreshInMs: refreshInMs(now),
      count,
      recent: recent.map((r) => ({ name: names.get(String(r.userId)) || 'Former member', at: r.at, late: r.late })),
    },
  });
});

const EXPIRED = 'This code has expired. Scan the code on the screen again.';

const exchangePass = handle('Checking code', async (req, res) => {
  const { e, t } = parse(schemas.pass, req.body);
  const now = Date.now();
  if (!validQrToken(e, t, now)) throw httpError(410, EXPIRED);
  const event = await ChapterEvent.findById(e).select('name checkInOpensAt checkInClosesAt').lean();
  if (!event) throw httpError(404, NOT_FOUND);
  const state = windowState(event, now);
  if (state !== 'open') throw httpError(403, closedMessage(event, state));
  res.status(200).json({ error: false, data: { pass: issuePass(event._id, now), event: { id: String(event._id), name: event.name } } });
});

const checkIn = handle('Checking in', async (req, res) => {
  const { pass } = parse(schemas.checkin, req.body);
  const event = isId(req.params.id) ? await ChapterEvent.findById(req.params.id).lean() : null;
  if (!event) throw httpError(404, NOT_FOUND);
  const scannedAt = readPass(event._id, pass);
  if (!scannedAt) throw httpError(410, EXPIRED);
  const state = windowState(event, scannedAt);
  if (state !== 'open') throw httpError(403, closedMessage(event, state));
  if (!forAudience(event.audience, req.user) && !hostsOf(event).includes(req.user.id)) {
    throw httpError(403, event.audience === 'pledges' ? `${event.name} is for pledges.` : `${event.name} is for brothers.`);
  }
  const filter = { eventId: event._id, userId: req.user.id };
  let row = await EventAttendance.findOne(filter).lean();
  const already = Boolean(row);
  if (!row) {
    row = await EventAttendance.create({ ...filter, method: 'qr', at: new Date() })
      .then((doc) => doc.toObject())
      .catch(async (error) => {
        if (error.code !== DUPLICATE_KEY) throw error;
        return EventAttendance.findOne(filter).lean();
      });
  }
  res.status(already ? 200 : 201).json({
    error: false,
    data: { alreadyCheckedIn: already, event: { id: String(event._id), name: event.name, points: event.points }, at: row.at, late: row.late },
  });
});

module.exports = {
  listEvents,
  getEvent,
  createEvent,
  updateEvent,
  deleteEvent,
  people,
  roster,
  markAttendance,
  unmarkAttendance,
  screen,
  exchangePass,
  checkIn,
};
