const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, Rushee } = require('./helpers');
const { nextTimer, timerFor } = require('../../src/rush/voting');

let app;
let admin;
let brother;
let rusheeId;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  const season = await liveSeason({ sorting: { columns: undefined, tags: [], brothersCanView: true } });
  await register(season._id);
  admin = as(app, await makeUser('admin'));
  brother = as(app, await makeUser('brother'));
  await admin.get('/vote/queue');
  const rushee = await Rushee.findOne({ seasonId: season._id }).lean();
  await Rushee.updateOne({ _id: rushee._id }, { $set: { 'sort.column': 'MID_CLOUD' } });
  rusheeId = String(rushee._id);
});

const startBid = async () => {
  const res = await admin.post('/vote/ballots', { kind: 'bid', rusheeId });
  assert.equal(res.status, 201, res.body.message);
  return res.body.data.ballot;
};
const timer = (id, body, client = admin) => client.post(`/vote/ballots/${id}/timer`, body);

test('timer math: 15-second steps never go below zero, and a typed time only lands when stopped', () => {
  const now = new Date('2027-02-01T20:00:00Z');
  const base = timerFor(7);
  assert.equal(nextTimer(base, { action: 'adjust', seconds: 15 }, now).remainingMs, 7 * 60 * 1000 + 15000);
  assert.equal(nextTimer(base, { action: 'adjust', seconds: -15 }, now).remainingMs, 7 * 60 * 1000 - 15000);
  assert.equal(nextTimer({ ...base, remainingMs: 10000 }, { action: 'adjust', seconds: -15 }, now).remainingMs, 0);
  const running = { ...base, runningSince: new Date(now.getTime() - 60000) };
  const stepped = nextTimer(running, { action: 'adjust', seconds: 15 }, now);
  assert.equal(stepped.remainingMs, 6 * 60 * 1000 + 15000);
  assert.equal(stepped.runningSince, now);
  assert.equal(nextTimer(running, { action: 'set', seconds: 90 }, now), null);
  assert.equal(nextTimer({ ...base, paused: true }, { action: 'set', seconds: 90 }, now).remainingMs, 90000);
});

test('the runner steps and types the time; validation and permissions hold', async () => {
  const ballot = await startBid();
  const up = (await timer(ballot.id, { action: 'adjust', seconds: 15 })).body.data.ballot.timer;
  assert.equal(up.remainingMs, 7 * 60 * 1000 + 15000);
  const typed = await timer(ballot.id, { action: 'set', seconds: 150 });
  assert.equal(typed.status, 200, typed.body.message);
  assert.equal(typed.body.data.ballot.timer.remainingMs, 150000);

  await timer(ballot.id, { action: 'start' });
  assert.equal((await timer(ballot.id, { action: 'set', seconds: 60 })).status, 409);
  assert.equal((await timer(ballot.id, { action: 'adjust', seconds: -15 })).status, 200);
  await timer(ballot.id, { action: 'pause' });
  assert.equal((await timer(ballot.id, { action: 'set', seconds: 60 })).status, 200);

  for (const body of [
    { action: 'adjust' },
    { action: 'adjust', seconds: 0 },
    { action: 'adjust', seconds: 601 },
    { action: 'adjust', seconds: 1.5 },
    { action: 'set', seconds: -1 },
    { action: 'set', seconds: 3601 },
    { action: 'start', seconds: 15 },
    { action: 'add', minutes: 1, seconds: 15 },
  ]) {
    assert.equal((await timer(ballot.id, body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await timer(ballot.id, { action: 'adjust', seconds: 15 }, brother)).status, 403);
});
