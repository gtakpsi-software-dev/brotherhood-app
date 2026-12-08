const mongoose = require('mongoose');
const { User } = require('../../models');
const { handle } = require('../../controllers/alumniEditController');
const RushSeason = require('../models/RushSeason');
const RushBallot = require('../models/RushBallot');
const RushVote = require('../models/RushVote');
const RushBidcomReview = require('../models/RushBidcomReview');
const Rushee = require('../models/Rushee');
const { httpError, parse } = require('../schemas');
const { floor: floorSchema, rushee: rusheeSchema, ballot: ballotSchema, timer: timerSchema } = require('../voteSchemas');
const { findRushee, findByCode, loadBoard, namesFor } = require('../roster');
const { BROTHER_FIELDS } = require('../present');
const { sortingOf, lastRank, bumpBoard } = require('../board');
const { rankBetween, compareRank } = require('../ranks');
const { sectionsOf } = require('../blind');
const { COLUMNS, QUEUE, BID_COLUMNS, MIDTERM, votingOf, tally, bidMotion, inCloudMotion, choices, timerFor, nextTimer } = require('../voting');
const { bumpVote, promote, presentBallot, presentFloor } = require('../voteState');

const DUPLICATE_KEY = 11000;
const DRAIN_TRIES = 60;
const DRAIN_WAIT_MS = 50;
const LOG_MAX = 200;
const BUSY = 'Finish the current vote first.';
const REVEALED = 'The reveal has started, so bid motions are over.';
const TIMER_REFUSED = { start: 'The timer has already started.', pause: "The timer isn't running.", resume: "The timer isn't paused." };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const userIdOf = (req) => new mongoose.Types.ObjectId(req.user.id);

const columnOf = (rushee) => rushee.sort?.column || null;

const requireColumn = (season, key) => {
  if (!sortingOf(season).columns.some((c) => c.key === key)) throw httpError(409, `The sorting board has no ${key} column.`);
};

const moveTo = async (season, rusheeId, column, userId) => {
  requireColumn(season, column);
  const now = new Date();
  const rank = rankBetween(await lastRank(season, column), null);
  await Rushee.updateOne(
    { _id: rusheeId, seasonId: season._id },
    {
      $set: { 'sort.column': column, 'sort.rank': rank, 'sort.movedBy': userId, 'sort.movedAt': now, 'sort.updatedBy': userId, 'sort.updatedAt': now },
      $inc: { 'sort.version': 1 },
    }
  );
  await bumpBoard(season._id);
};

const loadRushee = async (season, rusheeId) => {
  const found = await findRushee(season, rusheeId, BROTHER_FIELDS);
  if (!found) throw httpError(404, 'Rushee not found.');
  return found;
};

const respond = async (res, cache, seasonId, status = 200, extra = {}) => {
  cache.forget(seasonId);
  const state = await cache.get(seasonId);
  res.status(status).json({ error: false, data: { ...state, now: new Date(), canRun: true, ...extra } });
};

const subjectFor = async (season, body) => {
  if (body.kind === 'bid') {
    const { rushee, registration } = await loadRushee(season, body.rusheeId);
    if (!BID_COLUMNS.includes(columnOf(rushee))) throw httpError(409, 'Bid motions are for rushees in Mid cloud or Out cloud.');
    return { subject: { type: 'rushee', rusheeId: rushee._id }, ...bidMotion(registration) };
  }
  if (body.kind === 'inCloud') {
    const inCloud = await Rushee.find({ seasonId: season._id, 'sort.column': COLUMNS.IN }).select('_id').lean();
    if (!inCloud.length) throw httpError(409, 'Nobody is in the In cloud.');
    return { subject: { type: 'group', rusheeIds: inCloud.map((r) => r._id) }, ...inCloudMotion(inCloud.length) };
  }
  if (body.kind === 'custom') return { subject: { type: 'none' }, motionText: body.motionText, choices: choices('Yes', 'No') };
  return midtermSubject(body);
};

