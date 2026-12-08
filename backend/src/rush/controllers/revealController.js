const { handle } = require('../../controllers/alumniEditController');
const RushSeason = require('../models/RushSeason');
const RushBallot = require('../models/RushBallot');
const Rushee = require('../models/Rushee');
const { httpError } = require('../schemas');
const { withRegistrations } = require('../roster');
const { BROTHER_FIELDS } = require('../present');
const { COLUMNS } = require('../voting');
const { bumpVote } = require('../voteState');

const SEALED = 'Results are sealed until the reveal starts.';

const person = (entry, id) =>
  entry
    ? { id: String(entry.rushee._id), firstName: entry.registration.firstName || '', lastName: entry.registration.lastName || '', hasPhoto: Boolean(entry.registration.photo?.fileId) }
    : { id: String(id), firstName: 'Unknown', lastName: 'rushee', hasPhoto: false };

const outcomeOf = (ballot) => (ballot.status === 'closed' && ballot.result ? Boolean(ballot.result.passed) : null);

const loadReveal = async (season) => {
  const ballots = await RushBallot.find({ seasonId: season._id, kind: { $in: ['bid', 'inCloud'] } }).sort({ closedAt: 1, createdAt: 1 }).lean();
  const bids = ballots.filter((b) => b.kind === 'bid' && b.status === 'closed');
  const group = ballots.find((b) => b.kind === 'inCloud') || null;
  const inCloudNow = group ? [] : await Rushee.find({ seasonId: season._id, 'sort.column': COLUMNS.IN }).select('_id').lean();
  const groupIds = group ? group.subject.rusheeIds || [] : inCloudNow.map((r) => r._id);
  const people = await withRegistrations(season, [...bids.map((b) => b.subject.rusheeId), ...groupIds], BROTHER_FIELDS);
  const who = (id) => person(people.get(String(id)), id);
  const results = bids.map((b) => ({ ballotId: String(b._id), rushee: who(b.subject.rusheeId), closedAt: b.closedAt, passed: outcomeOf(b) }));
  const groupPassed = group ? outcomeOf(group) : null;
  const members = groupIds.map(who);
  const bidList = [
    ...results.filter((r) => r.passed).map((r) => ({ ...r.rushee, via: 'bid' })),
    ...(groupPassed ? members.map((m) => ({ ...m, via: 'inCloud' })) : []),
  ];
  return {
    startedAt: season.revealStartedAt,
    finalizedAt: season.votingFinalizedAt || null,
    results,
    inCloud: {
      ballotId: group ? String(group._id) : null,
      status: group ? group.status : 'none',
      passed: groupPassed,
      rushees: members,
    },
    bids: bidList,
  };
};

const createRevealHandlers = (cache) => {
  const freshSeason = (req) => RushSeason.findById(req.season._id).lean();

  const reveal = handle('Loading results', async (req, res) => {
    const season = await freshSeason(req);
    if (!season.revealStartedAt) throw httpError(409, SEALED);
    res.status(200).json({ error: false, data: await loadReveal(season) });
  });

  const startReveal = handle('Starting the reveal', async (req, res) => {
    const season = await freshSeason(req);
    if (season.currentBallotId) throw httpError(409, 'Finish the current vote first.');
    const now = new Date();
    if (!season.revealStartedAt) {
      await RushBallot.updateMany({ seasonId: season._id, status: 'closed', revealedAt: null }, { $set: { revealedAt: now } });
      await bumpVote(season._id, { $set: { revealStartedAt: now, floorRusheeId: null, lastBallotId: null } });
      cache.forget(season._id);
    }
    res.status(200).json({ error: false, data: await loadReveal(await freshSeason(req)) });
  });

  const finalize = handle('Saving outcomes', async (req, res) => {
    const season = await freshSeason(req);
    if (!season.revealStartedAt) throw httpError(409, SEALED);
    if (season.currentBallotId) throw httpError(409, 'Finish the current vote first.');
    const current = await loadReveal(season);
    if (current.inCloud.status === 'none' && current.inCloud.rushees.length) throw httpError(409, 'Vote on the In cloud first.');
    const now = new Date();
    const bidIds = current.bids.map((b) => b.id);
    await Rushee.updateMany({ seasonId: season._id, _id: { $in: bidIds } }, { $set: { outcome: 'bid', outcomeAt: now } });
    await Rushee.updateMany({ seasonId: season._id, _id: { $nin: bidIds } }, { $set: { outcome: 'none', outcomeAt: now } });
    await bumpVote(season._id, { $set: { votingFinalizedAt: now } });
    cache.forget(season._id);
    res.status(200).json({ error: false, data: await loadReveal(await freshSeason(req)) });
  });

  return { reveal, startReveal, finalize };
};

module.exports = { createRevealHandlers };
