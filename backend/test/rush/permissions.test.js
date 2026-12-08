const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { start, stop, reset, makeUser, setRushAudience, as, RushSeason } = require('./helpers');

let app;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(reset);

test('signed-out requests get 401', async () => {
  const res = await request(app).get('/api/rush/seasons');
  assert.equal(res.status, 401);
});

test('pledges get 404 while rush is admins-only and 403 once it is on for everyone', async () => {
  const pledge = await makeUser('pledge');
  assert.equal((await as(app, pledge).get('/seasons')).status, 404);
  assert.equal((await as(app, pledge).get('/me')).status, 404);

  await setRushAudience('everyone');
  assert.equal((await as(app, pledge).get('/seasons')).status, 403);
  assert.equal((await as(app, pledge).get('/me')).status, 403);
  assert.equal((await as(app, pledge).post('/seasons', { term: 'Spring', year: 2027 })).status, 403);
});

test('pledges on the bid committee still get nothing', async () => {
  await setRushAudience('everyone');
  const pledge = await makeUser('pledge');
  const season = await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027, status: 'live', bidCommittee: [pledge.id] });
  assert.equal((await as(app, pledge).get(`/seasons/${season._id}`)).status, 403);
  assert.equal((await as(app, pledge).get('/bidcom/rushees')).status, 403);
});

test('a brother without staff access gets 403', async () => {
  await setRushAudience('everyone');
  const brother = await makeUser('brother');
  const season = await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027 });
  const client = as(app, brother);

  assert.equal((await client.get('/me')).body.data.canManage, false);
  assert.equal((await client.get('/seasons')).status, 403);
  assert.equal((await client.post('/seasons', { term: 'Fall', year: 2027 })).status, 403);
  assert.equal((await client.get(`/seasons/${season._id}`)).status, 403);
  assert.equal((await client.post(`/seasons/${season._id}/publish`)).status, 403);
  assert.equal((await client.get(`/seasons/${season._id}/registrations`)).status, 403);
});

test('a brother gets 404 while rush is admins-only', async () => {
  const brother = await makeUser('brother');
  assert.equal((await as(app, brother).get('/seasons')).status, 404);
});

test('bid committee members cannot manage seasons', async () => {
  await setRushAudience('everyone');
  const brother = await makeUser('brother');
  const season = await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027, status: 'live', bidCommittee: [brother.id] });
  const client = as(app, brother);
  const me = (await client.get('/me')).body.data;
  assert.equal(me.canManage, false);
  assert.equal(me.permissions['rush.bidcom'], true);
  assert.equal(me.permissions['rush.manage'], undefined);
  assert.equal((await client.get('/seasons')).status, 403);
  assert.equal((await client.get(`/seasons/${season._id}`)).status, 403);
  assert.equal((await client.post(`/seasons/${season._id}/nights/x/release`)).status, 403);
});

test('only admins change the bid committee, and the old staff lists are gone', async () => {
  await setRushAudience('everyone');
  const brother = await makeUser('brother');
  const other = await makeUser('brother');
  const pledge = await makeUser('pledge');
  const season = await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027, bidCommittee: [brother.id] });
  assert.equal((await as(app, brother).put(`/seasons/${season._id}/bid-committee`, { members: [brother.id, other.id] })).status, 403);
  const admin = as(app, await makeUser('admin'));
  assert.equal((await admin.put(`/seasons/${season._id}`, { staff: { rushAdmins: [brother.id] } })).status, 400);
  assert.equal((await admin.put(`/seasons/${season._id}/bid-committee`, { members: [pledge.id] })).status, 400);
  const saved = await admin.put(`/seasons/${season._id}/bid-committee`, { members: [brother.id, other.id, other.id] });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.data.bidCommittee, [brother.id, other.id]);
  assert.equal('staff' in saved.body.data, false);
});

test('admins can manage every season', async () => {
  const admin = await makeUser('admin');
  const client = as(app, admin);
  const me = (await client.get('/me')).body.data;
  assert.equal(me.canManage, true);
  ['rush.manage', 'rush.pis.manage', 'rush.release', 'rush.bidcom.manage', 'rush.pii', 'rush.vote.run'].forEach((p) => assert.equal(me.permissions[p], true, p));
  const created = await client.post('/seasons', { term: 'Spring', year: 2027 });
  assert.equal(created.status, 201);
  assert.equal((await client.get('/seasons')).status, 200);
  assert.equal((await client.get(`/seasons/${created.body.data.id}`)).status, 200);
});

test('unknown season ids are 404', async () => {
  const admin = await makeUser('admin');
  assert.equal((await as(app, admin).get('/seasons/not-an-id')).status, 404);
  assert.equal((await as(app, admin).get('/seasons/507f1f77bcf86cd799439011')).status, 404);
});
