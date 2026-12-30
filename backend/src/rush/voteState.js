const crypto = require('crypto');
const { User } = require('../models');
const RushSeason = require('./models/RushSeason');
const RushBallot = require('./models/RushBallot');
const Rushee = require('./models/Rushee');
const RushComment = require('./models/RushComment');
const RushAttendance = require('./models/RushAttendance');
const RushPisInterview = require('./models/RushPisInterview');
const { findRushee } = require('./roster');
const { BROTHER_FIELDS } = require('./present');
const { COLUMNS, QUEUE, votingOf, timerFor } = require('./voting');
const { rubricOf } = require('./windows');
const { scoreSummary } = require('./ratings');
const { rushNights } = require('./nights');
const { presentStep } = require('./reveal');
const { forgetLive } = require('./liveCache');

const LIVE_TTL_MS = 1000;
const STRUCTURE_TTL_MS = 10000;

const bumpVote = (seasonId, extra = {}) => RushSeason.findOneAndUpdate({ _id: seasonId }, { ...extra, $inc: { voteVersion: 1 } }, { new: true }).lean();

const promote = async (ballotId, by) => {
  const opened = await RushBallot.findOneAndUpdate(
    { _id: ballotId, status: 'discussion' },
    { $set: { status: 'open', openedAt: new Date(), openedBy: by } },
    { new: true, projection: { votes: 0 } }
  ).lean();
  if (opened) await bumpVote(opened.seasonId);
  return opened;
};

const LIVE_STATUSES = ['discussion', 'open'];

const voteLock = async (seasonId, rusheeId) => {
  const season = await RushSeason.findById(seasonId).select('floorRusheeId').lean();
  if (season && String(season.floorRusheeId) === String(rusheeId)) return 'This rushee is on the floor in the bid vote. Move them after the vote.';
  const ballot = await RushBallot.exists({
    seasonId,
    status: { $in: LIVE_STATUSES },
    $or: [{ 'subject.rusheeId': rusheeId }, { 'subject.rusheeIds': rusheeId }],
  });
  return ballot ? 'This rushee has a vote in progress. Move them after the vote closes.' : null;
};

let midSecret;

const midKey = (seasonId, rusheeId, userId) => {
  midSecret ||= crypto.createHmac('sha256', process.env.JWT_SECRET).update('mid-call').digest();
  return crypto.createHmac('sha256', midSecret).update(`${seasonId}:${rusheeId}:${userId}`).digest('hex').slice(0, 32);
};

const presentTimer = (timer) => {
  const t = timer || timerFor(0);
  return { durationMs: t.durationMs, remainingMs: t.remainingMs, runningSince: t.runningSince || null, paused: Boolean(t.paused) };
};

const presentFloor = ({ rushee, registration }) => ({
  id: String(rushee._id),
  code: rushee.anonCode,
  column: rushee.sort?.column || null,
  firstName: registration.firstName || '',
  lastName: registration.lastName || '',
  pronouns: registration.pronouns || '',
  major: registration.major || '',
  classYear: registration.classYear || '',
  hasPhoto: Boolean(registration.photo?.fileId),
});

const subjectName = async (season, ballot) => {
  const { subject } = ballot;
  if (subject.type === 'group') return { type: 'group', count: subject.rusheeIds?.length || 0 };
  if (subject.type === 'pledge') {
    const user = await User.findById(subject.userId).select('firstName lastName').lean();
    return { type: 'pledge', userId: String(subject.userId), name: user ? `${user.firstName} ${user.lastName}` : 'A pledge' };
  }
  if (subject.type === 'rushee') return { type: 'rushee', rusheeId: String(subject.rusheeId) };
  return { type: 'none' };
};

const presentBallot = async (season, ballot, extra = {}) => ({
  id: String(ballot._id),
  kind: ballot.kind,
  motion: ballot.motion || null,
  subject: await subjectName(season, ballot),
  motionText: ballot.motionText,
  stipulations: ballot.stipulations || '',
  choices: ballot.choices.map((c) => ({ key: c.key, label: c.label })),
  threshold: { num: ballot.threshold.num, den: ballot.threshold.den, strict: Boolean(ballot.threshold.strict) },
  parentBallotId: ballot.parentBallotId ? String(ballot.parentBallotId) : null,
  allowChange: Boolean(ballot.allowChange),
  status: ballot.status,
  openedAt: ballot.openedAt || null,
  closedAt: ballot.closedAt || null,
  sealed: Boolean(ballot.sealed),
  ...(!ballot.sealed && ballot.result && { result: { ...ballot.result } }),
  ...extra,
});