const midtermSubject = async (body) => {
  const pledge = await User.findOne({ _id: body.userId, role: 'pledge', isActive: true }).select('firstName lastName').lean();
  if (!pledge) throw httpError(404, 'Pledge not found.');
  const template = MIDTERM[body.motion];
  if (body.motion === 'extendPip' && !body.stipulations) throw httpError(400, 'Write the stipulations.');
  if (body.parentBallotId) {
    const parent = await RushBallot.findOne({ _id: body.parentBallotId, kind: 'midterm' }).lean();
    if (!parent || String(parent.subject.userId) !== String(pledge._id)) throw httpError(404, 'The earlier motion was not found.');
    if (parent.status !== 'closed' || !parent.result?.passed) throw httpError(409, "The earlier motion hasn't passed.");
  }
  const name = `${pledge.firstName} ${pledge.lastName}`;
  return {
    subject: { type: 'pledge', userId: pledge._id },
    motion: body.motion,
    motionText: template.text(name, body.stipulations),
    choices: template.choices(pledge.firstName),
    defaultThreshold: template.threshold,
  };
};

const thresholdFor = (body, voting, defaultThreshold) => {
  if (body.kind === 'bid') return voting.bidThreshold;
  if (body.kind === 'inCloud') return voting.inCloudThreshold;
  return body.threshold || defaultThreshold || { num: 1, den: 2, strict: true };
};

const minutesFor = (body, voting) => {
  if (body.kind === 'bid') return voting.discussionMinutes;
  if (body.kind === 'inCloud') return 0;
  return body.discussionMinutes;
};

const drain = async (ballotId) => {
  for (let i = 0; i < DRAIN_TRIES; i += 1) {
    const ballot = await RushBallot.findById(ballotId).select('pending').lean();
    if (!ballot || (ballot.pending || 0) <= 0) return;
    await sleep(DRAIN_WAIT_MS);
  }
};

const counted = async (ballot) => {
  const rows = await RushVote.aggregate([{ $match: { ballotId: ballot._id } }, { $group: { _id: '$choice', n: { $sum: 1 } } }]);
  return tally(Object.fromEntries(rows.map((r) => [r._id, r.n])), ballot.threshold);
};

const seal = async (season, ballot, userId) => {
  await drain(ballot._id);
  const result = await counted(ballot);
  await RushBallot.updateOne({ _id: ballot._id }, { $set: { result } });
  await RushVote.updateMany({ ballotId: ballot._id }, { $unset: { voterId: 1, at: 1 } });
  if (ballot.kind === 'bid') await moveTo(season, ballot.subject.rusheeId, COLUMNS.VOTED, userId);
  await RushSeason.updateOne({ _id: season._id, currentBallotId: ballot._id }, { $set: { currentBallotId: null } });
  await bumpVote(season._id, { $set: { lastBallotId: ballot._id, ...(ballot.kind === 'bid' && { floorRusheeId: null }) } });
  return { ...ballot, result };
};

const queueCard = ({ rushee, registration }) => ({ ...presentFloor({ rushee, registration }), rank: rushee.sort?.rank || '' });

