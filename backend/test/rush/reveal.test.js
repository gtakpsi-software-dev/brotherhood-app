const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, Rushee, RushSeason, RushBallot } = require('./helpers');

let app;
let season;
let admin;
let brother;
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
  admin = as(app, await makeUser('admin'));
  brother = as(app, await makeUser('brother'));
  pledge = as(app, await makeUser('pledge'));
  await admin.get('/vote/queue');
  rushees = await Rushee.find({ seasonId: season._id }).sort({ rushNumber: 1 }).lean();
  await place([0, 1, 2], 'IN_CLOUD');
  await place([3], 'MID_CLOUD');
  await place([4], 'OUT_CLOUD');
});

const place = (indexes, column) => Rushee.updateMany({ _id: { $in: indexes.map((i) => rushees[i]._id) } }, { $set: { 'sort.column': column } });

const id = (index) => String(rushees[index]._id);
const stateOf = async (client = brother) => (await client.get('/vote/state')).body.data;
const stepOf = async (client = brother) => (await stateOf(client)).reveal;
const cursor = (body, client = admin) => client.post('/vote/reveal/cursor', body);

const ok = async (pending) => {
  const res = await pending;
  assert.ok(res.status < 300, `${res.status} ${res.body.message}`);
  return res.body.data;
};

const decide = async (body, choice) => {
  const ballot = (await ok(admin.post('/vote/ballots', body))).ballot;
  await ok(admin.post(`/vote/ballots/${ballot.id}/open`));
  if (choice) await ok(brother.post('/vote', { ballotId: ballot.id, choice }));
  await ok(admin.post(`/vote/ballots/${ballot.id}/close`));
  return ballot;
};

const bid = (index, choice) => decide({ kind: 'bid', rusheeId: id(index) }, choice);
const inCloud = (choice) => decide({ kind: 'inCloud' }, choice);
const startReveal = () => ok(admin.post('/vote/reveal/start'));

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

const sealedEverywhere = async () => {
  for (const client of [admin, brother]) assert.deepEqual(leaks(await stateOf(client)), []);
  assert.deepEqual(leaks((await admin.get('/vote/present')).body), []);
};

test('the cursor steps through bid results in close order, then the In cloud, then the pledge class', async () => {
  await bid(4, 'no');
  await bid(3, 'yes');
  assert.equal((await cursor({ action: 'next' })).status, 409);
  assert.equal(await stepOf(), null);

  const started = await startReveal();
  assert.deepEqual(started.cursor, { step: 0, shown: false, total: 4 });
  const first = await stepOf();
  assert.deepEqual([first.step, first.total, first.kind, first.shown, first.rushee.id], [0, 4, 'bid', false, id(4)]);
  assert.equal(first.rushee.firstName, 'Sample');
  assert.ok('major' in first.rushee && 'classYear' in first.rushee && 'pronouns' in first.rushee);

  const before = (await stateOf(admin)).version;
  const moved = await ok(cursor({ action: 'next' }));
  assert.deepEqual(moved.cursor, { step: 1, shown: false, total: 4 });
  assert.ok((await stateOf(admin)).version > before);
  assert.equal((await stepOf()).rushee.id, id(3));

  await ok(cursor({ action: 'next' }));
  assert.equal((await stepOf()).kind, 'inCloud');
  await ok(cursor({ action: 'next' }));
  assert.equal((await stepOf()).kind, 'pledgeClass');
  assert.equal((await cursor({ action: 'next' })).status, 409);

  await ok(cursor({ action: 'back' }));
  assert.equal((await stepOf()).kind, 'inCloud');
  await ok(cursor({ action: 'jump', step: 0 }));
  assert.equal((await stepOf()).rushee.id, id(4));
  assert.equal((await cursor({ action: 'back' })).status, 409);

  await ok(cursor({ action: 'show' }));
  assert.equal((await stepOf()).shown, true);
  assert.equal((await cursor({ action: 'show' })).status, 409);
  await ok(cursor({ action: 'jump', step: 0 }));
  assert.equal((await stepOf()).shown, true);
  await ok(cursor({ action: 'next' }));
  await ok(cursor({ action: 'back' }));
  assert.equal((await stepOf()).shown, false);

  const refused = [
    { action: 'jump', step: 4 },
    { action: 'jump', step: -1 },
    { action: 'jump', step: 1.5 },
    { action: 'jump', step: '1' },
    { action: 'jump' },
    { action: 'next', step: 2 },
    { action: 'skip' },
    {},
  ];
  for (const body of refused) assert.equal((await cursor(body)).status, 400, JSON.stringify(body));
  assert.deepEqual((await RushSeason.findById(season._id).lean()).reveal, { step: 0, shown: false });
});