const floorScores = async (season, rusheeId) => {
  const comments = await RushComment.find({ seasonId: season._id, rusheeId }).select('authorId ratings').lean();
  return scoreSummary(rubricOf(season), comments);
};

const floorAttendance = async (season, rusheeId) => {
  const [nights, interview] = await Promise.all([
    RushAttendance.distinct('nightId', { seasonId: season._id, rusheeId }),
    RushPisInterview.findOne({ seasonId: season._id, rusheeId }).select('status').lean(),
  ]);
  const attended = new Set(nights);
  return {
    nights: rushNights(season).map((n) => ({ id: n.id, name: n.name, attended: attended.has(n.id) })),
    pis: interview?.status || null,
  };
};

const activeLog = (season) => (season.voteLog || []).filter((e) => !e.undoneAt);

const progressOf = async (season, rushee) => {
  const column = rushee.sort?.column;
  if (!QUEUE.includes(column)) return null;
  const [here, voted] = await Promise.all([
    Rushee.find({ seasonId: season._id, 'sort.column': column }).select('_id').lean(),
    column === COLUMNS.IN ? [] : RushBallot.distinct('subject.rusheeId', { seasonId: season._id, kind: 'bid', status: 'closed', 'subject.column': column }),
  ]);
  const log = activeLog(season);
  const inColumn = new Set(here.map((r) => String(r._id)));
  const gone = column === COLUMNS.IN ? log.filter((e) => e.type === 'mid').map((e) => String(e.rusheeId)) : voted.map(String);
  const left = new Set(gone.filter((id) => !inColumn.has(id)));
  const skipped = log.filter((e) => e.type === 'skip' && e.column === column && inColumn.has(String(e.rusheeId))).map((e) => String(e.rusheeId));
  const handled = new Set([...left, ...skipped]);
  handled.delete(String(rushee._id));
  const total = inColumn.size + left.size;
  return { column, position: Math.min(total, handled.size + 1), total };
};

const latest = (season) => {
  const log = season.voteLog || [];
  return log[log.length - 1] || null;
};

const presentUndo = (entry) =>
  entry && !entry.undoneAt && ['mid', 'skip'].includes(entry.type) ? { type: entry.type, rusheeId: String(entry.rusheeId), at: entry.at } : null;

const buildStructure = async (season) => {
  const current = season.currentBallotId ? await RushBallot.findById(season.currentBallotId).select('-votes').lean() : null;
  const entry = latest(season);
  const mid = entry?.type === 'mid' && !entry.undoneAt ? entry : null;
  const floorId = season.floorRusheeId;
  const [floor, scores, attendance, last, reveal, midRushee] = await Promise.all([
    floorId ? findRushee(season, floorId, BROTHER_FIELDS) : null,
    floorId ? floorScores(season, floorId) : null,
    floorId ? floorAttendance(season, floorId) : null,
    season.lastBallotId ? RushBallot.findById(season.lastBallotId).select('-votes').lean() : null,
    presentStep(season),
    mid ? findRushee(season, mid.rusheeId, BROTHER_FIELDS) : null,
  ]);
  const voting = votingOf(season);
  const ballot = current ? await presentBallot(season, current, { timer: presentTimer(current.timer) }) : null;
  const shown = floor ? presentFloor(floor) : null;
  return {
    version: season.voteVersion || 0,
    floor: shown,
    scores: floor ? scores : null,
    attendance: floor ? attendance : null,
    progress: floor ? await progressOf(season, floor.rushee) : null,
    ballot,
    lastClosed: last ? await presentBallot(season, last) : null,
    lastMid: midRushee ? { ...presentFloor(midRushee), at: mid.at } : null,
    undo: presentUndo(entry),
    midOpen: Boolean(voting.anonymousMid && shown?.column === COLUMNS.IN && !ballot && !season.revealStartedAt),
    headcount: season.voteHeadcount ?? null,
    revealStarted: Boolean(season.revealStartedAt),
    reveal,
    finalized: Boolean(season.votingFinalizedAt),
    released: { comments: Boolean(season.releases?.comments), bidcom: Boolean(season.releases?.bidcom) },
    settings: {
      discussionMinutes: voting.discussionMinutes,
      bidThreshold: voting.bidThreshold,
      inCloudThreshold: voting.inCloudThreshold,
      allowChangeWhileOpen: voting.allowChangeWhileOpen,
      anonymousMid: voting.anonymousMid,
    },
  };
};

