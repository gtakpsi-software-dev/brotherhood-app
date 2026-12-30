const crypto = require('crypto');
const mongoose = require('mongoose');
const { User } = require('../../models');
const { handle } = require('../../controllers/alumniEditController');
const RushSeason = require('../models/RushSeason');
const Rushee = require('../models/Rushee');
const { intake } = require('../intake');
const { can, permissionMap } = require('../permissions');
const { httpError, parse, createSeason: createSchema, updateSeason: updateSchema, bidCommittee: committeeSchema, bidcomCriteria: criteriaSchema, releases: releasesSchema } = require('../schemas');
const { presentSeason, presentSeasonSummary, presentPurgedSeason, publicSeason } = require('../present');
const { commentWindow } = require('../windows');
const { forgetLive, liveSeason } = require('../liveCache');
const { sortingOf } = require('../board');
const { nightKind } = require('../nights');
const { stagedSections } = require('../sections');

const DUPLICATE_KEY = 11000;
const LIVE_ELSEWHERE = 'Another rush season is live. Close it before publishing this one.';

const nightId = () => crypto.randomBytes(6).toString('base64url');
const toDate = (value) => (value ? new Date(value) : null);
const before = (a, b) => a && b && a.getTime() < b.getTime();

const duplicateTerm = (error, term, year) =>
  error.code === DUPLICATE_KEY && error.keyPattern?.term ? httpError(409, `${term} ${year} already has a rush season.`) : error;

const access = handle('Loading rush access', async (req, res) => {
  const season = await liveSeason();
  res.status(200).json({
    error: false,
    data: { canManage: can(req.user, 'rush.manage', season), permissions: permissionMap(req.user, season) },
  });
});

const listSeasons = handle('Loading rush seasons', async (req, res) => {
  const seasons = await RushSeason.find({}).sort({ year: -1, term: 1 }).lean();
  res.status(200).json({ error: false, data: seasons.map(presentSeasonSummary) });
});

const copiedSettings = (source) => ({
  timezone: source.timezone,
  nights: (source.nights || []).map((n) => ({
    id: nightId(),
    name: n.name,
    startsAt: null,
    endsAt: null,
    location: n.location || '',
    details: n.details || '',
    kind: nightKind(n),
    isOpenNight: nightKind(n) === 'open',
  })),
  form: source.form,
  pis: { ...source.pis, availabilityClosesAt: null, builtAt: null, schedulePublishedAt: null },
  contactEmail: source.contactEmail || '',
  ...(source.rubric?.categories?.length && { rubric: source.rubric }),
  ...(source.commentVisibility && { commentVisibility: source.commentVisibility }),
  ...(source.blindFields && { blindFields: source.blindFields }),
  ...(stagedSections(source) && { bidcomSections: stagedSections(source) }),
  ...(source.bidcomCriteria?.length && { bidcomCriteria: source.bidcomCriteria }),
  ...(source.sorting?.columns?.length && { sorting: source.sorting }),
  ...(source.voting && { voting: source.voting }),
});

const createSeason = handle('Creating rush season', async (req, res) => {
  const body = parse(createSchema, req.body);
  let copied = {};
  if (body.copyFrom) {
    const source = await RushSeason.findById(body.copyFrom).lean();
    if (!source || !can(req.user, 'rush.manage', source)) throw httpError(404, 'The season to copy was not found.');
    if (source.purgedAt) throw httpError(400, "That season's settings were deleted when it closed. Start from a blank season.");
    copied = copiedSettings(source);
  }
  try {
    const season = await RushSeason.create({
      ...copied,
      ...(body.timezone && { timezone: body.timezone }),
      name: body.name || `${body.term} ${body.year}`,
      term: body.term,
      year: body.year,
      createdBy: req.user.id,
    });
    res.status(201).json({ error: false, data: presentSeason(season.toObject()) });
  } catch (error) {
    throw duplicateTerm(error, body.term, body.year);
  }
});

const getSeason = handle('Loading rush season', async (req, res) => {
  const season = req.season;
  res.status(200).json({ error: false, data: season.purgedAt ? presentPurgedSeason(season) : presentSeason(season) });
});

const cleanMembers = async (ids) => {
  const unique = [...new Set(ids)];
  const found = await User.countDocuments({ _id: { $in: unique }, isActive: true, role: { $in: ['brother', 'admin'] } });
  if (found !== unique.length) throw httpError(400, 'Bid committee members must be active brothers or admins.');
  return unique.map((id) => new mongoose.Types.ObjectId(id));
};

const checkColumns = async (season, columns) => {
  const kept = new Set(columns.map((c) => c.key));
  const dropped = sortingOf(season).columns.filter((c) => !kept.has(c.key));
  for (const column of dropped) {
    const count = await Rushee.countDocuments({ seasonId: season._id, 'sort.column': column.key });
    if (count) throw httpError(409, `Move the ${count} ${count === 1 ? 'card' : 'cards'} out of ${column.label} before removing it.`);
  }
};

