const { handle } = require('../../controllers/alumniEditController');
const RushSeason = require('../models/RushSeason');
const Rushee = require('../models/Rushee');
const RushAudit = require('../models/RushAudit');
const RushBidcomReview = require('../models/RushBidcomReview');
const { intake } = require('../intake');
const { httpError, parse, inviteMark, namesQuery } = require('../schemas');
const { loadBoard, findByCode, namesFor } = require('../roster');
const { sortingOf } = require('../board');
const { presentBlind, revealFor } = require('../blind');
const { closedNightOf } = require('../nights');
const { forgetLive } = require('../liveCache');
const { INVITE_STAGES, nightSnapshot, desiredInvite, inviteOutdated, outColumn, presentInvites, markers } = require('../invites');

const stageOf = (req) => {
  if (!INVITE_STAGES.includes(req.params.stage)) throw httpError(404, 'Unknown invite.');
  return req.params.stage;
};

const columnOf = (season, rushee) => {
  const columns = sortingOf(season).columns;
  return columns.some((c) => c.key === rushee.sort?.column) ? rushee.sort.column : columns[0].key;
};

const publishedFor = async (season, intakeIds) => {
  const rows = await intake()
    .Registration.find({ seasonId: String(season._id), ...(intakeIds && { _id: { $in: intakeIds } }) })
    .select('invites')
    .lean();
  return new Map(rows.map((r) => [String(r._id), r.invites || null]));
};

const audit = (season, req, action, extra) => RushAudit.create({ seasonId: season._id, actorId: req.user.id, action, at: new Date(), ...extra });

const touchReviews = (season, rusheeIds) =>
  rusheeIds.length ? RushBidcomReview.updateMany({ seasonId: season._id, rusheeId: { $in: rusheeIds } }, { $inc: { rev: 1 } }) : null;

const buildList = async (req, season) => {
  const reveal = revealFor(req);
  const rows = await loadBoard(season);
  const published = await publishedFor(season);
  const names = await namesFor(markers(rows.map((r) => r.rushee)));
  const rushees = rows.map(({ rushee, registration }) => ({
    ...presentBlind(season, rushee, registration, { reveal }),
    column: columnOf(season, rushee),
    invites: presentInvites(season, rushee, published.get(String(registration._id)), names),
  }));
  const out = outColumn(season);
  const stage = (key) => ({
    publishedAt: season.invitesPublishedAt?.[key] || null,
    invited: rushees.filter((r) => r.invites[key].invited).length,
    notInvited: rushees.filter((r) => r.invites[key].marked && !r.invites[key].invited).length,
    undecided: rushees.filter((r) => !r.invites[key].marked).length,
    published: rushees.filter((r) => r.invites[key].published).length,
    pending: rushees.filter((r) => r.invites[key].pending).length,
  });
  return {
    stages: { pis: stage('pis'), closedNight: { ...stage('closedNight'), night: nightSnapshot(closedNightOf(season)) } },
    columns: sortingOf(season).columns.map((c) => ({ key: c.key, label: c.label })),
    outColumn: out?.key || null,
    revealed: reveal,
    canReveal: req.permissions.has('rush.bidcom.manage'),
    canMark: req.permissions.has('rush.bidcom.write'),
    canPublish: req.permissions.has('rush.bidcom.manage'),
    canCopyEmails: req.permissions.has('rush.pii'),
    rushees,
  };
};

const list = handle('Loading invites', async (req, res) => {
  parse(namesQuery, req.query);
  res.status(200).json({ error: false, data: await buildList(req, req.season) });
});

const mark = handle('Saving invite', async (req, res) => {
  const stage = stageOf(req);
  const body = parse(inviteMark, req.body);
  const season = req.season;
  const found = await findByCode(season, req.params.code, 'invites');
  if (!found) throw httpError(404, 'Rushee not found.');
  const { rushee, registration } = found;
  const previous = rushee.invites?.[stage];
  const next = { invited: body.invited, reason: body.reason ?? previous?.reason ?? '', by: req.user.id, at: new Date() };
  const saved = await Rushee.findOneAndUpdate({ _id: rushee._id }, { $set: { [`invites.${stage}`]: next } }, { new: true }).lean();
  await touchReviews(season, [rushee._id]);
  if (Boolean(previous?.invited) !== body.invited) {
    await audit(season, req, body.invited ? 'invite.mark' : 'invite.unmark', { stage, rusheeIds: [rushee._id] });
  }
  const names = await namesFor(markers([saved]));
  res.status(200).json({ error: false, data: { code: rushee.anonCode, invites: presentInvites(season, saved, registration.invites, names) } });
});

