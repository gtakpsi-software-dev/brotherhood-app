const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, makeUsers, setRushAudience, as, liveSeason, register, Rushee, RushSeason, RushBallot } = require('./helpers');
const { User } = require('../../src/models');

let app;
let season;
let admin;
let adminUser;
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
  season = await liveSeason({ sorting: { columns: undefined, tags: [], brothersCanView: true } });
  for (let i = 0; i < 5; i += 1) await register(season._id);
  adminUser = await makeUser('admin');
  admin = as(app, adminUser);
  brotherUser = await makeUser('brother');
  brother = as(app, brotherUser);
  pledge = as(app, await makeUser('pledge'));
  await admin.get('/vote/queue');
  rushees = await Rushee.find({ seasonId: season._id }).sort({ rushNumber: 1 }).lean();
  await place([0, 1, 2], 'IN_CLOUD');
  await place([3], 'MID_CLOUD');
  await place([4], 'OUT_CLOUD');
  for (const [i, rank] of ['a1', 'a2', 'a3', 'b1', 'c1'].entries()) await Rushee.updateOne({ _id: rushees[i]._id }, { $set: { 'sort.rank': rank } });
});

const place = (indexes, column) => Rushee.updateMany({ _id: { $in: indexes.map((i) => rushees[i]._id) } }, { $set: { 'sort.column': column } });
const id = (index) => String(rushees[index]._id);
const columnOf = async (index) => (await Rushee.findById(rushees[index]._id).lean()).sort;
const stateOf = async (client = brother, since) => (await client.get(`/vote/state${since === undefined ? '' : `?since=${since}`}`)).body.data;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ok = async (pending, status = 200) => {
  const res = await pending;
  assert.equal(res.status, status, res.body.message);
  return res.body.data;
};

const openBid = async (index = 3) => {
  const ballot = (await ok(admin.post('/vote/ballots', { kind: 'bid', rusheeId: id(index) }), 201)).ballot;
  await ok(admin.post(`/vote/ballots/${ballot.id}/open`));
  return ballot;
};

test('a cast never moves the version brothers poll on; the runner and presenter still see the count', async () => {
  const ballot = await openBid();
  const before = await stateOf();
  const runnerBefore = await stateOf(admin);
  const seasonVersion = (await RushSeason.findById(season._id).lean()).voteVersion;
  assert.equal(before.stamp, String(before.version));
  assert.equal(before.ballot.votesIn, undefined);
  assert.equal(runnerBefore.ballot.votesIn, 0);

  const voters = await makeUsers('brother', 5);
  for (const v of voters) await ok(as(app, v).post('/vote', { ballotId: ballot.id, choice: 'yes' }));

  assert.equal((await RushSeason.findById(season._id).lean()).voteVersion, seasonVersion);
  const polled = await stateOf(brother, before.stamp);
  assert.equal(polled.unchanged, true);
  assert.equal(polled.version, before.version);

  const runner = await stateOf(admin, runnerBefore.stamp);
  assert.equal(runner.unchanged, undefined);
  assert.equal(runner.version, runnerBefore.version);
  assert.equal(runner.ballot.votesIn, 5);
  assert.equal((await stateOf(admin, runner.stamp)).unchanged, true);

  await wait(1100);
  const later = await stateOf(admin, runner.stamp);
  assert.equal(later.unchanged, true);
  await ok(as(app, (await makeUsers('brother', 1))[0]).post('/vote', { ballotId: ballot.id, choice: 'no' }));
  await wait(1100);
  assert.equal((await stateOf(admin, runner.stamp)).ballot.votesIn, 6);
  assert.equal((await stateOf(brother, before.stamp)).unchanged, true);

  await ok(admin.post(`/vote/ballots/${ballot.id}/close`));
  const after = await stateOf(brother, before.stamp);
  assert.notEqual(after.version, before.version);
  assert.equal(after.ballot, null);
});

