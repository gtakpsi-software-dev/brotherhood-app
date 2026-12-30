const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, makeUsers, setRushAudience, as, liveSeason, register, Rushee, RushSeason, RushBallot, RushVote, RushBidcomReview, RushComment, RushAttendance } = require('./helpers');
const RushPisInterview = require('../../src/rush/models/RushPisInterview');
const express = require('express');
const { authenticate, isBrother } = require('../../src/middleware/auth');
const { requireFeature } = require('../../src/utils/features');
const { createVoteRouter } = require('../../src/rush/voteRoutes');
const { passes, tally, nextTimer } = require('../../src/rush/voting');
const mongoose = require('mongoose');

let app;
let season;
let admin;
let brother;
let brotherUser;
let pledge;
let rushees;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  const member = await makeUser('brother');
  season = await liveSeason({ bidCommittee: [member.id], sorting: { columns: undefined, tags: [], brothersCanView: true } });
  for (let i = 0; i < 5; i += 1) await register(season._id);
  admin = as(app, await makeUser('admin'));
  brotherUser = await makeUser('brother');
  brother = as(app, brotherUser);
  pledge = as(app, await makeUser('pledge'));
  await admin.get('/vote/queue');
  rushees = await Rushee.find({ seasonId: season._id }).sort({ rushNumber: 1 }).lean();
  await place([0, 1, 2], 'IN_CLOUD');
  await place([3], 'MID_CLOUD');
  await place([4], 'OUT_CLOUD');
});

const place = (indexes, column) =>
  Rushee.updateMany({ _id: { $in: indexes.map((i) => rushees[i]._id) } }, { $set: { 'sort.column': column } });

const id = (index) => String(rushees[index]._id);
const columnOf = async (index) => (await Rushee.findById(rushees[index]._id).lean()).sort.column;
const stateOf = async (client = brother) => (await client.get('/vote/state')).body.data;

const startBid = async (index = 3) => {
  const res = await admin.post('/vote/ballots', { kind: 'bid', rusheeId: id(index) });
  assert.equal(res.status, 201, res.body.message);
  return res.body.data.ballot;
};

const openBid = async (index = 3) => {
  const ballot = await startBid(index);
  const opened = await admin.post(`/vote/ballots/${ballot.id}/open`);
  assert.equal(opened.status, 200, opened.body.message);
  return opened.body.data.ballot;
};

const TIMER_KEYS = new Set(['timer', 'discussionEndsAt', 'discussionMinutes', 'remainingMs', 'runningSince', 'durationMs']);

const keysIn = (value) => {
  if (Array.isArray(value)) return value.flatMap(keysIn);
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, v]) => [key, ...keysIn(v)]);
};

const timerKeys = (value) => keysIn(value).filter((key) => TIMER_KEYS.has(key));

const timer = (ballotId, body) => admin.post(`/vote/ballots/${ballotId}/timer`, body);

const FORBIDDEN_KEYS = new Set(['result', 'passed', 'tally', 'yes', 'no']);

const leaks = (value, path = '') => {
  if (Array.isArray(value)) return value.flatMap((v, i) => leaks(v, `${path}[${i}]`));
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, v]) => {
    const here = `${path}.${key}`;
    if (FORBIDDEN_KEYS.has(key) || (key === 'abstain' && typeof v === 'number')) return [here];
    return leaks(v, here);
  });
};

test('threshold math: share of votes cast, abstains excluded, ties, zero cast fails', () => {
  const twoThirds = { num: 2, den: 3, strict: false };
  const majority = { num: 1, den: 2, strict: true };
  assert.equal(passes({ yes: 2, no: 1 }, twoThirds), true);
  assert.equal(passes({ yes: 4, no: 2 }, twoThirds), true);
  assert.equal(passes({ yes: 3, no: 2 }, twoThirds), false);
  assert.equal(passes({ yes: 0, no: 0 }, twoThirds), false);
  assert.equal(passes({ yes: 1, no: 1 }, majority), false);
  assert.equal(passes({ yes: 1, no: 1 }, { num: 1, den: 2, strict: false }), true);
  assert.equal(passes({ yes: 2, no: 1 }, majority), true);
  assert.deepEqual(tally({ yes: 2, no: 1, abstain: 30 }, twoThirds), { yes: 2, no: 1, abstain: 30, passed: true });
  assert.deepEqual(tally({ abstain: 9 }, majority), { yes: 0, no: 0, abstain: 9, passed: false });
});

test('pledges cannot see or cast votes', async () => {
  await openBid();
  assert.equal((await pledge.get('/vote/state')).status, 403);
  const ballot = (await stateOf()).ballot;
  assert.equal((await pledge.post('/vote', { ballotId: ballot.id, choice: 'yes' })).status, 403);
  assert.equal(await RushVote.countDocuments(), 0);
});