const fill = handle('Filling invites', async (req, res) => {
  const stage = stageOf(req);
  const season = req.season;
  const out = outColumn(season);
  if (!out) throw httpError(409, 'The sorting board has no Out cloud column.');
  const rows = await loadBoard(season);
  const ids = rows
    .map(({ rushee }) => rushee)
    .filter((r) => columnOf(season, r) !== out.key && !r.invites?.[stage]?.invited)
    .map((r) => r._id);
  if (ids.length) {
    const now = new Date();
    await Rushee.updateMany(
      { _id: { $in: ids }, seasonId: season._id },
      { $set: { [`invites.${stage}.invited`]: true, [`invites.${stage}.by`]: req.user.id, [`invites.${stage}.at`]: now } }
    );
    await audit(season, req, 'invite.fill', { stage, rusheeIds: ids, count: ids.length });
    await touchReviews(season, ids);
  }
  res.status(200).json({ error: false, data: { added: ids.length, list: await buildList(req, season) } });
});

const publish = handle('Publishing invites', async (req, res) => {
  const stage = stageOf(req);
  const season = req.season;
  if (stage === 'closedNight') {
    const night = closedNightOf(season);
    if (!night) throw httpError(409, 'Add a closed night to the season first.');
    if (!night.startsAt || !night.endsAt) throw httpError(409, `Set a start and end for ${night.name} first.`);
  }
  const seasonId = String(season._id);
  const now = new Date();
  const [registrations, rushees] = await Promise.all([
    intake().Registration.find({ seasonId }).select('invites').lean(),
    Rushee.find({ seasonId: season._id }).select('intakeId invites').lean(),
  ]);
  const byIntake = new Map(rushees.map((r) => [String(r.intakeId), r]));
  const changed = [];
  const ops = [];
  for (const reg of registrations) {
    const rushee = byIntake.get(String(reg._id));
    const current = reg.invites?.[stage] || null;
    const desired = desiredInvite(stage, season, Boolean(rushee?.invites?.[stage]?.invited), now);
    if (!inviteOutdated(stage, current, desired)) continue;
    const update = desired ? { $set: { [`invites.${stage}`]: desired } } : { $unset: { [`invites.${stage}`]: '' } };
    ops.push({ updateOne: { filter: { _id: reg._id, seasonId }, update } });
    if (rushee) changed.push(rushee._id);
  }
  const { Registration } = intake();
  if (ops.length) {
    await Registration.collection.bulkWrite(ops, { ordered: false });
    await Registration.collection.updateMany({ seasonId, invites: {} }, { $unset: { invites: '' } });
  }
  const saved = await RushSeason.findByIdAndUpdate(season._id, { $set: { [`invitesPublishedAt.${stage}`]: now } }, { new: true }).lean();
  forgetLive();
  await touchReviews(season, changed);
  await audit(season, req, 'invite.publish', { stage, rusheeIds: changed, count: ops.length });
  res.status(200).json({ error: false, data: { updated: ops.length, list: await buildList(req, saved) } });
});

const emails = handle('Loading invitee emails', async (req, res) => {
  const stage = stageOf(req);
  const registrations = await intake()
    .Registration.find({ seasonId: String(req.season._id), [`invites.${stage}`]: { $exists: true } })
    .select('email')
    .lean();
  const list = [...new Set(registrations.map((r) => String(r.email || '').trim().toLowerCase()).filter(Boolean))].sort();
  await audit(req.season, req, 'invite.emails', { stage, count: list.length });
  res.set('Cache-Control', 'no-store');
  res.status(200).json({ error: false, data: { stage, count: list.length, emails: list } });
});

module.exports = { list, mark, fill, publish, emails };