const createRunHandlers = (cache) => {
  const queue = handle('Loading the queue', async (req, res) => {
    const season = req.season;
    const rows = await loadBoard(season);
    const cards = rows.map(queueCard).sort(compareRank);
    const columns = sortingOf(season).columns;
    const log = (season.voteLog || []).slice(-10).reverse();
    const names = await namesFor(log.map((l) => l.by));
    const byId = new Map(cards.map((c) => [c.id, c]));
    res.status(200).json({
      error: false,
      data: {
        boardVersion: season.boardVersion || 0,
        columns: QUEUE.map((key) => ({ key, label: columns.find((c) => c.key === key)?.label || key, cards: cards.filter((c) => c.column === key) })),
        counts: Object.fromEntries(columns.map((c) => [c.key, cards.filter((card) => card.column === c.key).length])),
        log: log.map((l) => ({
          type: l.type,
          at: l.at,
          by: names.get(String(l.by)) || 'A brother',
          rushee: byId.has(String(l.rusheeId)) ? `${byId.get(String(l.rusheeId)).firstName} ${byId.get(String(l.rusheeId)).lastName}` : null,
        })),
      },
    });
  });

  const setFloor = handle('Putting a rushee on the floor', async (req, res) => {
    const body = parse(floorSchema, req.body);
    const season = req.season;
    if (season.revealStartedAt) throw httpError(409, REVEALED);
    const found = body.code ? await findByCode(season, body.code) : await findRushee(season, body.rusheeId, BROTHER_FIELDS);
    if (!found) throw httpError(404, 'Rushee not found.');
    if (!QUEUE.includes(columnOf(found.rushee))) throw httpError(409, 'Only rushees in the In, Mid or Out cloud can go on the floor.');
    const saved = await RushSeason.findOneAndUpdate(
      { _id: season._id, currentBallotId: null },
      { $set: { floorRusheeId: found.rushee._id, lastBallotId: null }, $inc: { voteVersion: 1 } },
      { new: true }
    ).lean();
    if (!saved) throw httpError(409, BUSY);
    await respond(res, cache, season._id);
  });

  const mid = handle('Moving to Mid cloud', async (req, res) => {
    const { rusheeId } = parse(rusheeSchema, req.body);
    const season = req.season;
    if (season.revealStartedAt) throw httpError(409, REVEALED);
    const { rushee } = await loadRushee(season, rusheeId);
    if (columnOf(rushee) !== COLUMNS.IN) throw httpError(409, 'Only In cloud rushees can be moved to Mid.');
    const userId = userIdOf(req);
    await moveTo(season, rushee._id, COLUMNS.MID, userId);
    const onFloor = String(season.floorRusheeId) === String(rushee._id);
    await bumpVote(season._id, {
      ...(onFloor && { $set: { floorRusheeId: null } }),
      $push: { voteLog: { $each: [{ type: 'mid', rusheeId: rushee._id, by: userId, at: new Date() }], $slice: -LOG_MAX } },
    });
    await respond(res, cache, season._id);
  });

  const skip = handle('Skipping', async (req, res) => {
    const season = req.season;
    const fresh = await RushSeason.findById(season._id).lean();
    if (fresh.currentBallotId) {
      const removed = await RushBallot.findOneAndDelete({ _id: fresh.currentBallotId, status: 'discussion' }).lean();
      if (!removed) throw httpError(409, 'Voting is open. Close the vote first.');
    }
    const saved = await bumpVote(season._id, {
      $set: { floorRusheeId: null, lastBallotId: null, currentBallotId: null },
      ...(fresh.floorRusheeId && {
        $push: { voteLog: { $each: [{ type: 'skip', rusheeId: fresh.floorRusheeId, by: userIdOf(req), at: new Date() }], $slice: -LOG_MAX } },
      }),
    });
    if (!saved) throw httpError(404, 'Season not found.');
    await respond(res, cache, season._id);
  });

  const createBallot = handle('Starting the vote', async (req, res) => {
    const body = parse(ballotSchema, req.body);
    const season = await RushSeason.findById(req.season._id).lean();
    if (season.currentBallotId) throw httpError(409, BUSY);
    if (body.kind === 'bid' && season.revealStartedAt) throw httpError(409, REVEALED);
    const voting = votingOf(season);
    const { defaultThreshold, ...motion } = await subjectFor(season, body);
    let ballot;
    try {
      ballot = await RushBallot.create({
        seasonId: season._id,
        kind: body.kind,
        ...motion,
        stipulations: body.stipulations || '',
        threshold: { ...thresholdFor(body, voting, defaultThreshold), of: 'cast' },
        parentBallotId: body.parentBallotId || null,
        allowChange: voting.allowChangeWhileOpen,
        sealed: body.kind === 'midterm' ? false : voting.sealedResults,
        status: 'discussion',
        timer: timerFor(minutesFor(body, voting)),
      });
    } catch (error) {
      if (error.code === DUPLICATE_KEY) throw httpError(409, 'The In cloud has already been voted on.');
      throw error;
    }
    const floor = body.kind === 'bid' ? { floorRusheeId: motion.subject.rusheeId } : {};
    const claimed = await RushSeason.findOneAndUpdate(
      { _id: season._id, currentBallotId: null },
      { $set: { currentBallotId: ballot._id, lastBallotId: null, ...floor }, $inc: { voteVersion: 1 } },
      { new: true }
    ).lean();
    if (!claimed) {
      await RushBallot.deleteOne({ _id: ballot._id });
      throw httpError(409, BUSY);
    }
    await respond(res, cache, season._id, 201);
  });

  const ballotFor = async (req) => {
    if (!mongoose.isObjectIdOrHexString(req.params.ballotId)) throw httpError(404, 'Vote not found.');
    const ballot = await RushBallot.findOne({ _id: req.params.ballotId, seasonId: req.season._id }).lean();
    if (!ballot) throw httpError(404, 'Vote not found.');
    return ballot;
  };

  const openBallot = handle('Opening the vote', async (req, res) => {
    const ballot = await ballotFor(req);
    if (ballot.status !== 'discussion') throw httpError(409, ballot.status === 'open' ? 'Voting is already open.' : 'This vote is closed.');
    await promote(ballot._id, userIdOf(req));
    await respond(res, cache, req.season._id);
  });

  const timer = handle('Updating the timer', async (req, res) => {
    const body = parse(timerSchema, req.body);
    const ballot = await ballotFor(req);
    if (ballot.status !== 'discussion') throw httpError(409, 'The timer is only for discussion.');
    const current = ballot.timer || timerFor(0);
    const next = nextTimer(current, body, new Date());
    if (!next) throw httpError(409, TIMER_REFUSED[body.action]);
    const saved = await RushBallot.findOneAndUpdate(
      {
        _id: ballot._id,
        status: 'discussion',
        'timer.remainingMs': current.remainingMs,
        'timer.runningSince': current.runningSince || null,
        'timer.paused': Boolean(current.paused),
      },
      { $set: { timer: next } },
      { new: true }
    ).lean();
    if (!saved) throw httpError(409, 'The timer just changed. Try again.');
    await bumpVote(req.season._id);
    await respond(res, cache, req.season._id);
  });

  const present = handle('Loading the presenter view', async (req, res) => {
    const season = await RushSeason.findById(req.season._id).select('floorRusheeId bidcomSections').lean();
    const review = season.floorRusheeId ? await RushBidcomReview.findOne({ seasonId: season._id, rusheeId: season.floorRusheeId }).select('sections').lean() : null;
    const sections = review
      ? sectionsOf(season)
          .map((s) => ({ key: s.key, label: s.label, value: review.sections?.[s.key]?.value || '' }))
          .filter((s) => s.value.trim())
      : [];
    res.status(200).json({ error: false, data: { floorId: season.floorRusheeId ? String(season.floorRusheeId) : null, sections } });
  });

  const closeBallot = handle('Closing the vote', async (req, res) => {
    const found = await ballotFor(req);
    if (found.status === 'discussion') throw httpError(409, 'Open the vote before closing it.');
    if (found.status === 'closed' && found.result) throw httpError(409, 'This vote is already closed.');
    const ballot =
      found.status === 'closed'
        ? found
        : await RushBallot.findOneAndUpdate(
            { _id: found._id, status: 'open' },
            { $set: { status: 'closed', closedAt: new Date(), closedBy: userIdOf(req) } },
            { new: true }
          ).lean();
    if (!ballot) throw httpError(409, 'This vote is already closed.');
    const season = await RushSeason.findById(req.season._id).lean();
    const sealed = await seal(season, ballot, userIdOf(req));
    await respond(res, cache, season._id, 200, { closed: await presentBallot(season, sealed) });
  });

  return { queue, setFloor, mid, skip, createBallot, openBallot, closeBallot, timer, present };
};

module.exports = { createRunHandlers, moveTo };