test('only rush.vote.run can run the meeting', async () => {
  const ballot = await startBid();
  const attempts = [
    brother.get('/vote/queue'),
    brother.post('/vote/floor', { rusheeId: id(0) }),
    brother.post('/vote/mid', { rusheeId: id(0) }),
    brother.post('/vote/skip'),
    brother.post('/vote/ballots', { kind: 'bid', rusheeId: id(4) }),
    brother.post(`/vote/ballots/${ballot.id}/open`),
    brother.post(`/vote/ballots/${ballot.id}/timer`, { action: 'start' }),
    brother.put('/vote/headcount', { headcount: 40 }),
    brother.get('/vote/present'),
    brother.post(`/vote/ballots/${ballot.id}/close`),
    brother.get('/vote/reveal'),
    brother.post('/vote/reveal/start'),
    brother.post('/vote/finalize'),
  ];
  (await Promise.all(attempts)).forEach((res) => assert.equal(res.status, 403));
});

test('bid flow: floor, discussion, vote, change, close moves to Voted on and unlinks voters', async () => {
  const floored = await admin.post('/vote/floor', { rusheeId: id(3) });
  assert.equal(floored.status, 200, floored.body.message);
  assert.equal((await stateOf()).floor.id, id(3));
  assert.equal((await stateOf()).floor.firstName, 'Sample');

  const ballot = await startBid(3);
  assert.equal(ballot.status, 'discussion');
  assert.match(ballot.motionText, /^Motion to extend Sample Rushee\d+ a bid$/);
  assert.deepEqual(ballot.choices.map((c) => c.label), ['Extend Sample a bid', "Don't extend", 'Abstain']);
  assert.deepEqual(ballot.timer, { durationMs: 7 * 60 * 1000, remainingMs: 7 * 60 * 1000, runningSince: null, paused: false });
  assert.equal((await stateOf()).ballot.status, 'discussion');
  assert.equal((await brother.post('/vote', { ballotId: ballot.id, choice: 'yes' })).status, 409);
  assert.equal((await admin.post('/vote/ballots', { kind: 'bid', rusheeId: id(4) })).status, 409);
  assert.equal((await admin.post('/vote/floor', { rusheeId: id(4) })).status, 409);
  assert.equal((await admin.post(`/vote/ballots/${ballot.id}/close`)).status, 409);

  await admin.post(`/vote/ballots/${ballot.id}/open`);
  assert.equal((await brother.post('/vote', { ballotId: ballot.id, choice: 'yes' })).status, 200);
  assert.equal((await stateOf()).myVote, 'yes');
  assert.equal((await brother.post('/vote', { ballotId: ballot.id, choice: 'no' })).status, 200);
  const during = await stateOf(admin);
  assert.equal(during.ballot.votesIn, 1);
  assert.equal((await stateOf()).myVote, 'no');
  assert.equal((await brother.post('/vote', { ballotId: ballot.id, choice: 'maybe' })).status, 400);
  assert.equal((await brother.post('/vote', { ballotId: ballot.id, choice: 'yes', voterId: 'x' })).status, 400);
  assert.equal((await admin.post('/vote/skip')).status, 409);

  const closed = await admin.post(`/vote/ballots/${ballot.id}/close`);
  assert.equal(closed.status, 200, closed.body.message);
  assert.equal(closed.body.data.floor, null);
  assert.equal(closed.body.data.ballot, null);
  assert.equal(closed.body.data.lastClosed.id, ballot.id);
  assert.equal(await columnOf(3), 'VOTED_ON');
  assert.equal(await RushVote.countDocuments({ ballotId: ballot.id }), 1);
  assert.equal(await RushVote.countDocuments({ voterId: { $exists: true } }), 0);
  assert.equal((await brother.post('/vote', { ballotId: ballot.id, choice: 'yes' })).status, 409);
  assert.equal((await stateOf()).myVote, null);
  assert.equal((await admin.post('/vote/floor', { rusheeId: id(3) })).status, 200);
});

test('a re-vote replaces the earlier vote at the reveal and in the bid list', async () => {
  const first = await openBid(3);
  await brother.post('/vote', { ballotId: first.id, choice: 'yes' });
  await admin.post(`/vote/ballots/${first.id}/close`);
  assert.equal(await columnOf(3), 'VOTED_ON');
  const queue = (await admin.get('/vote/queue')).body.data;
  assert.deepEqual(queue.voted.map((c) => c.id), [id(3)]);

  assert.equal((await admin.post('/vote/floor', { rusheeId: id(3) })).status, 200);
  const second = await openBid(3);
  await brother.post('/vote', { ballotId: second.id, choice: 'no' });
  await admin.post(`/vote/ballots/${second.id}/close`);

  const shown = (await admin.post('/vote/reveal/start')).body.data;
  const forRushee = shown.results.filter((r) => r.rushee.id === id(3));
  assert.equal(forRushee.length, 1);
  assert.equal(forRushee[0].ballotId, second.id);
  assert.equal(forRushee[0].passed, false);
  assert.equal(shown.bids.some((b) => b.id === id(3)), false);
});