test('myVote is per brother, survives a cache refresh, follows changes and clears on close', async () => {
  const ballot = await openBid();
  const other = as(app, await makeUser('brother'));
  assert.equal((await stateOf()).myVote, null);
  await ok(brother.post('/vote', { ballotId: ballot.id, choice: 'yes' }));
  assert.equal((await stateOf()).myVote, 'yes');
  assert.equal((await stateOf(other)).myVote, null);
  await wait(1100);
  assert.equal((await stateOf()).myVote, 'yes');
  assert.equal((await stateOf(other)).myVote, null);
  await ok(brother.post('/vote', { ballotId: ballot.id, choice: 'no' }));
  assert.equal((await stateOf()).myVote, 'no');
  await wait(1100);
  assert.equal((await stateOf()).myVote, 'no');
  assert.equal((await stateOf(admin)).ballot.votesIn, 1);
  assert.equal((await stateOf(admin)).myVote, null);
  await ok(admin.post(`/vote/ballots/${ballot.id}/close`));
  assert.equal((await stateOf()).myVote, null);
  assert.equal((await RushBallot.findById(ballot.id).lean()).votes, undefined);
});

test('a vote that races the close is either counted or refused, never lost or left linked', async () => {
  const ballot = await openBid();
  const voters = await makeUsers('brother', 40);
  const casts = voters.map((v, i) => as(app, v).post('/vote', { ballotId: ballot.id, choice: i % 2 ? 'yes' : 'no' }));
  const closing = admin.post(`/vote/ballots/${ballot.id}/close`);
  const results = await Promise.all(casts);
  assert.equal((await closing).status, 200);
  const accepted = results.filter((r) => r.status === 200).length;
  results.filter((r) => r.status !== 200).forEach((r) => assert.equal(r.status, 409));
  const saved = await RushBallot.findById(ballot.id).lean();
  assert.equal(saved.result.yes + saved.result.no, accepted);
  assert.equal(saved.votes, undefined);
});

const floorIn = async (index = 0) => ok(admin.post('/vote/floor', { rusheeId: id(index) }));

test('anonymous mid: one call per brother, a count for the runner, nothing about who', async () => {
  await floorIn(0);
  const tappers = await makeUsers('brother', 3);
  for (const t of tappers) assert.deepEqual(await ok(as(app, t).post('/vote/mid-call', { rusheeId: id(0) })), { called: true });
  await ok(as(app, tappers[0]).post('/vote/mid-call', { rusheeId: id(0) }));

  const runner = await stateOf(admin);
  assert.equal(runner.midCalls, 3);
  assert.equal(runner.midOpen, true);
  const mine = await stateOf(as(app, tappers[1]));
  assert.equal(mine.myMidCall, true);
  assert.equal(mine.midCalls, undefined);
  assert.equal((await stateOf()).myMidCall, false);

  const saved = await RushSeason.findById(season._id).lean();
  assert.equal(saved.midCall.keys.length, 3);
  const responses = [
    runner,
    mine,
    await stateOf(),
    (await admin.get('/vote/queue')).body,
    (await admin.get(`/seasons/${season._id}`)).body,
    (await admin.get('/live')).body,
    (await brother.get('/live')).body,
    saved,
  ];
  const text = JSON.stringify(responses);
  tappers.forEach((t) => assert.equal(text.includes(t.id), false));
  assert.equal(JSON.stringify(responses.slice(0, -1)).includes(saved.midCall.keys[0]), false);
});

test('mid calls: pledges and brothers who cannot see rush cannot call, and only while armed', async () => {
  await floorIn(0);
  assert.equal((await pledge.post('/vote/mid-call', { rusheeId: id(0) })).status, 403);
  assert.equal((await brother.post('/vote/mid-call', { rusheeId: id(1) })).status, 409);
  assert.equal((await brother.post('/vote/mid-call/dismiss')).status, 403);
  assert.equal((await brother.post('/vote/mid-call', { rusheeId: 'nope' })).status, 400);
  await ok(admin.post('/vote/floor', { rusheeId: id(3) }));
  assert.equal((await brother.post('/vote/mid-call', { rusheeId: id(3) })).status, 409);
  await floorIn(0);
  await ok(admin.put(`/seasons/${season._id}`, { voting: { anonymousMid: false } }));
  const off = await stateOf();
  assert.equal(off.settings.anonymousMid, false);
  assert.equal(off.midOpen, false);
  assert.equal((await brother.post('/vote/mid-call', { rusheeId: id(0) })).status, 409);
  await ok(admin.put(`/seasons/${season._id}`, { voting: { anonymousMid: true } }));
  assert.equal((await stateOf()).midOpen, true);
  await setRushAudience('admins');
  assert.equal((await brother.post('/vote/mid-call', { rusheeId: id(0) })).status, 404);
});

