const mongoose = require('mongoose');
const RushSeason = require('./models/RushSeason');
const { intake } = require('./intake');
const { can, canAny, forbidden, rushPermissions, ADMIN_ONLY } = require('./permissions');
const { liveSeason, cachedLiveSeason } = require('./liveCache');

const isId = (id) => mongoose.isObjectIdOrHexString(id);
const notFound = (res, message) => res.status(404).json({ error: true, message });

const PURGED = "This season is closed and its rush data was deleted.";

const permitted = async (req, res, seasonId, check, { purged = false } = {}) => {
  const season = isId(seasonId) ? await RushSeason.findById(seasonId).lean() : null;
  if (!season) return null;
  if (!check(req.user, season)) {
    forbidden(res);
    return false;
  }
  if (season.purgedAt && !purged) {
    res.status(409).json({ error: true, message: PURGED });
    return false;
  }
  return season;
};

const loader = (label, find) => async (req, res, next) => {
  try {
    const found = await find(req, res);
    if (found === null) return notFound(res, `${label} not found.`);
    if (found === false) return undefined;
    return next();
  } catch (error) {
    return next(error);
  }
};

const seasonLoader = (check, options) =>
  loader('Season', async (req, res) => {
    const season = await permitted(req, res, req.params.id, check, options);
    if (season) req.season = season;
    return season;
  });

const seasonWith = (permission) => seasonLoader((user, season) => canAny(user, permission, season));

const withSeason = seasonWith('rush.manage');
const withSeasonStaff = seasonLoader((user, season) => canAny(user, ADMIN_ONLY, season), { purged: true });
const withClosingSeason = seasonLoader((user) => user.role === 'admin', { purged: true });

const withSlot = loader('Slot', async (req, res) => {
  if (!isId(req.params.slotId)) return null;
  const slot = await intake().Slot.findById(req.params.slotId).lean();
  if (!slot) return null;
  const season = await permitted(req, res, slot.seasonId, (user, s) => can(user, 'rush.pis.manage', s));
  if (season) Object.assign(req, { slot, season });
  return season;
});

const withRegistration = loader('Registration', async (req, res) => {
  if (!isId(req.params.id)) return null;
  const registration = await intake().Registration.findById(req.params.id).lean();
  if (!registration) return null;
  const season = await permitted(req, res, registration.seasonId, (user, s) => can(user, 'rush.pii', s));
  if (season) Object.assign(req, { registration, season });
  return season;
});

const NOT_LIVE = "Rush isn't live right now.";

const DENIED = {
  'rush.checkin': "You can't check rushees in.",
  'rush.comment': "You can't comment on rushees.",
  'rush.bidcom': 'Only the bid committee can see this.',
  'rush.bidcom.write': 'Only bid committee leads, scribes and chairs can write here.',
  'rush.sorting.view': 'Only the bid committee can see the sorting board right now.',
  'rush.sorting.edit': 'Only the bid committee can change the sorting board.',
  'rush.vote.run': 'Only the vote runner can do this.',
  'rush.bidcom.manage': 'Only the bid committee chair or an admin can do this.',
};

const live = (permission, find) => async (req, res, next) => {
  try {
    const season = await find();
    if (!season) return notFound(res, NOT_LIVE);
    const permissions = rushPermissions(req.user, season);
    const wanted = [].concat(permission);
    if (!wanted.some((p) => permissions.has(p))) {
      return res.status(403).json({ error: true, message: DENIED[wanted[0]] || 'You do not have access to this.' });
    }
    Object.assign(req, { season, permissions });
    return next();
  } catch (error) {
    return next(error);
  }
};

const withLive = (permission) => live(permission, liveSeason);

const withLiveCached = (permission) => live(permission, cachedLiveSeason);

module.exports = { seasonWith, withSeason, withClosingSeason, withSlot, withRegistration, withLive, withLiveCached, liveSeason, isId, withSeasonStaff };
