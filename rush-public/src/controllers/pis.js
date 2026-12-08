const mongoose = require('mongoose');
const { Registration, PisSlot } = require('../models');
const { loadSeason, requireOpenSeason, cutoffMs, invitedToPis, pisEditable } = require('../utils/season');
const { availabilitySchema, parse } = require('../utils/validation');
const { registrationView, slotView } = require('../utils/view');
const { fail } = require('../utils/http');

const NOT_REGISTERED = "You haven't registered yet.";
const ASSIGNED = 'Your interview time is already set. Email the chapter if you need to change it.';
const CLOSED = 'Interview availability is closed. Email the chapter if you need to change it.';
const UNAVAILABLE = "One of those times isn't available anymore. Refresh and pick again.";
const CHANGED = 'Your interview status just changed. Refresh and try again.';
const NOT_AVAILABLE = "Interview times aren't available.";

const getSlots = async (req, res) => {
  const season = await loadSeason();
  const registration = season?.seasonId ? await Registration.findOne({ seasonId: season.seasonId, email: req.rushee.email }).select('invites').lean() : null;
  if (!invitedToPis(registration)) fail(403, NOT_AVAILABLE);
  const now = new Date();
  const minStart = new Date(now.getTime() + cutoffMs(season));
  const slots = await PisSlot.find({ seasonId: season.seasonId, closed: { $ne: true }, startsAt: { $gt: now } })
    .sort({ startsAt: 1 })
    .lean();
  res.json({ slots: slots.map((slot) => slotView(slot, minStart)) });
};

const requireSlots = async (season, slotIds) => {
  if (!slotIds.length) return [];
  const ids = slotIds.map((id) => new mongoose.Types.ObjectId(id));
  const minStart = new Date(Date.now() + cutoffMs(season));
  const found = await PisSlot.countDocuments({ _id: { $in: ids }, seasonId: season.seasonId, closed: { $ne: true }, startsAt: { $gt: minStart } });
  if (found !== ids.length) fail(400, UNAVAILABLE);
  return ids;
};

const putAvailability = async (req, res) => {
  const { slotIds, flexWindow } = parse(availabilitySchema, req.body);
  const season = await requireOpenSeason();
  const registration = await Registration.findOne({ seasonId: season.seasonId, email: req.rushee.email }).lean();
  if (!registration) fail(404, NOT_REGISTERED);
  if (!invitedToPis(registration)) fail(403, NOT_AVAILABLE);
  if (!pisEditable(season, registration)) fail(403, registration.pisAssigned ? ASSIGNED : CLOSED);

  const availability = await requireSlots(season, slotIds);
  const pis = availability.length ? { availability, flexWindow, updatedAt: new Date() } : null;
  const updated = await Registration.findOneAndUpdate(
    { _id: registration._id, 'invites.pis': { $exists: true }, pisAssigned: null, pisReopenedAt: registration.pisReopenedAt ?? null },
    { $set: { pis } },
    { new: true, lean: true }
  );
  if (!updated) fail(409, CHANGED);
  res.json({ registration: registrationView(updated, season) });
};

module.exports = { getSlots, putAvailability };