test('a second vote is refused when changes are off', async () => {
  await admin.put(`/seasons/${season._id}`, { voting: { allowChangeWhileOpen: false } });
  const ballot = await openBid();
  assert.equal((await brother.post('/vote', { ballotId: ballot.id, choice: 'yes' })).status, 200);
  const again = await brother.post('/vote', { ballotId: ballot.id, choice: 'no' });
  assert.equal(again.status, 409);
  assert.equal(again.body.message, 'You already voted.');
  assert.deepEqual(Object.values((await RushBallot.findById(ballot.id).lean()).votes), ['yes']);
  await admin.post(`/vote/ballots/${ballot.id}/close`);
  assert.deepEqual((await RushVote.find({ ballotId: ballot.id }).lean()).map((v) => v.choice), ['yes']);
});

test('80 brothers voting at once are counted exactly', async () => {
  const ballot = await openBid();
  const voters = await makeUsers('brother', 80);
  const choiceFor = (i) => (i < 50 ? 'yes' : i < 70 ? 'no' : 'abstain');
  const results = await Promise.all(voters.map((v, i) => as(app, v).post('/vote', { ballotId: ballot.id, choice: choiceFor(i) })));
  assert.deepEqual([...new Set(results.map((r) => r.status))], [200]);
  assert.equal((await stateOf(admin)).ballot.votesIn, 80);
  await admin.post(`/vote/ballots/${ballot.id}/close`);
  const saved = await RushBallot.findById(ballot.id).lean();
  assert.deepEqual(saved.result, { yes: 50, no: 20, abstain: 10, passed: true });
  assert.equal(saved.votes, undefined);
  assert.equal(await RushVote.countDocuments({ ballotId: ballot.id }), 80);
  assert.equal(await RushVote.countDocuments({ voterId: { $exists: true } }), 0);
});

test('votes saved as linked rows by an older server still count once at close, then lose their voter', async () => {
  const ballot = await openBid();
  const [early, late] = await makeUsers('brother', 2);
  await RushVote.collection.insertMany([
    { ballotId: new mongoose.Types.ObjectId(ballot.id), voterId: new mongoose.Types.ObjectId(early.id), choice: 'no', at: new Date() },
    { ballotId: new mongoose.Types.ObjectId(ballot.id), voterId: new mongoose.Types.ObjectId(late.id), choice: 'no', at: new Date() },
  ]);
  await as(app, late).post('/vote', { ballotId: ballot.id, choice: 'yes' });
  await brother.post('/vote', { ballotId: ballot.id, choice: 'yes' });
  await admin.post(`/vote/ballots/${ballot.id}/close`);
  assert.deepEqual((await RushBallot.findById(ballot.id).lean()).result, { yes: 2, no: 1, abstain: 0, passed: true });
  assert.equal(await RushVote.countDocuments({ ballotId: ballot.id }), 3);
  assert.equal(await RushVote.countDocuments({ voterId: { $exists: true } }), 0);
});

test('saying mid moves an In cloud rushee to Mid without a ballot', async () => {
  await admin.post('/vote/floor', { rusheeId: id(0) });
  assert.equal((await admin.post('/vote/ballots', { kind: 'bid', rusheeId: id(0) })).status, 409);
  const res = await admin.post('/vote/mid', { rusheeId: id(0) });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.floor, null);
  assert.equal(await columnOf(0), 'MID_CLOUD');
  assert.equal(await RushBallot.countDocuments(), 0);
  assert.equal((await admin.post('/vote/mid', { rusheeId: id(0) })).status, 409);
  const queue = (await admin.get('/vote/queue')).body.data;
  assert.equal(queue.log[0].type, 'mid');
  assert.deepEqual(queue.columns.map((c) => c.key), ['IN_CLOUD', 'MID_CLOUD', 'OUT_CLOUD']);
  assert.deepEqual(queue.columns[1].cards.map((c) => c.id).sort(), [id(0), id(3)].sort());
});

test('skip during discussion withdraws the motion', async () => {
  const ballot = await startBid();
  const res = await admin.post('/vote/skip');
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.ballot, null);
  assert.equal(res.body.data.floor, null);
  assert.equal(await RushBallot.countDocuments({ _id: ballot.id }), 0);
  assert.equal(await columnOf(3), 'MID_CLOUD');
});

test('the In cloud ballot covers exactly who was In cloud when it was created', async () => {
  const res = await admin.post('/vote/ballots', { kind: 'inCloud' });
  assert.equal(res.status, 201, res.body.message);
  const ballot = res.body.data.ballot;
  assert.equal(ballot.status, 'discussion');
  assert.equal(ballot.timer.durationMs, 0);
  assert.equal(ballot.subject.count, 3);
  assert.match(ballot.motionText, /In cloud \(3 rushees\)/);
  await place([3], 'IN_CLOUD');
  const saved = await RushBallot.findById(ballot.id).lean();
  assert.deepEqual(saved.subject.rusheeIds.map(String).sort(), [id(0), id(1), id(2)].sort());
  assert.deepEqual(saved.threshold, { num: 1, den: 2, strict: true, of: 'cast' });
  assert.equal((await admin.post(`/vote/ballots/${ballot.id}/open`)).status, 200);
  await admin.post(`/vote/ballots/${ballot.id}/close`);
  assert.equal((await admin.post('/vote/ballots', { kind: 'inCloud' })).status, 409);
});

