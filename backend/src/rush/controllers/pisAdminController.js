const mongoose = require('mongoose');
const { User } = require('../../models');
const { handle } = require('../../controllers/alumniEditController');
const RushSeason = require('../models/RushSeason');
const Rushee = require('../models/Rushee');
const RushPisAvailability = require('../models/RushPisAvailability');
const RushPisInterview = require('../models/RushPisInterview');
const RushPisSheet = require('../models/RushPisSheet');
const { intake } = require('../intake');
const { httpError, parse } = require('../schemas');
const schemas = require('../pisSchemas');
const { registrationsFor, syncRoster } = require('../roster');
const { presentSeason, publicSeason, BROTHER_FIELDS } = require('../present');
const { questionsOf, pisSettingsOf } = require('../pisQuestions');
const { schedule, overlaps, hash } = require('../pisScheduler');
const { forgetLive } = require('../liveCache');
const { seasonSlots, touch, removeInterviews, syncBooked, eligibilityOf } = require('../pis');

const DUPLICATE_KEY = 11000;
const MEMBER_ROLES = ['brother', 'admin'];
const building = new Set();

const isId = (id) => mongoose.isObjectIdOrHexString(id);
const oid = (id) => new mongoose.Types.ObjectId(String(id));
const same = (a, b) => (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);

const getSettings = handle('Loading PIS settings', async (req, res) => {
  res.status(200).json({ error: false, data: { season: presentSeason(req.season), questions: questionsOf(req.season) } });
});

const putSettings = handle('Saving PIS settings', async (req, res) => {
  const body = parse(schemas.pisSettings, req.body);
  const set = Object.fromEntries(
    Object.entries(body).map(([key, value]) => [`pis.${key}`, key === 'availabilityClosesAt' && value ? new Date(value) : value])
  );
  const saved = await RushSeason.findByIdAndUpdate(req.season._id, { $set: set }, { new: true, runValidators: true }).lean();
  forgetLive();
  if (saved.status === 'live') {
    await intake().Season.updateOne({ _id: 'current', seasonId: String(saved._id) }, { $set: { pis: publicSeason(saved, null).pis } });
  }
  res.status(200).json({ error: false, data: { season: presentSeason(saved), questions: questionsOf(saved) } });
});

const questionBank = handle('Loading PIS questions', async (req, res) => {
  res.status(200).json({ error: false, data: questionsOf(req.season) });
});

const activeBrothers = (ids) =>
  User.find({ _id: { $in: ids }, isActive: true, role: { $in: MEMBER_ROLES } }).select('firstName lastName').sort({ firstName: 1, lastName: 1 }).lean();

const loadContext = async (season) => {
  const [slots, registrations, availability, interviews] = await Promise.all([
    seasonSlots(season),
    registrationsFor(season, { select: `${BROTHER_FIELDS} pis pisAssigned pisReopenedAt invites.pis.publishedAt` }),
    RushPisAvailability.find({ seasonId: season._id }).lean(),
    RushPisInterview.find({ seasonId: season._id }).lean(),
  ]);
  const roster = await syncRoster(season, registrations);
  const rushees = registrations.filter((reg) => roster.has(String(reg._id))).map((reg) => ({ reg, rushee: roster.get(String(reg._id)) }));
  const brothers = await activeBrothers(availability.map((a) => a.userId));
  const slotsOf = new Map(availability.map((a) => [String(a.userId), a.slotIds.map(String)]));
  return {
    slots,
    rushees,
    interviews,
    brothers: brothers.map((b) => ({ id: String(b._id), name: `${b.firstName} ${b.lastName}`, slotIds: slotsOf.get(String(b._id)) || [] })),
  };
};

const invitedToPis = (reg) => Boolean(reg?.invites?.pis);

const assignedFor = (season, interview, now) =>
  interview ? { startsAt: interview.startsAt, endsAt: interview.endsAt, locationText: season.pis?.locationText || '', publishedAt: now } : null;