test('dismiss clears every call and re-arms phones; a new floor clears unconfirmed calls', async () => {
  await floorIn(0);
  const before = await stateOf();
  await ok(brother.post('/vote/mid-call', { rusheeId: id(0) }));
  assert.equal((await stateOf()).myMidCall, true);
  const dismissed = await ok(admin.post('/vote/mid-call/dismiss'));
  assert.equal(dismissed.midCalls, 0);
  assert.equal((await RushSeason.findById(season._id).lean()).midCall, null);
  const after = await stateOf(brother, before.stamp);
  assert.notEqual(after.version, before.version);
  assert.equal(after.myMidCall, false);
  assert.equal(after.midOpen, true);
  await ok(brother.post('/vote/mid-call', { rusheeId: id(0) }));
  assert.equal((await stateOf(admin)).midCalls, 1);

  await floorIn(1);
  assert.equal((await stateOf(admin)).midCalls, 0);
  assert.equal((await RushSeason.findById(season._id).lean()).midCall, null);
  await floorIn(0);
  assert.equal((await stateOf(admin)).midCalls, 0);
  assert.equal((await stateOf()).myMidCall, false);
});

test('confirming a called mid moves the rushee to Mid, stamps it, clears the calls and lets the next rushee up', async () => {
  await floorIn(0);
  await ok(brother.post('/vote/mid-call', { rusheeId: id(0) }));
  const confirmed = await ok(admin.post('/vote/mid', { rusheeId: id(0) }));
  assert.equal(confirmed.floor, null);
  assert.equal(confirmed.midCalls, 0);
  assert.equal(confirmed.lastMid.id, id(0));
  assert.equal(confirmed.undo.type, 'mid');
  assert.equal((await columnOf(0)).column, 'MID_CLOUD');
  assert.equal((await RushSeason.findById(season._id).lean()).midCall, null);
  const phone = await stateOf();
  assert.equal(phone.lastMid.id, id(0));
  assert.equal(phone.undo, undefined);

  const next = await floorIn(1);
  assert.equal(next.floor.id, id(1));
  assert.deepEqual(next.progress, { column: 'IN_CLOUD', position: 2, total: 3 });
});

test('no mid, next: skipping logs the cloud and the next rushee comes up; nothing advances over an open ballot', async () => {
  await floorIn(0);
  const skipped = await ok(admin.post('/vote/skip'));
  assert.equal(skipped.floor, null);
  assert.equal(skipped.undo.type, 'skip');
  const next = await floorIn(1);
  assert.deepEqual(next.progress, { column: 'IN_CLOUD', position: 2, total: 3 });
  const queue = await ok(admin.get('/vote/queue'));
  assert.equal(queue.log[0].type, 'skip');
  assert.equal(queue.log[0].rusheeId, id(0));

  const ballot = await openBid(3);
  assert.equal((await admin.post('/vote/floor', { rusheeId: id(4) })).status, 409);
  await ok(admin.post(`/vote/ballots/${ballot.id}/close`));
  const after = await floorIn(4);
  assert.deepEqual(after.progress, { column: 'OUT_CLOUD', position: 1, total: 1 });
});

