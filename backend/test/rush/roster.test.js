const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {
  start, stop, reset, makeUser, setRushAudience, as, liveSeason, savePhoto, register, binary, PNG, RushSeason, Rushee, intake,
} = require('./helpers');
const RushPisInterview = require('../../src/rush/models/RushPisInterview');

let app;
let season;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  season = await liveSeason();
});

const CONTACT = ['email', 'phone', 'housing'];

test('live summary shows nights, tonight, rubric and my permissions', async () => {
  const brother = as(app, await makeUser('brother'));
  const res = await brother.get('/live');
  assert.equal(res.status, 200);
  const data = res.body.data;
  assert.equal(data.season.name, 'Spring 2027');
  assert.equal(data.commentNightId, 'night1');
  assert.equal(data.checkinNightId, 'night1');
  assert.equal(data.tonightId, 'night1');
  assert.deepEqual(data.season.rubric.categories.map((c) => c.key), ['whyAkpsi', 'oneOnOne', 'group', 'professionalism']);
  assert.equal(data.season.commentVisibility, 'afterOwn');
  assert.deepEqual(data.permissions, ['rush.checkin', 'rush.comment', 'rush.view']);
  assert.equal(data.canManage, false);
  assert.deepEqual(data.myPis, { assigned: 0, upcoming: 0 });
  assert.equal(data.voteLive, false);
  const night = data.season.nights[0];
  assert.equal(new Date(night.commentClosesAt).getTime(), new Date(night.endsAt).getTime() + 6 * 60 * 60 * 1000);

  const admin = await as(app, await makeUser('admin')).get('/live');
  assert.deepEqual(admin.body.data.permissions, [
    'rush.bidcom', 'rush.bidcom.manage', 'rush.bidcom.write', 'rush.checkin', 'rush.comment', 'rush.manage', 'rush.pii', 'rush.pis.manage',
    'rush.release', 'rush.sorting.edit', 'rush.sorting.view', 'rush.view', 'rush.vote.run',
  ]);
});

test('live counts my PIS interviews and says when a bid vote is running', async () => {
  await RushPisInterview.deleteMany({});
  const user = await makeUser('brother');
  const other = await makeUser('brother');
  const brother = as(app, user);
  const at = new Date();
  const interview = (interviewerIds, status, seasonId = season._id) => ({ seasonId, rusheeId: new mongoose.Types.ObjectId(), slotId: new mongoose.Types.ObjectId(), startsAt: at, endsAt: at, interviewerIds, status });
  await RushPisInterview.create([
    interview([user.id, other.id], 'scheduled'),
    interview([user.id], 'completed'),
    interview([other.id], 'scheduled'),
    interview([user.id], 'scheduled', new mongoose.Types.ObjectId()),
  ]);

  const res = await brother.get('/live');
  assert.equal(res.status, 200, res.body.message);
  assert.deepEqual(res.body.data.myPis, { assigned: 2, upcoming: 1 });
  assert.equal(res.body.data.voteLive, false);

  await RushSeason.updateOne({ _id: season._id }, { $set: { floorRusheeId: new mongoose.Types.ObjectId() } });
  assert.equal((await brother.get('/live')).body.data.voteLive, true);
  await RushPisInterview.deleteMany({});
});

test('live is empty without a live season, and other routes are 404', async () => {
  await RushSeason.updateOne({ _id: season._id }, { $set: { status: 'closed' } });
  const brother = as(app, await makeUser('brother'));
  const res = await brother.get('/live');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.season, null);
  assert.equal((await brother.get('/rushees')).status, 404);
});

test('roster rows are created once with sequential rush numbers', async () => {
  const first = await register(season._id);
  const second = await register(season._id);
  await register('another-season');
  const brother = as(app, await makeUser('brother'));

  const res = await brother.get('/rushees');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.map((r) => [r.lastName, r.rushNumber]), [[first.lastName, 1], [second.lastName, 2]]);
  assert.deepEqual((await brother.get('/rushees')).body.data.map((r) => r.rushNumber), [1, 2]);
  assert.equal(await Rushee.countDocuments(), 2);

  const third = await register(season._id);
  const again = await brother.get('/rushees');
  assert.deepEqual(again.body.data.map((r) => [r.lastName, r.rushNumber]), [[first.lastName, 1], [second.lastName, 2], [third.lastName, 3]]);
});