const outdated = (current, desired) =>
  !current !== !desired || Boolean(desired && (!same(current.startsAt, desired.startsAt) || !same(current.endsAt, desired.endsAt) || (current.locationText || '') !== desired.locationText));

const presentBoard = (season, ctx) => {
  const settings = pisSettingsOf(season);
  const byRushee = new Map(ctx.interviews.map((i) => [String(i.rusheeId), i]));
  const known = new Set(ctx.rushees.map(({ rushee }) => String(rushee._id)));
  const load = new Map();
  ctx.interviews.forEach((i) => i.interviewerIds.forEach((id) => load.set(String(id), (load.get(String(id)) || 0) + 1)));
  const rushees = ctx.rushees
    .filter(({ reg, rushee }) => invitedToPis(reg) || byRushee.has(String(rushee._id)))
    .map(({ reg, rushee }) => {
      const interview = byRushee.get(String(rushee._id));
      return {
        id: rushee._id,
        firstName: reg.firstName || '',
        lastName: reg.lastName || '',
        hasPhoto: Boolean(reg.photo?.fileId),
        slotIds: (reg.pis?.availability || []).map(String),
        flexWindow: Boolean(reg.pis?.flexWindow),
        assignedAt: reg.pisAssigned?.startsAt || null,
        reopened: Boolean(reg.pisReopenedAt && !reg.pisAssigned),
        interviewId: interview?._id || null,
        invited: invitedToPis(reg),
        unpublished: outdated(reg.pisAssigned, invitedToPis(reg) ? assignedFor(season, interview, null) : null),
      };
    });
  return {
    timezone: season.timezone,
    settings: { ...settings, flexWindowMinutes: season.pis?.flexWindowMinutes ?? 30, locationText: season.pis?.locationText || '' },
    builtAt: season.pis?.builtAt || null,
    publishedAt: season.pis?.schedulePublishedAt || null,
    slots: ctx.slots.map((s) => ({
      id: s._id,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      capacity: s.capacity,
      closed: Boolean(s.closed),
      fallback: Boolean(s.fallback),
      brothersAvailable: ctx.brothers.filter((b) => b.slotIds.includes(String(s._id))).length,
      rusheesAvailable: rushees.filter((r) => r.slotIds.includes(String(s._id))).length,
    })),
    interviews: ctx.interviews
      .filter((i) => known.has(String(i.rusheeId)))
      .map((i) => ({
        id: i._id,
        rusheeId: i.rusheeId,
        slotId: i.slotId,
        startsAt: i.startsAt,
        endsAt: i.endsAt,
        interviewerIds: i.interviewerIds.map(String),
        manual: Boolean(i.manual),
        status: i.status,
        understaffed: i.interviewerIds.length < settings.interviewersPerSlot,
      })),
    rushees,
    brothers: ctx.brothers.map((b) => ({ ...b, load: load.get(b.id) || 0 })),
    pending: rushees.filter((r) => r.unpublished).length,
  };
};

const board = handle('Loading the PIS board', async (req, res) => {
  res.status(200).json({ error: false, data: presentBoard(req.season, await loadContext(req.season)) });
});

const reloadSeason = (season) => RushSeason.findById(season._id).lean();