test('sealed: nothing returns results before the reveal starts', async () => {
  const ballot = await openBid(3);
  await brother.post('/vote', { ballotId: ballot.id, choice: 'yes' });
  await admin.post('/vote', { ballotId: ballot.id, choice: 'yes' });
  const closed = await admin.post(`/vote/ballots/${ballot.id}/close`);
  const other = await openBid(4);
  await brother.post('/vote', { ballotId: other.id, choice: 'no' });
  const closedOther = await admin.post(`/vote/ballots/${other.id}/close`);
  const reveal = await admin.get('/vote/reveal');
  assert.equal(reveal.status, 409);

  const responses = [
    closed,
    closedOther,
    reveal,
    await admin.get('/vote/state'),
    await brother.get('/vote/state'),
    await admin.get('/vote/queue'),
    await admin.get('/sorting?names=1'),
    await brother.get('/sorting'),
    await admin.get('/bidcom/rushees?names=1'),
    await admin.get(`/bidcom/rushees/${rushees[3].anonCode}?names=1`),
    await admin.get('/rushees'),
    await admin.get(`/rushees/${id(3)}`),
    await admin.get(`/seasons/${season._id}`),
    await admin.get('/live'),
    await admin.post('/vote/floor', { rusheeId: id(0) }),
  ];
  responses.forEach((res) => {
    assert.ok(res.status < 500, res.body.message);
    assert.deepEqual(leaks(res.body), [], `${res.req.method} ${res.req.path}`);
  });

  await admin.post('/vote/skip');
  const started = await admin.post('/vote/reveal/start');
  assert.equal(started.status, 200, started.body.message);
  const shown = (await admin.get('/vote/reveal')).body.data;
  assert.deepEqual(shown.results.map((r) => [r.rushee.id, r.passed]), [[id(3), true], [id(4), false]]);
  assert.notDeepEqual(leaks(shown), []);
  assert.deepEqual(leaks(await stateOf(admin)), []);
});

test('finalize stores bids from passed motions and the In cloud', async () => {
  const yes = await openBid(3);
  await brother.post('/vote', { ballotId: yes.id, choice: 'yes' });
  await admin.post(`/vote/ballots/${yes.id}/close`);
  const no = await openBid(4);
  await brother.post('/vote', { ballotId: no.id, choice: 'no' });
  await admin.post(`/vote/ballots/${no.id}/close`);

  assert.equal((await admin.post('/vote/finalize')).status, 409);
  await admin.post('/vote/reveal/start');
  assert.equal((await admin.post('/vote/finalize')).status, 409);
  assert.equal((await admin.post('/vote/ballots', { kind: 'bid', rusheeId: id(4) })).status, 409);
  assert.equal((await admin.post('/vote/floor', { rusheeId: id(0) })).status, 409);
  assert.equal((await admin.post('/vote/mid', { rusheeId: id(0) })).status, 409);

  const group = (await admin.post('/vote/ballots', { kind: 'inCloud' })).body.data.ballot;
  await admin.post(`/vote/ballots/${group.id}/open`);
  await brother.post('/vote', { ballotId: group.id, choice: 'yes' });
  assert.equal((await admin.post('/vote/finalize')).status, 409);
  await admin.post(`/vote/ballots/${group.id}/close`);
  const shown = (await admin.get('/vote/reveal')).body.data;
  assert.equal(shown.inCloud.passed, true);
  assert.equal(shown.inCloud.rushees.length, 3);

  const done = await admin.post('/vote/finalize');
  assert.equal(done.status, 200, done.body.message);
  assert.deepEqual(done.body.data.bids.map((b) => b.id).sort(), [id(0), id(1), id(2), id(3)].sort());
  const outcomes = Object.fromEntries((await Rushee.find({ seasonId: season._id }).lean()).map((r) => [String(r._id), r.outcome]));
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => outcomes[id(i)]), ['bid', 'bid', 'bid', 'bid', 'none']);
});

test('timer math: start, pause, resume, add and reset', () => {
  const t0 = new Date('2026-12-01T20:00:00Z');
  const at = (seconds) => new Date(t0.getTime() + seconds * 1000);
  const idle = { durationMs: 420000, remainingMs: 420000, runningSince: null, paused: false };
  const running = nextTimer(idle, { action: 'start' }, t0);
  assert.deepEqual(running, { ...idle, runningSince: t0 });
  assert.equal(nextTimer(running, { action: 'start' }, at(1)), null);
  assert.equal(nextTimer(running, { action: 'resume' }, at(1)), null);
  const paused = nextTimer(running, { action: 'pause' }, at(60));
  assert.deepEqual(paused, { ...idle, remainingMs: 360000, runningSince: null, paused: true });
  assert.equal(nextTimer(paused, { action: 'pause' }, at(61)), null);
  assert.equal(nextTimer(paused, { action: 'start' }, at(61)), null);
  assert.deepEqual(nextTimer(paused, { action: 'add', minutes: 2 }, at(90)), { ...paused, remainingMs: 480000 });
  const resumed = nextTimer(paused, { action: 'resume' }, at(100));
  assert.deepEqual(resumed, { ...idle, remainingMs: 360000, runningSince: at(100) });
  assert.deepEqual(nextTimer(resumed, { action: 'add', minutes: 1 }, at(1000)), { ...resumed, remainingMs: 60000, runningSince: at(1000) });
  assert.deepEqual(nextTimer(resumed, { action: 'reset' }, at(120)), idle);
});

