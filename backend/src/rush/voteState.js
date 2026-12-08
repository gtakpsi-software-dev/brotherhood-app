const { User } = require('../models');
const RushSeason = require('./models/RushSeason');
const RushBallot = require('./models/RushBallot');
const RushVote = require('./models/RushVote');
const RushComment = require('./models/RushComment');
const RushAttendance = require('./models/RushAttendance');
const RushPisInterview = require('./models/RushPisInterview');
const { findRushee } = require('./roster');
const { BROTHER_FIELDS } = require('./present');
const { votingOf, timerFor } = require('./voting');
const { rubricOf } = require('./windows');
const { scoreSummary } = require('./ratings');
const { rushNights } = require('./nights');
const { presentStep } = require('./reveal');

const TTL_MS = 1000;

const bumpVote = async (seasonId, extra = {}) => {
  const saved = await RushSeason.findOneAndUpdate({ _id: seasonId }, { ...extra, $inc: { voteVersion: 1 } }, { new: true }).lean();
  return saved;
};

const promote = async (ballotId, by) => {
  const opened = await RushBallot.findOneAndUpdate(
    { _id: ballotId, status: 'discussion' },
    { $set: { status: 'open', openedAt: new Date(), openedBy: by } },
    { new: true }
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

const buildState = async (seasonId) => {
  const season = await RushSeason.findById(seasonId).lean();
  if (!season) return null;
  const current = season.currentBallotId ? await RushBallot.findById(season.currentBallotId).lean() : null;
  const [floor, scores, attendance, last, votesIn, reveal] = await Promise.all([
    season.floorRusheeId ? findRushee(season, season.floorRusheeId, BROTHER_FIELDS) : null,
    season.floorRusheeId ? floorScores(season, season.floorRusheeId) : null,
    season.floorRusheeId ? floorAttendance(season, season.floorRusheeId) : null,
    season.lastBallotId ? RushBallot.findById(season.lastBallotId).lean() : null,
    current?.status === 'open' ? RushVote.countDocuments({ ballotId: current._id }) : 0,
    presentStep(season),
  ]);
  const voting = votingOf(season);
  return {
    version: season.voteVersion || 0,
    boardVersion: season.boardVersion || 0,
    floor: floor ? presentFloor(floor) : null,
    scores: floor ? scores : null,
    attendance: floor ? attendance : null,
    ballot: current ? await presentBallot(season, current, { votesIn, timer: presentTimer(current.timer) }) : null,
    lastClosed: last ? await presentBallot(season, last) : null,
    headcount: season.voteHeadcount ?? null,
    revealStarted: Boolean(season.revealStartedAt),
    reveal,
    finalized: Boolean(season.votingFinalizedAt),
    settings: {
      discussionMinutes: voting.discussionMinutes,
      bidThreshold: voting.bidThreshold,
      inCloudThreshold: voting.inCloudThreshold,
      allowChangeWhileOpen: voting.allowChangeWhileOpen,
    },
  };
};

const createStateCache = () => {
  const entries = new Map();

  const get = async (seasonId) => {
    const key = String(seasonId);
    const entry = entries.get(key);
    if (entry && entry.expires > Date.now()) return entry.state;
    const state = await buildState(seasonId);
    entries.set(key, { state, expires: Date.now() + TTL_MS });
    return state;
  };

  const forget = (seasonId) => entries.delete(String(seasonId));

  return { get, forget };
};

const omit = (value, ...keys) => Object.fromEntries(Object.entries(value).filter(([k]) => !keys.includes(k)));

const forBrothers = ({ ballot, settings, ...state }) => ({
  ...omit(state, 'scores', 'attendance', 'headcount'),
  ballot: ballot && omit(ballot, 'timer'),
  settings: omit(settings, 'discussionMinutes'),
});

module.exports = { bumpVote, promote, voteLock, presentBallot, presentFloor, buildState, createStateCache, forBrothers };