const keptOr = (value, previous) => (value === undefined ? previous ?? null : toDate(value));

const kindFor = (n, previous) => {
  if (n.kind) return n.kind;
  if (typeof n.isOpenNight === 'boolean') return n.isOpenNight ? 'open' : 'closed';
  return nightKind(previous || n);
};

const cleanNights = (nights, existing) => {
  const known = new Map(existing.map((n) => [n.id, n]));
  return nights.map((n) => {
    const previous = n.id ? known.get(n.id) : null;
    const kind = kindFor(n, previous);
    const night = {
      ...n,
      id: previous ? n.id : nightId(),
      startsAt: toDate(n.startsAt),
      endsAt: toDate(n.endsAt),
      commentOpensAt: keptOr(n.commentOpensAt, previous?.commentOpensAt),
      commentClosesAt: keptOr(n.commentClosesAt, previous?.commentClosesAt),
      releasedToBidcomAt: previous?.releasedToBidcomAt ?? null,
      kind,
      isOpenNight: kind === 'open',
    };
    if (night.startsAt && night.endsAt && !before(night.startsAt, night.endsAt)) {
      throw httpError(400, `${night.name} has to end after it starts.`);
    }
    const window = commentWindow(night);
    if (window.opensAt && window.closesAt && !before(window.opensAt, window.closesAt)) {
      throw httpError(400, `Comments for ${night.name} have to close after they open.`);
    }
    return night;
  });
};

const updateSeason = handle('Saving rush season', async (req, res) => {
  const season = req.season;
  const body = parse(updateSchema, req.body);
  if (!Object.keys(body).length) throw httpError(400, 'Nothing to change.');
  const set = {};
  ['name', 'term', 'year', 'timezone', 'contactEmail', 'rubric', 'commentVisibility', 'blindFields', 'bidcomSections'].forEach((key) => {
    if (body[key] !== undefined) set[key] = body[key];
  });
  if (body.registrationOpensAt !== undefined) set.registrationOpensAt = toDate(body.registrationOpensAt);
  if (body.registrationClosesAt !== undefined) set.registrationClosesAt = toDate(body.registrationClosesAt);
  const opens = set.registrationOpensAt === undefined ? season.registrationOpensAt : set.registrationOpensAt;
  const closes = set.registrationClosesAt === undefined ? season.registrationClosesAt : set.registrationClosesAt;
  if (opens && closes && !before(opens, closes)) throw httpError(400, 'Registration has to close after it opens.');
  if (body.nights) set.nights = cleanNights(body.nights, season.nights || []);
  if (body.form) Object.entries(body.form).forEach(([key, value]) => (set[`form.${key}`] = value));
  if (body.pis) Object.entries(body.pis).forEach(([key, value]) => (set[`pis.${key}`] = value));
  if (body.sorting) {
    if (body.sorting.columns) await checkColumns(season, body.sorting.columns);
    Object.entries(body.sorting).forEach(([key, value]) => (set[`sorting.${key}`] = value));
  }
  if (body.voting) Object.entries(body.voting).forEach(([key, value]) => (set[`voting.${key}`] = value));
  set.editedAt = new Date();
  try {
    const saved = await RushSeason.findByIdAndUpdate(season._id, { $set: set, ...(body.voting && { $inc: { voteVersion: 1 } }) }, { new: true, runValidators: true }).lean();
    forgetLive();
    res.status(200).json({ error: false, data: presentSeason(saved) });
  } catch (error) {
    throw duplicateTerm(error, set.term ?? season.term, set.year ?? season.year);
  }
});

const deleteSeason = handle('Deleting rush season', async (req, res) => {
  const season = req.season;
  if (season.status !== 'draft' || season.publishedAt) {
    throw httpError(409, 'Only a draft that was never published can be deleted here. Use Close season to delete a published season and its data.');
  }
  const { Slot } = intake();
  const seasonId = String(season._id);
  if (await Slot.exists({ seasonId, booked: { $gt: 0 } })) throw httpError(409, 'This season has booked PIS slots.');
  await Slot.deleteMany({ seasonId, booked: 0 });
  await RushSeason.deleteOne({ _id: season._id, status: 'draft', publishedAt: null });
  res.status(200).json({ error: false });
});

const publishProblems = (season) => {
  const problems = [];
  if (!season.registrationOpensAt || !season.registrationClosesAt) problems.push('Set when registration opens and closes.');
  (season.nights || []).forEach((n) => {
    if (!n.startsAt || !n.endsAt) problems.push(`Set a start and end for ${n.name}.`);
  });
  const form = season.form || {};
  ['majors', 'classYears', 'exposure'].forEach((key) => {
    if (!form[key]?.length) problems.push(`The ${key} list is empty.`);
  });
  return problems;
};

