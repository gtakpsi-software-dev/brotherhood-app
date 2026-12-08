const { handle } = require('../../controllers/alumniEditController');
const RushAttendance = require('../models/RushAttendance');
const { intake } = require('../intake');
const { httpError, parse, checkin: checkinSchema, searchQuery, SEARCH_MIN } = require('../schemas');
const { presentRushee, presentAttendance, BROTHER_FIELDS } = require('../present');
const { checkinNight } = require('../windows');
const { nightKind, isRushNight } = require('../nights');
const { syncRoster, nameFilter, registrationsFor, findRushee, withRegistrations, namesFor } = require('../roster');

const DUPLICATE_KEY = 11000;
const TOKEN = /^[A-Za-z0-9_-]{22}$/;
const SEARCH_LIMIT = 10;
const RECENT_LIMIT = 25;
const UNKNOWN_TOKEN = "This QR code isn't for this rush.";
const CHECKIN_FIELDS = `${BROTHER_FIELDS} invites.closedNight.publishedAt`;

const notInvited = (night, registration) => Boolean(night && nightKind(night) === 'closed' && !registration.invites?.closedNight);

const presentNight = (night) => (night ? { id: night.id, name: night.name, startsAt: night.startsAt, endsAt: night.endsAt } : null);

const attendanceFor = async (rusheeIds, nightId) => {
  if (!nightId) return new Map();
  const rows = await RushAttendance.find({ rusheeId: { $in: rusheeIds }, nightId }).lean();
  const names = await namesFor(rows.map((r) => r.checkedInBy));
  return new Map(rows.map((r) => [String(r.rusheeId), presentAttendance(r, names)]));
};

const byToken = handle('Loading rushee', async (req, res) => {
  const season = req.season;
  if (!TOKEN.test(req.params.token)) throw httpError(404, UNKNOWN_TOKEN);
  const registration = await intake()
    .Registration.findOne({ checkinToken: req.params.token, seasonId: String(season._id) })
    .select(CHECKIN_FIELDS)
    .lean();
  if (!registration) throw httpError(404, UNKNOWN_TOKEN);
  const rushee = (await syncRoster(season, [registration])).get(String(registration._id));
  if (!rushee) throw httpError(404, UNKNOWN_TOKEN);
  const night = checkinNight(season);
  const attendance = await attendanceFor([rushee._id], night?.id);
  res.status(200).json({
    error: false,
    data: {
      rushee: presentRushee(registration, rushee),
      night: presentNight(night),
      checkedIn: attendance.get(String(rushee._id)) || null,
      notInvited: notInvited(night, registration),
    },
  });
});

const search = handle('Searching rushees', async (req, res) => {
  const { q } = parse(searchQuery, req.query);
  if (q.length < SEARCH_MIN) throw httpError(400, `Type at least ${SEARCH_MIN} letters.`);
  const season = req.season;
  const registrations = await registrationsFor(season, {
    filter: nameFilter(q),
    select: CHECKIN_FIELDS,
    limit: SEARCH_LIMIT,
    sort: { firstName: 1, lastName: 1 },
  });
  const rushees = await syncRoster(season, registrations);
  const night = checkinNight(season);
  const attendance = await attendanceFor([...rushees.values()].map((r) => r._id), night?.id);
  const data = registrations
    .filter((reg) => rushees.has(String(reg._id)))
    .map((reg) => {
      const rushee = rushees.get(String(reg._id));
      return { ...presentRushee(reg, rushee), checkedIn: attendance.get(String(rushee._id)) || null, notInvited: notInvited(night, reg) };
    });
  res.status(200).json({ error: false, data: { night: presentNight(night), results: data } });
});

const pickNight = (req, nightId) => {
  const current = checkinNight(req.season);
  if (!nightId) {
    if (!current) throw httpError(403, 'Check-in is closed right now.');
    return current;
  }
  const night = (req.season.nights || []).find((n) => n.id === nightId);
  if (!night) throw httpError(404, 'Night not found.');
  if (!isRushNight(night)) throw httpError(400, "Events don't have check-in.");
  if (night.id !== current?.id && !req.permissions.has('rush.manage')) {
    throw httpError(403, 'Only admins can check in for another night.');
  }
  return night;
};

const checkIn = handle('Checking in', async (req, res) => {
  const body = parse(checkinSchema, req.body);
  const season = req.season;
  const night = pickNight(req, body.nightId);
  const found = await findRushee(season, body.rusheeId, CHECKIN_FIELDS);
  if (!found) throw httpError(404, 'Rushee not found.');
  const { rushee, registration } = found;
  let row;
  let already = false;
  try {
    row = (
      await RushAttendance.create({
        seasonId: season._id,
        rusheeId: rushee._id,
        nightId: night.id,
        checkedInBy: req.user.id,
        method: body.method,
      })
    ).toObject();
  } catch (error) {
    if (error.code !== DUPLICATE_KEY) throw error;
    row = await RushAttendance.findOne({ rusheeId: rushee._id, nightId: night.id }).lean();
    already = true;
  }
  const names = await namesFor([row.checkedInBy]);
  res.status(already ? 200 : 201).json({
    error: false,
    data: {
      alreadyCheckedIn: already,
      night: presentNight(night),
      rushee: presentRushee(registration, rushee),
      checkedIn: presentAttendance(row, names),
      notInvited: notInvited(night, registration),
    },
  });
});

const tonight = handle('Loading check-ins', async (req, res) => {
  const season = req.season;
  const night = checkinNight(season);
  if (!night) return res.status(200).json({ error: false, data: { night: null, count: 0, recent: [] } });
  const filter = { seasonId: season._id, nightId: night.id };
  const [count, rows] = await Promise.all([
    RushAttendance.countDocuments(filter),
    RushAttendance.find(filter).sort({ at: -1 }).limit(RECENT_LIMIT).lean(),
  ]);
  const [cards, names] = await Promise.all([
    withRegistrations(season, rows.map((r) => r.rusheeId), BROTHER_FIELDS),
    namesFor(rows.map((r) => r.checkedInBy)),
  ]);
  const recent = rows
    .filter((row) => cards.has(String(row.rusheeId)))
    .map((row) => {
      const { rushee, registration } = cards.get(String(row.rusheeId));
      return { rushee: presentRushee(registration, rushee), checkedIn: presentAttendance(row, names) };
    });
  res.status(200).json({ error: false, data: { night: presentNight(night), count, recent } });
});

module.exports = { byToken, search, checkIn, tonight };