test('undo a mid puts the rushee back in the In cloud at their old rank and on the floor', async () => {
  await floorIn(1);
  await ok(admin.post('/vote/mid', { rusheeId: id(1) }));
  assert.equal((await columnOf(1)).column, 'MID_CLOUD');
  await floorIn(2);
  assert.equal((await brother.post('/vote/undo', { rusheeId: id(1) })).status, 403);
  assert.equal((await admin.post('/vote/undo', { rusheeId: id(2) })).status, 409);

  const undone = await ok(admin.post('/vote/undo', { rusheeId: id(1) }));
  assert.equal(undone.floor.id, id(1));
  assert.equal(undone.undo, null);
  assert.equal(undone.lastMid, null);
  const sort = await columnOf(1);
  assert.equal(sort.column, 'IN_CLOUD');
  assert.equal(sort.rank, 'a2');
  assert.equal((await admin.post('/vote/undo', { rusheeId: id(1) })).status, 409);
  const queue = await ok(admin.get('/vote/queue'));
  assert.deepEqual(queue.columns[0].cards.map((c) => c.id), [id(0), id(1), id(2)]);
  assert.equal(queue.log[0].undone, true);

  await ok(admin.post('/vote/mid', { rusheeId: id(1) }));
  await floorIn(2);
  await ok(admin.post('/vote/skip'));
  assert.equal((await admin.post('/vote/undo', { rusheeId: id(1) })).status, 409);
  assert.equal((await columnOf(1)).column, 'MID_CLOUD');
});

test('undo a skip puts that rushee back on the floor; votes and late undos are refused', async () => {
  await floorIn(0);
  await ok(admin.post('/vote/skip'));
  await floorIn(1);
  await ok(admin.post('/vote/skip'));
  const undone = await ok(admin.post('/vote/undo', { rusheeId: id(1) }));
  assert.equal(undone.floor.id, id(1));
  assert.equal((await stateOf()).floor.id, id(1));

  const ballot = await openBid(3);
  assert.equal((await admin.post('/vote/undo', { rusheeId: id(3) })).status, 409);
  await ok(admin.post(`/vote/ballots/${ballot.id}/close`));
  assert.equal((await admin.post('/vote/undo', { rusheeId: id(3) })).status, 409);

  await floorIn(2);
  await ok(admin.post('/vote/skip'));
  const log = (await RushSeason.findById(season._id).lean()).voteLog;
  await RushSeason.updateOne({ _id: season._id }, { $set: { [`voteLog.${log.length - 1}.at`]: new Date(Date.now() - 60000) } });
  assert.equal((await admin.post('/vote/undo', { rusheeId: id(2) })).status, 409);
});

test('the projector label counts through the cloud being worked', async () => {
  await floorIn(0);
  assert.deepEqual((await stateOf(admin)).progress, { column: 'IN_CLOUD', position: 1, total: 3 });
  assert.equal((await stateOf()).progress, undefined);
  await ok(admin.post('/vote/mid', { rusheeId: id(0) }));
  await floorIn(1);
  await ok(admin.post('/vote/skip'));
  await floorIn(2);
  assert.deepEqual((await stateOf(admin)).progress, { column: 'IN_CLOUD', position: 3, total: 3 });
  await ok(admin.post('/vote/skip'));
  await floorIn(0);
  assert.deepEqual((await stateOf(admin)).progress, { column: 'MID_CLOUD', position: 1, total: 2 });
  const ballot = await openBid(0);
  await ok(admin.post(`/vote/ballots/${ballot.id}/close`));
  await floorIn(3);
  assert.deepEqual((await stateOf(admin)).progress, { column: 'MID_CLOUD', position: 2, total: 2 });
});

test('poll reads reuse a recent sign-in check; writes and other reads always check again', async () => {
  const ballot = await openBid();
  assert.equal((await brother.get('/vote/state')).status, 200);
  await User.updateOne({ _id: brotherUser.id }, { $set: { isActive: false } });
  assert.equal((await brother.get('/vote/state')).status, 200);
  assert.equal((await brother.post('/vote', { ballotId: ballot.id, choice: 'yes' })).status, 401);
  assert.equal((await brother.post('/vote/mid-call', { rusheeId: id(0) })).status, 401);
  assert.equal((await brother.get('/live')).status, 401);
});
