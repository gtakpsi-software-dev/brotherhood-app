const { handle } = require('../../controllers/alumniEditController');
const RushSeason = require('../models/RushSeason');
const RushBallot = require('../models/RushBallot');
const Rushee = require('../models/Rushee');
const { httpError, parse } = require('../schemas');
const { revealCursor: cursorSchema } = require('../voteSchemas');
const { bumpVote } = require('../voteState');
const { STEP_KINDS, countedBallots, stepKind, cursorOf, inCloudSettled, loadReveal } = require('../reveal');

const SEALED = 'Results are sealed until the reveal starts.';

const SHOW_REFUSED = {
  noInCloud: 'Nobody is in the In cloud.',
  inCloudOpen: 'Close the In cloud vote first.',
  pledgeClass: 'Finish the In cloud vote first.',
};

const showRefusal = (counted, kind) => {
  if (kind === STEP_KINDS.IN_CLOUD) {
    if (!counted.group && !counted.groupIds.length) return SHOW_REFUSED.noInCloud;
    if (!inCloudSettled(counted)) return SHOW_REFUSED.inCloudOpen;
  }
  if (kind === STEP_KINDS.PLEDGE_CLASS && !inCloudSettled(counted)) return SHOW_REFUSED.pledgeClass;
  return null;
};

const cursorFilter = (saved) => (saved ? { 'reveal.step': saved.step ?? 0, 'reveal.shown': Boolean(saved.shown) } : { reveal: null });

const nextCursor = (body, { step, shown, total }) => {
  if (body.action === 'next') {
    if (step >= total - 1) throw httpError(409, 'This is the last step.');
    return { step: step + 1, shown: false };
  }
  if (body.action === 'back') {
    if (step <= 0) throw httpError(409, 'This is the first step.');
    return { step: step - 1, shown: false };
  }
  if (body.action === 'jump') {
    if (body.step >= total) throw httpError(400, `There are only ${total} steps.`);
    return body.step === step ? { step, shown } : { step: body.step, shown: false };
  }
  return { step, shown: true };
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
      await bumpVote(season._id, { $set: { revealStartedAt: now, reveal: { step: 0, shown: false }, floorRusheeId: null, lastBallotId: null } });
      cache.forget(season._id);
    }
    res.status(200).json({ error: false, data: await loadReveal(await freshSeason(req)) });
  });

  const moveCursor = handle('Moving the reveal', async (req, res) => {
    const body = parse(cursorSchema, req.body);
    const season = await freshSeason(req);
    if (!season.revealStartedAt) throw httpError(409, SEALED);
    const counted = await countedBallots(season);
    const current = cursorOf(season, counted);
    const next = nextCursor(body, current);
    if (body.action === 'show') {
      if (current.shown) throw httpError(409, 'This result is already showing.');
      const refusal = showRefusal(counted, stepKind(counted, current.step));
      if (refusal) throw httpError(409, refusal);
    }
    const saved = await RushSeason.findOneAndUpdate(
      { _id: season._id, ...cursorFilter(season.reveal) },
      { $set: { reveal: next }, $inc: { voteVersion: 1 } },
      { new: true }
    ).lean();
    if (!saved) throw httpError(409, 'The reveal just moved. Try again.');
    cache.forget(season._id);
    res.status(200).json({ error: false, data: await loadReveal(saved) });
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

  return { reveal, startReveal, moveCursor, finalize };
};

module.exports = { createRevealHandlers };
