const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, HOUR, RushSeason, RushAttendance } = require('./helpers');

let app;
let season;
let reg;
let door;
let doorUser;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  doorUser = await makeUser('brother');
  season = await liveSeason();
  reg = await register(season._id, { firstName: 'George', lastName: 'Burdell' });
  door = as(app, doorUser);
});

test('a QR token resolves to the rushee card and tonight', async () => {
  const res = await door.get(`/checkin/token/${reg.checkinToken}`);
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.rushee.firstName, 'George');
  assert.equal(res.body.data.rushee.rushNumber, 1);
  assert.equal(res.body.data.night.id, 'night1');
  assert.equal(res.body.data.checkedIn, null);
  ['email', 'phone', 'housing', 'checkinToken'].forEach((key) => assert.equal(key in res.body.data.rushee, false));
});

test('unknown, malformed and other-season tokens are 404', async () => {
  assert.equal((await door.get('/checkin/token/AAAAAAAAAAAAAAAAAAAAAA')).status, 404);
  assert.equal((await door.get('/checkin/token/short')).status, 404);
  const old = await register('another-season');
  const res = await door.get(`/checkin/token/${old.checkinToken}`);
  assert.equal(res.status, 404);
  assert.equal(res.body.message, "This QR code isn't for this rush.");
});

test('checking in records who and how; a repeat is idempotent', async () => {
  const card = (await door.get(`/checkin/token/${reg.checkinToken}`)).body.data.rushee;
  const first = await door.post('/checkin', { rusheeId: card.id, method: 'qr' });
  assert.equal(first.status, 201, first.body.message);
  assert.equal(first.body.data.alreadyCheckedIn, false);
  assert.equal(first.body.data.checkedIn.method, 'qr');
  assert.equal(first.body.data.checkedIn.checkedInBy.id, doorUser.id);

  const again = await as(app, await makeUser('admin')).post('/checkin', { rusheeId: card.id });
  assert.equal(again.status, 200);
  assert.equal(again.body.data.alreadyCheckedIn, true);
  assert.equal(again.body.data.checkedIn.checkedInBy.id, doorUser.id);
  assert.equal(await RushAttendance.countDocuments(), 1);

  const scanned = await door.get(`/checkin/token/${reg.checkinToken}`);
  assert.equal(scanned.body.data.checkedIn.method, 'qr');

  const tonight = await door.get('/checkin/tonight');
  assert.equal(tonight.body.data.count, 1);
  assert.equal(tonight.body.data.recent[0].rushee.firstName, 'George');

  const [row] = (await door.get('/rushees')).body.data;
  assert.deepEqual(row.attendedNights, ['night1']);
});

test('identity comes from the session, never the body', async () => {
  const card = (await door.get(`/checkin/token/${reg.checkinToken}`)).body.data.rushee;
  const other = await makeUser('brother');
  assert.equal((await door.post('/checkin', { rusheeId: card.id, checkedInBy: other.id })).status, 400);
  assert.equal((await door.post('/checkin', { rusheeId: card.id, method: 'gtid' })).status, 400);
  assert.equal((await door.post('/checkin', { rusheeId: 'nope' })).status, 400);
});

test('search needs two letters and returns at most ten with check-in state', async () => {
  for (let i = 0; i < 12; i += 1) await register(season._id, { firstName: 'Buzz', lastName: `Jacket${i}` });
  assert.equal((await door.get('/checkin/search?q=g')).status, 400);
  const res = await door.get('/checkin/search?q=bu');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.results.length, 10);
  const george = (await door.get('/checkin/search?q=george')).body.data.results;
  assert.equal(george.length, 1);
  await door.post('/checkin', { rusheeId: george[0].id });
  const after = (await door.get('/checkin/search?q=george')).body.data.results;
  assert.equal(after[0].checkedIn.method, 'search');
});

test('check-in opens 30 minutes early and closes when the night ends', async () => {
  const card = (await door.get(`/checkin/token/${reg.checkinToken}`)).body.data.rushee;
  const shift = (offset) =>
    RushSeason.updateOne(
      { _id: season._id, 'nights.id': 'night1' },
      { $set: { 'nights.$.startsAt': new Date(Date.now() + offset), 'nights.$.endsAt': new Date(Date.now() + offset + 3 * HOUR) } }
    );
  await shift(20 * 60 * 1000);
  assert.equal((await door.post('/checkin', { rusheeId: card.id })).status, 201);
  await RushAttendance.deleteMany({});
  await shift(-4 * HOUR);
  const closed = await door.post('/checkin', { rusheeId: card.id });
  assert.equal(closed.status, 403);
  assert.equal(closed.body.message, 'Check-in is closed right now.');
});

test('only rush admins pick another night', async () => {
  const card = (await door.get(`/checkin/token/${reg.checkinToken}`)).body.data.rushee;
  assert.equal((await door.post('/checkin', { rusheeId: card.id, nightId: 'night2' })).status, 403);
  assert.equal((await door.post('/checkin', { rusheeId: card.id, nightId: 'night1' })).status, 201);
  const admin = as(app, await makeUser('admin'));
  const res = await admin.post('/checkin', { rusheeId: card.id, nightId: 'night2' });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.night.id, 'night2');
  assert.equal((await admin.post('/checkin', { rusheeId: card.id, nightId: 'nightX' })).status, 404);
});