test('the runner drives the timer and it is saved on the ballot', async () => {
  const ballot = await startBid();
  const started = await timer(ballot.id, { action: 'start' });
  assert.equal(started.status, 200, started.body.message);
  assert.ok(started.body.data.ballot.timer.runningSince);
  assert.equal((await timer(ballot.id, { action: 'start' })).status, 409);
  assert.equal((await timer(ballot.id, { action: 'resume' })).status, 409);

  const paused = (await timer(ballot.id, { action: 'pause' })).body.data.ballot.timer;
  assert.equal(paused.paused, true);
  assert.equal(paused.runningSince, null);
  assert.ok(paused.remainingMs <= 7 * 60 * 1000 && paused.remainingMs > 6.9 * 60 * 1000);
  const added = (await timer(ballot.id, { action: 'add', minutes: 2 })).body.data.ballot.timer;
  assert.equal(added.remainingMs, paused.remainingMs + 2 * 60 * 1000);
  const resumed = (await timer(ballot.id, { action: 'resume' })).body.data.ballot.timer;
  assert.equal(resumed.paused, false);
  assert.ok(resumed.runningSince);
  await timer(ballot.id, { action: 'add', minutes: 1 });

  const saved = (await RushBallot.findById(ballot.id).lean()).timer;
  assert.equal(saved.durationMs, 7 * 60 * 1000);
  assert.ok(saved.remainingMs > 9.9 * 60 * 1000 && saved.remainingMs <= 10 * 60 * 1000);
  assert.ok(saved.runningSince instanceof Date);
  assert.deepEqual((await stateOf(admin)).ballot.timer, { ...saved, runningSince: saved.runningSince.toISOString() });

  const reset = (await timer(ballot.id, { action: 'reset' })).body.data.ballot.timer;
  assert.deepEqual(reset, { durationMs: 7 * 60 * 1000, remainingMs: 7 * 60 * 1000, runningSince: null, paused: false });
  assert.equal((await timer(ballot.id, { action: 'add' })).status, 400);
  assert.equal((await timer(ballot.id, { action: 'start', minutes: 1 })).status, 400);
  assert.equal((await timer(ballot.id, { action: 'add', minutes: 30 })).status, 400);
  assert.equal((await timer(ballot.id, { action: 'stop' })).status, 400);

  await admin.post(`/vote/ballots/${ballot.id}/open`);
  assert.equal((await timer(ballot.id, { action: 'start' })).status, 409);
});

test('brothers never get timer fields; the runner and presenter do', async () => {
  const seen = [await brother.get('/vote/state')];
  await admin.post('/vote/floor', { rusheeId: id(3) });
  seen.push(await brother.get('/vote/state'));
  const ballot = await startBid(3);
  seen.push(await brother.get('/vote/state'));
  await timer(ballot.id, { action: 'start' });
  seen.push(await brother.get('/vote/state'), await brother.get('/vote/state?since=0'));
  await admin.post(`/vote/ballots/${ballot.id}/open`);
  seen.push(await brother.get('/vote/state'));
  await admin.post(`/vote/ballots/${ballot.id}/close`);
  seen.push(await brother.get('/vote/state'));
  seen.forEach((res) => {
    assert.equal(res.status, 200, res.body.message);
    assert.deepEqual(timerKeys(res.body), []);
  });

  await startBid(4);
  const runner = await stateOf(admin);
  assert.equal(runner.canRun, true);
  assert.equal(runner.settings.discussionMinutes, 7);
  assert.equal(runner.ballot.timer.remainingMs, 7 * 60 * 1000);
});

test('the runner sets and clears the headcount; it reaches the runner and presenter but not brothers', async () => {
  const before = await stateOf(admin);
  assert.equal(before.headcount, null);

  const set = await admin.put('/vote/headcount', { headcount: 42 });
  assert.equal(set.status, 200, set.body.message);
  assert.equal(set.body.data.headcount, 42);
  assert.ok(set.body.data.version > before.version);
  assert.equal((await RushSeason.findById(season._id).lean()).voteHeadcount, 42);
  const polled = (await admin.get(`/vote/state?since=${before.version}`)).body.data;
  assert.equal(polled.unchanged, undefined);
  assert.equal(polled.headcount, 42);

  const ballot = await openBid();
  await brother.post('/vote', { ballotId: ballot.id, choice: 'yes' });
  const runner = await stateOf(admin);
  assert.equal(runner.ballot.votesIn, 1);
  assert.equal(runner.headcount, 42);
  const lowered = await admin.put('/vote/headcount', { headcount: 41 });
  assert.equal(lowered.status, 200, lowered.body.message);
  assert.equal(lowered.body.data.headcount, 41);
  assert.equal(lowered.body.data.ballot.status, 'open');

  for (const res of [await brother.get('/vote/state'), await brother.get('/vote/state?since=0')]) {
    assert.equal(res.status, 200, res.body.message);
    assert.equal('headcount' in res.body.data, false);
  }

  const cleared = await admin.put('/vote/headcount', { headcount: null });
  assert.equal(cleared.status, 200, cleared.body.message);
  assert.equal(cleared.body.data.headcount, null);
  assert.equal((await stateOf(admin)).headcount, null);
});

