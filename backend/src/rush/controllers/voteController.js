const mongoose = require('mongoose');
const { handle } = require('../../controllers/alumniEditController');
const RushSeason = require('../models/RushSeason');
const RushBallot = require('../models/RushBallot');
const { httpError, parse } = require('../schemas');
const { cast: castSchema, stateQuery, rushee: rusheeSchema } = require('../voteSchemas');
const { VOTER_ROLES, COLUMNS } = require('../voting');
const { forBrothers, stampOf, midKey } = require('../voteState');
const { patchLive } = require('../liveCache');

const canVote = (req) => VOTER_ROLES.includes(req.user.role) && req.permissions.has('rush.view');

const refuse = async (req, body, key) => {
  const ballot = await RushBallot.findOne({ _id: body.ballotId, seasonId: req.season._id }).select(`status choices allowChange ${key}`).lean();
  if (!ballot) throw httpError(404, 'Vote not found.');
  if (ballot.status === 'discussion') throw httpError(409, "Voting hasn't opened yet.");
  if (ballot.status !== 'open') throw httpError(409, 'This vote is closed.');
  if (!ballot.choices.some((c) => c.key === body.choice)) throw httpError(400, 'Pick one of the choices.');
  throw httpError(409, 'You already voted.');
};

const NOT_ARMED = 'Mid can only be called while an In cloud rushee is on the floor and no vote is running.';

const createVoteHandlers = (cache) => {
  const state = handle('Loading the vote', async (req, res) => {
    const { since } = parse(stateQuery, req.query);
    const view = await cache.get(req.season);
    if (!view) throw httpError(404, "Rush isn't live right now.");
    const runner = req.permissions.has('rush.vote.run');
    const stamp = stampOf(view.state, runner);
    const now = new Date();
    if (since === stamp) return res.status(200).json({ error: false, data: { unchanged: true, version: view.state.version, stamp, now } });
    const voter = canVote(req);
    const floorId = view.state.floor?.id;
    res.status(200).json({
      error: false,
      data: {
        ...(runner ? view.state : forBrothers(view.state)),
        stamp,
        now,
        canVote: voter,
        canRun: runner,
        myVote: voter ? view.votes[req.user.id] || null : null,
        myMidCall: Boolean(voter && floorId && view.keys.includes(midKey(req.season._id, floorId, req.user.id))),
      },
    });
  });

  const castVote = handle('Saving your vote', async (req, res) => {
    if (!canVote(req)) throw httpError(403, 'Only brothers can vote.');
    const body = parse(castSchema, req.body);
    const key = `votes.${req.user.id}`;
    const saved = await RushBallot.findOneAndUpdate(
      {
        _id: body.ballotId,
        seasonId: req.season._id,
        status: 'open',
        'choices.key': body.choice,
        $or: [{ allowChange: true }, { [key]: { $exists: false } }],
      },
      { $set: { [key]: body.choice } },
      { projection: { _id: 1 } }
    ).lean();
    if (!saved) await refuse(req, body, key);
    cache.noteVote(req.season._id, body.ballotId, req.user.id, body.choice);
    res.status(200).json({ error: false, data: { ballotId: String(saved._id), choice: body.choice } });
  });

  const callMid = handle('Calling mid', async (req, res) => {
    if (!canVote(req)) throw httpError(403, 'Only brothers can call mid.');
    const { rusheeId } = parse(rusheeSchema, req.body);
    const season = req.season;
    const view = await cache.get(season);
    if (!view?.state.settings.anonymousMid) throw httpError(409, 'Calling mid from phones is turned off.');
    if (!view.state.midOpen || view.state.floor?.id !== rusheeId || view.state.floor.column !== COLUMNS.IN) throw httpError(409, NOT_ARMED);
    const id = new mongoose.Types.ObjectId(rusheeId);
    const mine = midKey(season._id, rusheeId, req.user.id);
    const armed = { _id: season._id, floorRusheeId: id, currentBallotId: null, revealStartedAt: null };
    const join = () =>
      RushSeason.findOneAndUpdate({ ...armed, 'midCall.rusheeId': id }, { $addToSet: { 'midCall.keys': mine } }, { new: true, projection: { midCall: 1 } }).lean();
    let saved = await join();
    if (!saved) {
      saved = await RushSeason.findOneAndUpdate(
        { ...armed, 'midCall.rusheeId': { $ne: id } },
        { $set: { midCall: { rusheeId: id, keys: [mine] } } },
        { new: true, projection: { midCall: 1 } }
      ).lean();
    }
    if (!saved) saved = await join();
    if (!saved) throw httpError(409, NOT_ARMED);
    patchLive(season._id, { midCall: saved.midCall });
    res.status(200).json({ error: false, data: { called: true } });
  });

  return { state, castVote, callMid };
};

module.exports = { createVoteHandlers, canVote };