test('a bid result is hidden from every screen until the runner shows it', async () => {
  await bid(3, 'yes');
  await bid(4, 'no');
  await startReveal();
  await sealedEverywhere();

  await ok(cursor({ action: 'show' }));
  const shown = await stepOf();
  assert.deepEqual([shown.rushee.id, shown.shown, shown.passed], [id(3), true, true]);
  assert.equal((await stepOf(admin)).passed, true);

  await ok(cursor({ action: 'next' }));
  await sealedEverywhere();
  assert.equal('passed' in (await stepOf()), false);
  await ok(cursor({ action: 'show' }));
  assert.equal((await stepOf()).passed, false);
});

test('only the newest vote per rushee is a step and counts toward the pledge class', async () => {
  await bid(3, 'yes');
  await bid(4, 'yes');
  await ok(admin.post('/vote/floor', { rusheeId: id(3) }));
  await bid(3, 'no');
  await inCloud('no');
  const started = await startReveal();
  assert.equal(started.cursor.total, 4);
  assert.deepEqual(started.results.map((r) => r.rushee.id), [id(4), id(3)]);

  await ok(cursor({ action: 'jump', step: 1 }));
  await ok(cursor({ action: 'show' }));
  const step = await stepOf();
  assert.deepEqual([step.rushee.id, step.passed], [id(3), false]);

  await ok(cursor({ action: 'jump', step: 3 }));
  await ok(cursor({ action: 'show' }));
  assert.deepEqual((await stepOf()).rushees.map((r) => r.id), [id(4)]);
});

test('the In cloud step shows its vote state and hides the result until closed and shown', async () => {
  await startReveal();
  const none = await stepOf();
  assert.deepEqual([none.kind, none.total, none.status, none.ballotId], ['inCloud', 2, 'none', null]);
  assert.match(none.motionText, /In cloud \(3 rushees\)/);
  assert.deepEqual(none.rushees.map((r) => r.id).sort(), [id(0), id(1), id(2)].sort());
  assert.equal((await cursor({ action: 'show' })).status, 409);

  const ballot = (await ok(admin.post('/vote/ballots', { kind: 'inCloud' }))).ballot;
  assert.deepEqual([(await stepOf()).status, (await stepOf()).ballotId], ['discussion', ballot.id]);
  assert.equal((await cursor({ action: 'show' })).status, 409);

  await ok(admin.post(`/vote/ballots/${ballot.id}/open`));
  await ok(brother.post('/vote', { ballotId: ballot.id, choice: 'yes' }));
  const open = await stateOf(admin);
  assert.equal(open.reveal.status, 'open');
  assert.equal(open.ballot.votesIn, 1);
  assert.equal((await cursor({ action: 'show' })).status, 409);
  await sealedEverywhere();

  await ok(cursor({ action: 'next' }));
  const early = await cursor({ action: 'show' });
  assert.equal(early.status, 409);
  assert.match(early.body.message, /In cloud/);
  await ok(cursor({ action: 'back' }));

  await ok(admin.post(`/vote/ballots/${ballot.id}/close`));
  assert.equal((await stepOf()).status, 'closed');
  await sealedEverywhere();
  await ok(cursor({ action: 'show' }));
  assert.equal((await stepOf()).passed, true);
  assert.equal((await stepOf(admin)).passed, true);
});