test('the headcount is runner-only and validated', async () => {
  await admin.put('/vote/headcount', { headcount: 30 });
  const version = (await stateOf(admin)).version;
  assert.equal((await brother.put('/vote/headcount', { headcount: 5 })).status, 403);
  assert.equal((await pledge.put('/vote/headcount', { headcount: 5 })).status, 403);

  const bad = [{}, { headcount: -1 }, { headcount: 501 }, { headcount: 4.5 }, { headcount: '42' }, { headcount: 42, seasonId: String(season._id) }];
  for (const body of bad) assert.equal((await admin.put('/vote/headcount', body)).status, 400, JSON.stringify(body));

  assert.equal((await admin.put('/vote/headcount', { headcount: 0 })).status, 200);
  assert.equal((await admin.put('/vote/headcount', { headcount: 500 })).status, 200);
  const saved = await RushSeason.findById(season._id).lean();
  assert.equal(saved.voteHeadcount, 500);
  assert.equal(saved.voteVersion, version + 2);
});

test('an expired discussion stays in discussion until the runner opens it', async () => {
  const second = express();
  second.use(express.json());
  second.use('/api/rush', authenticate, requireFeature('rush'), isBrother, express.Router().use('/vote', createVoteRouter()));
  const brotherB = as(second, brotherUser);

  const ballot = await startBid();
  await timer(ballot.id, { action: 'start' });
  await RushBallot.updateOne({ _id: ballot.id }, { $set: { 'timer.remainingMs': 1000, 'timer.runningSince': new Date(Date.now() - 5000) } });
  const { voteVersion } = await RushSeason.findById(season._id).lean();
  await new Promise((resolve) => setTimeout(resolve, 1100));

  const [a, b] = await Promise.all([stateOf(), brotherB.get('/vote/state').then((r) => r.body.data)]);
  assert.equal(a.ballot.status, 'discussion');
  assert.equal(b.ballot.status, 'discussion');
  assert.equal((await stateOf(admin)).ballot.status, 'discussion');
  assert.equal((await brother.post('/vote', { ballotId: ballot.id, choice: 'yes' })).status, 409);
  assert.equal((await brotherB.post('/vote', { ballotId: ballot.id, choice: 'yes' })).status, 409);
  assert.equal((await RushBallot.findById(ballot.id).lean()).status, 'discussion');
  assert.equal((await RushSeason.findById(season._id).lean()).voteVersion, voteVersion);
  assert.equal(await RushVote.countDocuments(), 0);

  const opened = await admin.post(`/vote/ballots/${ballot.id}/open`);
  assert.equal(opened.status, 200, opened.body.message);
  assert.equal(opened.body.data.ballot.status, 'open');
  assert.equal((await brotherB.post('/vote', { ballotId: ballot.id, choice: 'yes' })).status, 200);
});

test('every kind of motion waits in discussion for the runner', async () => {
  const pledgeUser = await makeUser('pledge');
  const kinds = [
    { kind: 'bid', rusheeId: id(4) },
    { kind: 'inCloud' },
    { kind: 'custom', motionText: 'Motion to adjourn' },
    { kind: 'midterm', userId: pledgeUser.id, motion: 'openDiscussion' },
  ];
  for (const body of kinds) {
    const res = await admin.post('/vote/ballots', body);
    assert.equal(res.status, 201, res.body.message);
    assert.equal(res.body.data.ballot.status, 'discussion', body.kind);
    assert.equal((await brother.post('/vote', { ballotId: res.body.data.ballot.id, choice: 'yes' })).status, 409);
    assert.equal((await admin.post('/vote/skip')).status, 200);
  }
});

test('the sorting board cannot move a rushee on the floor or under a vote', async () => {
  const code = rushees[3].anonCode;
  const versionOf = async () => (await Rushee.findById(rushees[3]._id).lean()).sort.version || 0;
  const move = async (column) => admin.patch(`/sorting/${code}`, { column, version: await versionOf() });

  await admin.post('/vote/floor', { rusheeId: id(3) });
  const refused = await move('OUT_CLOUD');
  assert.equal(refused.status, 409);
  assert.match(refused.body.message, /on the floor/);
  assert.equal((await move('IN_CLOUD')).status, 409);
  assert.equal((await admin.patch(`/sorting/${code}`, { tags: [], version: await versionOf() })).status, 200);

  const ballot = await startBid(3);
  await admin.post(`/vote/ballots/${ballot.id}/open`);
  await RushSeason.updateOne({ _id: season._id }, { $set: { floorRusheeId: null } });
  const during = await move('OUT_CLOUD');
  assert.equal(during.status, 409);
  assert.match(during.body.message, /vote in progress/);
  assert.equal(await columnOf(3), 'MID_CLOUD');

  await admin.post(`/vote/ballots/${ballot.id}/close`);
  assert.equal((await move('MID_CLOUD')).status, 200);

  await admin.post('/vote/ballots', { kind: 'inCloud' });
  assert.equal((await admin.patch(`/sorting/${rushees[0].anonCode}`, { column: 'OUT_CLOUD', version: 0 })).status, 409);
  await admin.post('/vote/skip');
  assert.equal((await admin.patch(`/sorting/${rushees[0].anonCode}`, { column: 'OUT_CLOUD', version: 0 })).status, 200);
});