const writeSchedule = async (season, ctx, result) => {
  const slots = new Map(ctx.slots.map((s) => [String(s._id), s]));
  const existing = new Map(ctx.interviews.map((i) => [String(i.rusheeId), i]));
  const kept = new Set();
  const changed = [];
  const inserts = [];
  const now = new Date();
  for (const planned of result.interviews) {
    const slot = slots.get(planned.slotId);
    const before = existing.get(planned.rusheeId);
    const fields = { slotId: slot._id, startsAt: slot.startsAt, endsAt: slot.endsAt, interviewerIds: planned.interviewerIds.map(oid) };
    if (!before) {
      inserts.push({ seasonId: season._id, rusheeId: oid(planned.rusheeId), ...fields, manual: false, status: 'scheduled', updatedAt: now });
      continue;
    }
    kept.add(String(before._id));
    const moved = String(before.slotId) !== planned.slotId || before.interviewerIds.map(String).join() !== planned.interviewerIds.join();
    if (!moved) continue;
    await RushPisInterview.updateOne({ _id: before._id }, { $set: { ...fields, updatedAt: now } });
    changed.push(before._id);
  }
  if (inserts.length) {
    try {
      await RushPisInterview.insertMany(inserts, { ordered: false });
    } catch (error) {
      const failures = error.writeErrors ? [].concat(error.writeErrors) : null;
      if (!failures || failures.some((e) => e.code !== DUPLICATE_KEY)) throw error;
    }
  }
  const dropped = ctx.interviews.filter((i) => !kept.has(String(i._id)) && i.status === 'scheduled').map((i) => i._id);
  await removeInterviews(dropped);
  await touch(changed);
  await syncBooked(season);
  await RushSeason.updateOne({ _id: season._id }, { $set: { 'pis.builtAt': now } });
  forgetLive();
};

const buildSchedule = handle('Building the PIS schedule', async (req, res) => {
  const body = parse(schemas.build, req.body);
  const key = String(req.season._id);
  if (building.has(key)) throw httpError(409, 'A schedule build is already running. Try again in a moment.');
  building.add(key);
  try {
    const ctx = await loadContext(req.season);
    const settings = pisSettingsOf(req.season);
    const result = schedule({
      slots: ctx.slots.map((s) => ({ id: String(s._id), startsAt: s.startsAt, endsAt: s.endsAt, capacity: s.capacity, closed: s.closed, fallback: s.fallback })),
      rushees: ctx.rushees.filter(({ reg }) => invitedToPis(reg)).map(({ reg, rushee }) => ({ id: String(rushee._id), slotIds: (reg.pis?.availability || []).map(String), flexWindow: Boolean(reg.pis?.flexWindow) })),
      brothers: ctx.brothers,
      existing: ctx.interviews.map((i) => ({
        rusheeId: String(i.rusheeId),
        slotId: String(i.slotId),
        interviewerIds: i.interviewerIds.map(String),
        manual: i.manual,
        pinned: i.manual || i.status !== 'scheduled' || Boolean(i.publishedAt),
      })),
      perInterview: settings.interviewersPerSlot,
      flexMinutes: req.season.pis?.flexWindowMinutes ?? 30,
      seed: body.seed ?? hash(0, key),
    });
    await writeSchedule(req.season, ctx, result);
    const season = await reloadSeason(req.season);
    res.status(200).json({
      error: false,
      data: { board: presentBoard(season, await loadContext(season)), report: { placed: result.interviews.length, unplaced: result.unplaced, understaffed: result.understaffed } },
    });
  } finally {
    building.delete(key);
  }
});

const findInterview = async (req) => {
  if (!isId(req.params.id)) throw httpError(404, 'Interview not found.');
  const interview = await RushPisInterview.findOne({ _id: req.params.id, seasonId: req.season._id }).lean();
  if (!interview) throw httpError(404, 'Interview not found.');
  return interview;
};

const openSlot = async (season, slotId, ignoreId) => {
  const slot = await intake().Slot.findOne({ _id: slotId, seasonId: String(season._id) }).lean();
  if (!slot) throw httpError(404, 'Slot not found.');
  if (slot.closed) throw httpError(409, 'That slot is closed.');
  const taken = await RushPisInterview.countDocuments({ seasonId: season._id, slotId: slot._id, _id: { $ne: ignoreId } });
  if (taken >= slot.capacity) throw httpError(409, 'That slot is full. Raise its capacity first.');
  return slot;
};