test('concurrent first reads give unique rush numbers without duplicates', async () => {
  for (let i = 0; i < 25; i += 1) await register(season._id);
  const brother = as(app, await makeUser('brother'));
  const responses = await Promise.all(Array.from({ length: 10 }, () => brother.get('/rushees')));
  responses.forEach((res) => {
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 25);
    assert.ok(res.body.data.every((r) => Number.isInteger(r.rushNumber)));
  });
  const rows = await Rushee.find().lean();
  assert.equal(rows.length, 25);
  const numbers = rows.map((r) => r.rushNumber).sort((a, b) => a - b);
  assert.equal(new Set(numbers).size, 25);
  assert.deepEqual(numbers, Array.from({ length: 25 }, (_, i) => i + 1));
});

test('roster hides contact fields from brothers and shows them to rush admins', async () => {
  await register(season._id, { pisAssigned: { startsAt: new Date('2027-02-05T17:00:00Z') } });
  const brother = as(app, await makeUser('brother'));
  const list = await brother.get('/rushees');
  const [row] = list.body.data;
  CONTACT.forEach((key) => assert.equal(key in row, false, key));
  assert.equal('checkinToken' in row, false);
  assert.equal('exposure' in row, false);
  const detail = await brother.get(`/rushees/${row.id}`);
  CONTACT.forEach((key) => assert.equal(key in detail.body.data.rushee, false, key));
  assert.equal(detail.body.data.rushee.pisStartsAt, '2027-02-05T17:00:00.000Z');

  const admin = as(app, await makeUser('admin'));
  const [adminRow] = (await admin.get('/rushees')).body.data;
  assert.equal(adminRow.phone, '4045550100');
  const adminDetail = await admin.get(`/rushees/${row.id}`);
  assert.equal(adminDetail.body.data.rushee.housing, 'North Ave');
});

test('roster search filters by name', async () => {
  await register(season._id, { firstName: 'George', lastName: 'Burdell' });
  await register(season._id, { firstName: 'Buzz', lastName: 'Yellowjacket' });
  const brother = as(app, await makeUser('brother'));
  assert.deepEqual((await brother.get('/rushees?q=geo bur')).body.data.map((r) => r.firstName), ['George']);
  assert.deepEqual((await brother.get('/rushees?q=b')).body.data.length, 2);
  assert.equal((await brother.get('/rushees?q=.*')).body.data.length, 0);
  assert.equal((await brother.get('/rushees?extra=1')).status, 400);
});

test('photos stream only for registrations in the live season', async () => {
  const fileId = await savePhoto();
  await register(season._id, { photo: { fileId, contentType: 'image/png', updatedAt: new Date() } });
  const brother = as(app, await makeUser('brother'));
  const [row] = (await brother.get('/rushees')).body.data;
  assert.equal(row.hasPhoto, true);
  const res = await binary(brother.get(`/rushees/${row.id}/photo`));
  assert.equal(res.status, 200);
  assert.equal(res.headers['content-type'], 'image/png');
  assert.match(res.headers['cache-control'], /^private/);
  assert.deepEqual(res.body, PNG);

  const otherSeason = await RushSeason.create({ name: 'Fall 2026', term: 'Fall', year: 2026, status: 'closed' });
  const old = await register(otherSeason._id, { photo: { fileId, contentType: 'image/png', updatedAt: new Date() } });
  const stray = await Rushee.create({ seasonId: otherSeason._id, intakeId: old._id, rushNumber: 1 });
  assert.equal((await brother.get(`/rushees/${stray._id}/photo`)).status, 404);
  assert.equal((await brother.get(`/rushees/${stray._id}`)).status, 404);
  assert.equal((await brother.get(`/rushees/${new mongoose.Types.ObjectId()}/photo`)).status, 404);
  assert.equal((await brother.get('/rushees/not-an-id')).status, 404);
});

test('withdrawn rushees drop out of the roster', async () => {
  const reg = await register(season._id);
  const brother = as(app, await makeUser('brother'));
  const [row] = (await brother.get('/rushees')).body.data;
  await intake().Registration.collection.deleteOne({ _id: reg._id });
  assert.equal((await brother.get('/rushees')).body.data.length, 0);
  assert.equal((await brother.get(`/rushees/${row.id}`)).status, 404);
});