test('the presenter gets the shared summary for the rushee on the floor', async () => {
  const empty = await admin.get('/vote/present');
  assert.equal(empty.status, 200, empty.body.message);
  assert.deepEqual(empty.body.data, { floorId: null, hidden: true, stage: null, sections: [] });
  await admin.put(`/seasons/${season._id}/releases`, { bidcom: true });
  await RushBidcomReview.create({
    seasonId: season._id,
    rusheeId: rushees[3]._id,
    anonCode: rushees[3].anonCode,
    sections: { summary: { value: 'Strong case interview, asked good questions.', rev: 1 } },
  });
  await admin.post('/vote/floor', { rusheeId: id(3) });
  const shown = (await admin.get('/vote/present')).body.data;
  assert.equal(shown.floorId, id(3));
  assert.deepEqual(shown.stage, { key: 'open', label: 'Open nights' });
  assert.deepEqual(shown.sections, [{ key: 'summary', label: 'Summary', value: 'Strong case interview, asked good questions.' }]);
  assert.deepEqual(leaks(shown), []);
});

test('the runner and presenter get score averages for the rushee on the floor; brothers never do', async () => {
  const [a, b, c] = await makeUsers('brother', 3);
  const rusheeId = rushees[3]._id;
  await RushComment.create([
    { seasonId: season._id, rusheeId, authorId: a.id, nightId: 'night1', text: 'Strong in groups.', ratings: { whyAkpsi: 4, oneOnOne: 2, group: null, professionalism: 5 } },
    { seasonId: season._id, rusheeId, authorId: b.id, nightId: 'night1', text: 'Quiet at first.', ratings: { whyAkpsi: 3, oneOnOne: null, group: null, professionalism: 4 } },
    { seasonId: season._id, rusheeId, authorId: a.id, nightId: 'night2', text: 'Asked great questions.', ratings: { whyAkpsi: 5, oneOnOne: 3 } },
    { seasonId: season._id, rusheeId, authorId: c.id, nightId: 'night2', text: 'Did not talk to them.', ratings: { whyAkpsi: null } },
    { seasonId: season._id, rusheeId: rushees[4]._id, authorId: c.id, nightId: 'night1', text: 'Someone else.', ratings: { whyAkpsi: 1, oneOnOne: 1 } },
  ]);

  assert.equal((await stateOf(admin)).scores, null);
  const floored = await admin.post('/vote/floor', { rusheeId: id(3) });
  assert.equal(floored.status, 200, floored.body.message);
  const expected = {
    min: 1,
    max: 5,
    categories: [
      { key: 'whyAkpsi', label: 'Why AKPsi', average: 4 },
      { key: 'oneOnOne', label: '1:1 Interactions', average: 2.5 },
      { key: 'group', label: 'Group Interactions', average: null },
      { key: 'professionalism', label: 'Professionalism', average: 4.5 },
    ],
    overall: 3.7,
    comments: 4,
    raters: 2,
  };
  assert.deepEqual(floored.body.data.scores, expected);
  assert.deepEqual((await stateOf(admin)).scores, expected);

  const ballot = await startBid(3);
  await timer(ballot.id, { action: 'start' });
  assert.deepEqual((await stateOf(admin)).scores, expected);
  const seen = [await brother.get('/vote/state'), await brother.get('/vote/state?since=0')];
  await admin.post(`/vote/ballots/${ballot.id}/open`);
  seen.push(await brother.get('/vote/state'));
  seen.forEach((res) => {
    assert.equal(res.status, 200, res.body.message);
    assert.equal(res.body.data.floor.id, id(3));
    assert.deepEqual(keysIn(res.body).filter((key) => ['scores', 'average', 'overall', 'raters'].includes(key)), []);
  });
});