const checkInterviewers = async (season, ids, window, ignoreId) => {
  const people = await activeBrothers(ids);
  if (people.length !== ids.length) throw httpError(400, 'Interviewers must be active brothers.');
  const others = await RushPisInterview.find({ seasonId: season._id, _id: { $ne: ignoreId }, interviewerIds: { $in: ids } }).select('startsAt endsAt interviewerIds').lean();
  const clash = people.find((p) => others.some((o) => overlaps(o, window) && o.interviewerIds.some((id) => String(id) === String(p._id))));
  if (clash) throw httpError(409, `${clash.firstName} ${clash.lastName} already has an interview at that time.`);
};

const freeAt = async (season, ids, window, ignoreId) => {
  const others = await RushPisInterview.find({ seasonId: season._id, _id: { $ne: ignoreId }, interviewerIds: { $in: ids } }).select('startsAt endsAt interviewerIds').lean();
  return ids.filter((id) => !others.some((o) => overlaps(o, window) && o.interviewerIds.some((x) => String(x) === String(id))));
};

const respondBoard = async (req, res, status = 200) => {
  const season = await reloadSeason(req.season);
  res.status(status).json({ error: false, data: presentBoard(season, await loadContext(season)) });
};

const placeRushee = handle('Placing rushee', async (req, res) => {
  const body = parse(schemas.place, req.body);
  const rushee = await Rushee.findOne({ _id: body.rusheeId, seasonId: req.season._id }).lean();
  const reg = rushee && (await intake().Registration.findOne({ _id: rushee.intakeId, seasonId: String(req.season._id) }).select('invites.pis').lean());
  if (!reg) throw httpError(404, 'Rushee not found.');
  if (!invitedToPis(reg)) throw httpError(409, "This rushee doesn't have a published PIS invite.");
  const slot = await openSlot(req.season, body.slotId, null);
  try {
    await RushPisInterview.create({ seasonId: req.season._id, rusheeId: rushee._id, slotId: slot._id, startsAt: slot.startsAt, endsAt: slot.endsAt, interviewerIds: [], manual: true });
  } catch (error) {
    if (error.code === DUPLICATE_KEY) throw httpError(409, 'That rushee already has an interview. Move it instead.');
    throw error;
  }
  await syncBooked(req.season);
  await respondBoard(req, res, 201);
});

const patchInterview = handle('Changing interview', async (req, res) => {
  const body = parse(schemas.patchInterview, req.body);
  const interview = await findInterview(req);
  if (body.manual === false && Object.keys(body).length === 1) {
    await RushPisInterview.updateOne({ _id: interview._id }, { $set: { manual: false, updatedAt: new Date() } });
    return respondBoard(req, res);
  }
  if (interview.status === 'completed') throw httpError(409, 'This interview is already done.');
  const set = { manual: true, updatedAt: new Date() };
  let window = interview;
  if (body.slotId && body.slotId !== String(interview.slotId)) {
    const slot = await openSlot(req.season, body.slotId, interview._id);
    window = { startsAt: slot.startsAt, endsAt: slot.endsAt };
    Object.assign(set, { slotId: slot._id, startsAt: slot.startsAt, endsAt: slot.endsAt });
    if (!body.interviewerIds) set.interviewerIds = await freeAt(req.season, interview.interviewerIds, window, interview._id);
  }
  if (body.interviewerIds) {
    await checkInterviewers(req.season, body.interviewerIds, window, interview._id);
    set.interviewerIds = body.interviewerIds.map(oid);
  }
  await RushPisInterview.updateOne({ _id: interview._id }, { $set: set });
  await touch([interview._id]);
  await syncBooked(req.season);
  return respondBoard(req, res);
});

const hasNotes = async (interviewId) => {
  const sheet = await RushPisSheet.findOne({ interviewId }).select('answers verdicts').lean();
  return Boolean(sheet && (Object.values(sheet.answers || {}).some((a) => a?.value) || Object.keys(sheet.verdicts || {}).length));
};