const NO_VOTES = Object.freeze({});

const midKeysOf = (season, structure) => {
  const call = season.midCall;
  if (!structure.midOpen || !call?.rusheeId || String(call.rusheeId) !== structure.floor.id) return [];
  return call.keys || [];
};

const createStateCache = () => {
  const structures = new Map();
  const tallies = new Map();

  const structureFor = (season) => {
    const key = String(season._id);
    const version = season.voteVersion || 0;
    const entry = structures.get(key);
    if (entry && entry.version >= version && (entry.building || entry.expires > Date.now())) return entry.promise;
    const promise = buildStructure(season);
    const fresh = { version, promise, building: true, expires: 0 };
    structures.set(key, fresh);
    promise.then(
      () => Object.assign(fresh, { building: false, expires: Date.now() + STRUCTURE_TTL_MS }),
      () => structures.get(key) === fresh && structures.delete(key)
    );
    return promise;
  };

  const votesFor = (seasonId, ballotId) => {
    const key = String(seasonId);
    const entry = tallies.get(key);
    if (entry && entry.ballotId === ballotId && (entry.building || entry.expires > Date.now())) return entry.promise;
    const fresh = { ballotId, building: true, expires: 0 };
    fresh.promise = RushBallot.findById(ballotId)
      .select('votes')
      .lean()
      .then((ballot) => {
        fresh.votes = { ...(ballot?.votes || {}) };
        Object.assign(fresh, { building: false, expires: Date.now() + LIVE_TTL_MS });
        return fresh.votes;
      });
    fresh.promise.catch(() => tallies.get(key) === fresh && tallies.delete(key));
    tallies.set(key, fresh);
    return fresh.promise;
  };

  const get = async (season) => {
    if (!season) return null;
    const structure = await structureFor(season);
    const open = structure.ballot?.status === 'open';
    const votes = open ? await votesFor(season._id, structure.ballot.id) : NO_VOTES;
    const keys = midKeysOf(season, structure);
    const state = {
      ...structure,
      boardVersion: season.boardVersion || 0,
      ballot: structure.ballot && { ...structure.ballot, votesIn: open ? Object.keys(votes).length : 0 },
      midCalls: keys.length,
    };
    return { state, votes, keys };
  };

  const noteVote = (seasonId, ballotId, userId, choice) => {
    const entry = tallies.get(String(seasonId));
    if (!entry || entry.building || entry.ballotId !== String(ballotId)) return;
    entry.votes = { ...entry.votes, [userId]: choice };
    entry.promise = Promise.resolve(entry.votes);
  };

  const forget = (seasonId) => {
    structures.delete(String(seasonId));
    tallies.delete(String(seasonId));
    forgetLive();
  };

  return { get, noteVote, forget };
};

const omit = (value, ...keys) => Object.fromEntries(Object.entries(value).filter(([k]) => !keys.includes(k)));

const forBrothers = ({ ballot, settings, ...state }) => ({
  ...omit(state, 'scores', 'attendance', 'headcount', 'progress', 'undo', 'midCalls', 'boardVersion'),
  ballot: ballot && omit(ballot, 'timer', 'votesIn'),
  settings: omit(settings, 'discussionMinutes'),
});

const stampOf = (state, runner) =>
  runner ? `${state.version}.${state.ballot?.votesIn || 0}.${state.midCalls}.${state.boardVersion}` : String(state.version);

module.exports = { bumpVote, promote, voteLock, presentBallot, presentFloor, buildStructure, createStateCache, forBrothers, stampOf, midKey };