test('the runner and presenter get night attendance and PIS status for the rushee on the floor; brothers never do', async () => {
  await RushPisInterview.deleteMany({});
  const checker = await makeUser('brother');
  await RushAttendance.create([
    { seasonId: season._id, rusheeId: rushees[3]._id, nightId: 'night2', checkedInBy: checker.id, method: 'qr' },
    { seasonId: season._id, rusheeId: rushees[4]._id, nightId: 'night1', checkedInBy: checker.id, method: 'search' },
  ]);
  const at = new Date();
  await RushPisInterview.create({ seasonId: season._id, rusheeId: rushees[3]._id, slotId: rushees[3]._id, startsAt: at, endsAt: at, status: 'noShow' });

  assert.equal((await stateOf(admin)).attendance, null);
  const floored = await admin.post('/vote/floor', { rusheeId: id(3) });
  assert.equal(floored.status, 200, floored.body.message);
  const expected = {
    nights: [
      { id: 'night1', name: 'Night 1', attended: false },
      { id: 'night2', name: 'Night 2', attended: true },
    ],
    pis: 'noShow',
  };
  assert.deepEqual(floored.body.data.attendance, expected);
  assert.deepEqual((await stateOf(admin)).attendance, expected);

  const ballot = await startBid(3);
  const seen = [await brother.get('/vote/state'), await brother.get('/vote/state?since=0')];
  await admin.post(`/vote/ballots/${ballot.id}/open`);
  seen.push(await brother.get('/vote/state'));
  seen.forEach((res) => {
    assert.equal(res.status, 200, res.body.message);
    assert.equal(res.body.data.floor.id, id(3));
    assert.deepEqual(keysIn(res.body).filter((key) => ['attendance', 'attended', 'pis'].includes(key)), []);
  });
  await admin.post(`/vote/ballots/${ballot.id}/close`);

  await admin.post('/vote/floor', { rusheeId: id(4) });
  assert.deepEqual((await stateOf(admin)).attendance, {
    nights: [
      { id: 'night1', name: 'Night 1', attended: true },
      { id: 'night2', name: 'Night 2', attended: false },
    ],
    pis: null,
  });
  await RushPisInterview.deleteMany({});
});

test('midterm engine: a 50%+1 vote then a chained 2/3 vote, results not sealed', async () => {
  const pledgeUser = await makeUser('pledge');
  const voters = await makeUsers('brother', 2);
  const vote = (ballotId, choices) =>
    Promise.all([brother, ...voters.map((v) => as(app, v))].map((client, i) => client.post('/vote', { ballotId, choice: choices[i] })));

  const first = await admin.post('/vote/ballots', { kind: 'midterm', userId: pledgeUser.id, motion: 'openDiscussion' });
  assert.equal(first.status, 201, first.body.message);
  const open = first.body.data.ballot;
  assert.equal(open.status, 'discussion');
  assert.equal((await admin.post(`/vote/ballots/${open.id}/open`)).status, 200);
  assert.equal(open.sealed, false);
  assert.deepEqual(open.threshold, { num: 1, den: 2, strict: true });
  assert.equal(open.subject.type, 'pledge');
  assert.equal((await admin.post('/vote/ballots', { kind: 'midterm', userId: pledgeUser.id, motion: 'extendPip', stipulations: 'Two mock interviews', parentBallotId: open.id })).status, 409);
  await vote(open.id, ['yes', 'yes', 'no']);
  const closedFirst = (await admin.post(`/vote/ballots/${open.id}/close`)).body.data;
  assert.deepEqual(closedFirst.closed.result, { yes: 2, no: 1, abstain: 0, passed: true });
  assert.deepEqual(closedFirst.lastClosed.result, { yes: 2, no: 1, abstain: 0, passed: true });

  const second = await admin.post('/vote/ballots', {
    kind: 'midterm',
    userId: pledgeUser.id,
    motion: 'extendPip',
    stipulations: 'Two mock interviews',
    parentBallotId: open.id,
    discussionMinutes: 3,
  });
  assert.equal(second.status, 201, second.body.message);
  const chained = second.body.data.ballot;
  assert.equal(chained.status, 'discussion');
  assert.equal(chained.parentBallotId, open.id);
  assert.deepEqual(chained.threshold, { num: 2, den: 3, strict: false });
  assert.match(chained.motionText, /a PIP on the stipulations: Two mock interviews$/);
  await admin.post(`/vote/ballots/${chained.id}/open`);
  await vote(chained.id, ['yes', 'no', 'no']);
  const closedSecond = (await admin.post(`/vote/ballots/${chained.id}/close`)).body.data;
  assert.deepEqual(closedSecond.closed.result, { yes: 1, no: 2, abstain: 0, passed: false });

  const failedParent = await admin.post('/vote/ballots', { kind: 'midterm', userId: pledgeUser.id, motion: 'extendPip', stipulations: 'x', parentBallotId: chained.id });
  assert.equal(failedParent.status, 409);
  assert.equal((await admin.post('/vote/ballots', { kind: 'midterm', userId: pledgeUser.id, motion: 'nope' })).status, 400);
});

test('voting settings validate and save', async () => {
  const bad = await admin.put(`/seasons/${season._id}`, { voting: { bidThreshold: { num: 4, den: 3 } } });
  assert.equal(bad.status, 400);
  const res = await admin.put(`/seasons/${season._id}`, { voting: { bidThreshold: { num: 3, den: 4, strict: false }, discussionMinutes: 5 } });
  assert.equal(res.status, 200, res.body.message);
  assert.deepEqual(res.body.data.voting.bidThreshold, { num: 3, den: 4, strict: false });
  assert.equal(res.body.data.voting.discussionMinutes, 5);
  assert.equal(res.body.data.voting.sealedResults, true);
});
