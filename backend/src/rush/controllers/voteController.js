const mongoose = require('mongoose');
const { handle } = require('../../controllers/alumniEditController');
const RushBallot = require('../models/RushBallot');
const RushVote = require('../models/RushVote');
const { httpError, parse, sinceQuery } = require('../schemas');
const { cast: castSchema } = require('../voteSchemas');
const { VOTER_ROLES } = require('../voting');
const { bumpVote, forBrothers } = require('../voteState');

const DUPLICATE_KEY = 11000;

const canVote = (req) => VOTER_ROLES.includes(req.user.role) && req.permissions.has('rush.view');

const myVote = async (state, userId) => {
  if (state.ballot?.status !== 'open') return null;
  const vote = await RushVote.findOne({ ballotId: state.ballot.id, voterId: userId }).select('choice').lean();
  return vote?.choice || null;
};

const write = async (ballot, voterId, choice) => {
  const filter = { ballotId: ballot._id, voterId };
  const at = new Date();
  if (!ballot.allowChange) {
    try {
      await RushVote.create({ ...filter, choice, at });
      return true;
    } catch (error) {
      if (error.code === DUPLICATE_KEY) throw httpError(409, 'You already voted.');
      throw error;
    }
  }
  try {
    const before = await RushVote.findOneAndUpdate(filter, { $set: { choice, at } }, { upsert: true, new: false }).lean();
    return !before;
  } catch (error) {
    if (error.code !== DUPLICATE_KEY) throw error;
    await RushVote.updateOne(filter, { $set: { choice, at } });
    return false;
  }
};

const createVoteHandlers = (cache) => {
  const state = handle('Loading the vote', async (req, res) => {
    const { since } = parse(sinceQuery, req.query);
    const shared = await cache.get(req.season._id);
    if (!shared) throw httpError(404, "Rush isn't live right now.");
    const now = new Date();
    if (since !== undefined && since === shared.version) {
      return res.status(200).json({ error: false, data: { unchanged: true, version: shared.version, now } });
    }
    const voter = canVote(req);
    const runner = req.permissions.has('rush.vote.run');
    res.status(200).json({
      error: false,
      data: {
        ...(runner ? shared : forBrothers(shared)),
        now,
        canVote: voter,
        canRun: runner,
        myVote: voter ? await myVote(shared, req.user.id) : null,
      },
    });
  });

  const castVote = handle('Saving your vote', async (req, res) => {
    if (!canVote(req)) throw httpError(403, 'Only brothers can vote.');
    const body = parse(castSchema, req.body);
    const ballot = await RushBallot.findOne({ _id: body.ballotId, seasonId: req.season._id }).lean();
    if (!ballot) throw httpError(404, 'Vote not found.');
    if (ballot.status === 'discussion') throw httpError(409, "Voting hasn't opened yet.");
    if (ballot.status === 'closed') throw httpError(409, 'This vote is closed.');
    if (!ballot.choices.some((c) => c.key === body.choice)) throw httpError(400, 'Pick one of the choices.');
    const gate = await RushBallot.findOneAndUpdate({ _id: ballot._id, status: 'open' }, { $inc: { pending: 1 } }, { projection: { _id: 1 } }).lean();
    if (!gate) throw httpError(409, 'This vote is closed.');
    let inserted;
    try {
      inserted = await write(ballot, new mongoose.Types.ObjectId(req.user.id), body.choice);
    } finally {
      await RushBallot.updateOne({ _id: ballot._id }, { $inc: { pending: -1 } });
    }
    if (inserted) {
      await bumpVote(req.season._id);
      cache.forget(req.season._id);
    }
    res.status(200).json({ error: false, data: { ballotId: String(ballot._id), choice: body.choice } });
  });

  return { state, castVote };
};

module.exports = { createVoteHandlers, canVote };
