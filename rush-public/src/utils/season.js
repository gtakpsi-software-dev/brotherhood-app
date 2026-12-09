const { Season } = require('../models');
const { fail } = require('./http');

const HOUR_MS = 60 * 60 * 1000;

const loadSeason = () => Season.findById('current').lean();

const requireOpenSeason = async () => {
  const season = await loadSeason();
  if (!season || !season.seasonId) fail(403, "Rush registration isn't open right now.");
  if (season.status !== 'open') fail(403, 'Rush is closed, so changes are turned off.');
  return season;
};

const withinRegistration = (season, now = new Date()) => {
  const opens = season.registrationOpensAt ? new Date(season.registrationOpensAt) : null;
  const closes = season.registrationClosesAt ? new Date(season.registrationClosesAt) : null;
  return Boolean(opens && closes && opens <= now && now < closes);
};

const requireRegistrationWindow = async () => {
  const season = await requireOpenSeason();
  if (!withinRegistration(season)) fail(403, 'Registration is closed right now.');
  return season;
};

const cutoffMs = (season) => Math.max(0, Number(season.pis?.rescheduleCutoffHours) || 0) * HOUR_MS;

const availabilityOpen = (season, now = new Date()) => {
  const closes = season.pis?.availabilityClosesAt;
  return !closes || new Date(closes) > now;
};

const schedulePublished = (season) => Boolean(season.pis?.schedulePublishedAt);

const invitedToPis = (registration) => Boolean(registration?.invites?.pis);

const pisEditable = (season, registration, now = new Date()) => {
  if (!season?.seasonId || season.status !== 'open' || !registration || registration.pisAssigned) return false;
  return Boolean(registration.pisReopenedAt) || (!schedulePublished(season) && availabilityOpen(season, now));
};

module.exports = { loadSeason, requireOpenSeason, requireRegistrationWindow, withinRegistration, cutoffMs, invitedToPis, pisEditable };