test('with nobody in the In cloud there is nothing to show there, and the pledge class still shows', async () => {
  await place([0, 1, 2], 'OUT_CLOUD');
  await bid(3, 'yes');
  await startReveal();
  await ok(cursor({ action: 'jump', step: 1 }));
  const empty = await stepOf();
  assert.deepEqual([empty.kind, empty.rushees], ['inCloud', []]);
  assert.equal((await cursor({ action: 'show' })).status, 409);
  await ok(cursor({ action: 'next' }));
  await ok(cursor({ action: 'show' }));
  assert.deepEqual((await stepOf()).rushees.map((r) => r.id), [id(3)]);
});

test('the pledge class lists every bid, including a passed In cloud, only once shown', async () => {
  await bid(3, 'yes');
  await bid(4, 'no');
  await startReveal();
  await inCloud('yes');
  await ok(cursor({ action: 'jump', step: 3 }));
  const hidden = await stepOf();
  assert.deepEqual([hidden.kind, hidden.title, 'rushees' in hidden], ['pledgeClass', 'Spring 2027', false]);
  await sealedEverywhere();

  await ok(cursor({ action: 'show' }));
  for (const client of [admin, brother]) {
    const shown = await stepOf(client);
    assert.deepEqual(shown.rushees.map((r) => [r.id, r.via]), [[id(3), 'bid'], [id(0), 'inCloud'], [id(1), 'inCloud'], [id(2), 'inCloud']]);
    assert.ok(shown.rushees.every((r) => r.firstName === 'Sample' && 'hasPhoto' in r));
  }
  const full = (await admin.get('/vote/reveal')).body.data;
  assert.deepEqual(full.bids.map((b) => b.id), (await stepOf()).rushees.map((r) => r.id));
});

test('a failed In cloud vote can be run again until outcomes are saved; a passed one cannot', async () => {
  await bid(3, 'yes');
  await startReveal();
  await ok(cursor({ action: 'jump', step: 1 }));
  const failed = await inCloud();
  await ok(cursor({ action: 'show' }));
  assert.equal((await stepOf()).passed, false);

  const again = (await ok(admin.post('/vote/ballots', { kind: 'inCloud' }))).ballot;
  assert.notEqual(again.id, failed.id);
  assert.equal(await RushBallot.countDocuments({ kind: 'inCloud' }), 1);
  const step = await stepOf();
  assert.deepEqual([step.shown, step.status, 'passed' in step], [false, 'discussion', false]);
  await ok(admin.post(`/vote/ballots/${again.id}/open`));
  await ok(brother.post('/vote', { ballotId: again.id, choice: 'yes' }));
  await ok(admin.post(`/vote/ballots/${again.id}/close`));
  assert.equal((await admin.post('/vote/ballots', { kind: 'inCloud' })).status, 409);

  const saved = await ok(admin.post('/vote/finalize'));
  assert.deepEqual(saved.bids.map((b) => [b.id, b.via]), [[id(3), 'bid'], [id(0), 'inCloud'], [id(1), 'inCloud'], [id(2), 'inCloud']]);
  assert.deepEqual((await Rushee.find({ outcome: 'bid' }).lean()).map((r) => String(r._id)).sort(), [0, 1, 2, 3].map(id).sort());
});

test('once outcomes are saved, a failed In cloud vote stays failed', async () => {
  await startReveal();
  await inCloud('no');
  await ok(admin.post('/vote/finalize'));
  const late = await admin.post('/vote/ballots', { kind: 'inCloud' });
  assert.equal(late.status, 409);
  assert.match(late.body.message, /already saved/);
  assert.equal(await RushBallot.countDocuments({ kind: 'inCloud', 'result.passed': false }), 1);
});

test('only the vote runner moves the cursor; brothers and pledges are refused', async () => {
  await bid(3, 'yes');
  await startReveal();
  const bodies = [{ action: 'next' }, { action: 'back' }, { action: 'show' }, { action: 'jump', step: 1 }];
  for (const body of bodies) {
    assert.equal((await cursor(body, brother)).status, 403);
    assert.equal((await cursor(body, pledge)).status, 403);
  }
  assert.equal((await pledge.get('/vote/state')).status, 403);
  assert.equal((await brother.get('/vote/reveal')).status, 403);
  assert.deepEqual((await RushSeason.findById(season._id).lean()).reveal, { step: 0, shown: false });
  assert.equal((await stepOf()).shown, false);
});