const removeInterview = handle('Removing interview', async (req, res) => {
  const interview = await findInterview(req);
  if (interview.status === 'completed') throw httpError(409, 'This interview is already done.');
  if (await hasNotes(interview._id)) throw httpError(409, 'This interview has notes. Move it instead of removing it.');
  await removeInterviews([interview._id]);
  await syncBooked(req.season);
  return respondBoard(req, res);
});

const publishSchedule = handle('Publishing the PIS schedule', async (req, res) => {
  const season = req.season;
  const now = new Date();
  const [registrations, interviews] = await Promise.all([
    intake().Registration.find({ seasonId: String(season._id) }).select('pisAssigned invites.pis.publishedAt').lean(),
    RushPisInterview.find({ seasonId: season._id }).lean(),
  ]);
  const rushees = await Rushee.find({ seasonId: season._id, intakeId: { $in: registrations.map((r) => r._id) } }).select('intakeId').lean();
  const rusheeOf = new Map(rushees.map((r) => [String(r.intakeId), String(r._id)]));
  const byRushee = new Map(interviews.map((i) => [String(i.rusheeId), i]));
  const ops = registrations
    .map((reg) => ({ reg, desired: invitedToPis(reg) ? assignedFor(season, byRushee.get(rusheeOf.get(String(reg._id))), now) : null }))
    .filter(({ reg, desired }) => outdated(reg.pisAssigned, desired))
    .map(({ reg, desired }) => ({ updateOne: { filter: { _id: reg._id, seasonId: String(season._id) }, update: { $set: { pisAssigned: desired } } } }));
  if (ops.length) await intake().Registration.collection.bulkWrite(ops, { ordered: false });
  await RushPisInterview.updateMany({ seasonId: season._id }, [{ $set: { publishedAt: now, publishedStartsAt: '$startsAt' } }]);
  await RushSeason.updateOne({ _id: season._id }, { $set: { 'pis.schedulePublishedAt': now } });
  await intake().Season.updateOne({ _id: 'current', seasonId: String(season._id) }, { $set: { 'pis.schedulePublishedAt': now } });
  forgetLive();
  const fresh = await reloadSeason(season);
  res.status(200).json({ error: false, data: { updated: ops.length, board: presentBoard(fresh, await loadContext(fresh)) } });
});

const reopenRushee = handle('Reopening availability', async (req, res) => {
  if (!isId(req.params.id)) throw httpError(404, 'Rushee not found.');
  const rushee = await Rushee.findOne({ _id: req.params.id, seasonId: req.season._id }).lean();
  if (!rushee) throw httpError(404, 'Rushee not found.');
  const interview = await RushPisInterview.findOne({ seasonId: req.season._id, rusheeId: rushee._id }).lean();
  if (interview?.status === 'completed') throw httpError(409, 'This rushee already finished their PIS.');
  const { matchedCount } = await intake().Registration.collection.updateOne(
    { _id: rushee.intakeId, seasonId: String(req.season._id) },
    { $set: { pisAssigned: null, pisReopenedAt: new Date() } }
  );
  if (!matchedCount) throw httpError(404, 'Rushee not found.');
  if (interview) await removeInterviews([interview._id]);
  await syncBooked(req.season);
  return respondBoard(req, res);
});

const eligibility = handle('Loading eligibility', async (req, res) => {
  const [rows, of] = await Promise.all([
    Rushee.find({ seasonId: req.season._id, anonCode: { $type: 'string' } }).select('anonCode').lean(),
    eligibilityOf(req.season),
  ]);
  res.status(200).json({ error: false, data: Object.fromEntries(rows.map((r) => [r.anonCode, of(r._id)])) });
});

module.exports = { getSettings, putSettings, questionBank, board, buildSchedule, placeRushee, patchInterview, removeInterview, publishSchedule, reopenRushee, eligibility };