const liveElsewhere = async (season) => {
  const seasonId = String(season._id);
  if (await RushSeason.exists({ status: 'live', _id: { $ne: season._id } })) return true;
  const current = await intake().Season.findById('current').select('seasonId status').lean();
  return Boolean(current && current.status === 'open' && current.seasonId !== seasonId);
};

const markLive = async (season) => {
  try {
    await RushSeason.updateOne({ _id: season._id }, { $set: { status: 'live' } });
    forgetLive();
  } catch (error) {
    if (error.code === DUPLICATE_KEY) throw httpError(409, LIVE_ELSEWHERE);
    throw error;
  }
};

const publishSeason = handle('Publishing rush season', async (req, res) => {
  const season = req.season;
  const problems = publishProblems(season);
  if (problems.length) throw httpError(400, problems.join(' '));
  if (await liveElsewhere(season)) throw httpError(409, LIVE_ELSEWHERE);
  await markLive(season);
  const publishedAt = new Date();
  let doc;
  try {
    doc = await intake().Season.findOneAndUpdate(
      { _id: 'current' },
      { $set: publicSeason(season, publishedAt), $inc: { version: 1 } },
      { upsert: true, new: true, lean: true }
    );
  } catch (error) {
    await RushSeason.updateOne({ _id: season._id }, { $set: { status: season.status } });
    throw error;
  }
  const saved = await RushSeason.findByIdAndUpdate(
    season._id,
    { $set: { publishedVersion: doc.version, publishedAt } },
    { new: true }
  ).lean();
  res.status(200).json({ error: false, data: presentSeason(saved) });
});

const unpublishSeason = handle('Closing rush season', async (req, res) => {
  const season = req.season;
  if (season.status !== 'live') throw httpError(409, "This season isn't live.");
  await intake().Season.updateOne({ _id: 'current', seasonId: String(season._id) }, { $set: { status: 'closed' } });
  const saved = await RushSeason.findByIdAndUpdate(season._id, { $set: { status: 'closed' } }, { new: true }).lean();
  forgetLive();
  res.status(200).json({ error: false, data: presentSeason(saved) });
});

const updateBidCommittee = handle('Saving bid committee', async (req, res) => {
  const { members } = parse(committeeSchema, req.body);
  const bidCommittee = await cleanMembers(members);
  const saved = await RushSeason.findByIdAndUpdate(req.season._id, { $set: { bidCommittee } }, { new: true }).lean();
  forgetLive();
  res.status(200).json({ error: false, data: presentSeason(saved) });
});

const updateBidcomCriteria = handle('Saving cloud criteria', async (req, res) => {
  const { criteria } = parse(criteriaSchema, req.body);
  const saved = await RushSeason.findByIdAndUpdate(req.season._id, { $set: { bidcomCriteria: criteria } }, { new: true }).lean();
  forgetLive();
  res.status(200).json({ error: false, data: presentSeason(saved) });
});

const releaseNight = (released) =>
  handle(released ? 'Releasing comments' : 'Unreleasing comments', async (req, res) => {
    const night = (req.season.nights || []).find((n) => n.id === req.params.nightId);
    if (night && nightKind(night) === 'event') throw httpError(400, 'Events have no comments to release.');
    const saved = await RushSeason.findOneAndUpdate(
      { _id: req.season._id, 'nights.id': req.params.nightId },
      { $set: { 'nights.$.releasedToBidcomAt': released ? new Date() : null } },
      { new: true }
    ).lean();
    if (!saved) throw httpError(404, 'Night not found.');
    forgetLive();
    res.status(200).json({ error: false, data: presentSeason(saved) });
  });

const updateReleases = handle('Changing what brothers see', async (req, res) => {
  const body = parse(releasesSchema, req.body);
  const now = new Date();
  const set = Object.fromEntries(Object.entries(body).map(([key, on]) => [`releases.${key}`, on ? now : null]));
  const saved = await RushSeason.findByIdAndUpdate(req.season._id, { $set: set, $inc: { boardVersion: 1, bidcomVersion: 1, voteVersion: 1 } }, { new: true }).lean();
  forgetLive();
  res.status(200).json({ error: false, data: presentSeason(saved) });
});

module.exports = {
  access,
  updateReleases,
  updateBidCommittee,
  updateBidcomCriteria,
  releaseNight: releaseNight(true),
  unreleaseNight: releaseNight(false),
  listSeasons,
  createSeason,
  getSeason,
  updateSeason,
  deleteSeason,
  publishSeason,
  unpublishSeason,
};
