const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, makeOwner, as, setRushAudience, RushSeason } = require('./helpers');

let app;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(reset);

const rush = (user) => as(app, user, '/api/rush');

const slotRun = { date: '2027-02-05', startTime: '12:00', endTime: '13:00', lengthMinutes: 30, capacity: 4 };

test('a brother with rush.pis.manage manages PIS slots but cannot publish the season', async () => {
  await setRushAudience('everyone');
  const owner = as(app, await makeOwner());
  const brother = await makeUser('brother');
  const season = await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027 });
  const client = rush(brother);

  assert.equal((await client.get(`/seasons/${season._id}/slots`)).status, 403);
  await owner.post('/groups', { name: 'PIS', permissions: ['rush.pis.manage'], members: [brother.id] });

  assert.equal((await client.get(`/seasons/${season._id}/slots`)).status, 200);
  const generated = await client.post(`/seasons/${season._id}/slots/generate`, slotRun);
  assert.equal(generated.status, 201, generated.body.message);
  const [slot] = (await client.get(`/seasons/${season._id}/slots`)).body.data;
  assert.equal((await client.patch(`/slots/${slot.id}`, { capacity: 6 })).status, 200);

  assert.equal((await client.post(`/seasons/${season._id}/publish`)).status, 403);
  assert.equal((await client.get(`/seasons/${season._id}`)).status, 200);
  assert.equal((await client.put(`/seasons/${season._id}`, { name: 'Renamed' })).status, 403);
  assert.equal((await client.post('/seasons', { term: 'Fall', year: 2027 })).status, 403);
  assert.equal((await client.get(`/seasons/${season._id}/registrations`)).status, 403);
  const me = (await client.get('/me')).body.data;
  assert.equal(me.permissions['rush.pis.manage'], true);
  assert.equal(me.permissions['rush.manage'], undefined);
  assert.equal(me.canManage, false);
});

test('a pledge in a rush group still gets nothing from rush', async () => {
  await setRushAudience('everyone');
  const owner = as(app, await makeOwner());
  const pledge = await makeUser('pledge');
  const season = await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027 });
  await owner.post('/groups', { name: 'Rush', permissions: ['rush.manage', 'rush.pis.manage'], members: [pledge.id] });
  assert.equal((await rush(pledge).get(`/seasons/${season._id}/slots`)).status, 403);
  assert.equal((await rush(pledge).get('/seasons')).status, 403);
});

test('a brother with rush.manage runs seasons but not PIS contact details', async () => {
  await setRushAudience('everyone');
  const owner = as(app, await makeOwner());
  const brother = await makeUser('brother');
  const season = await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027 });
  await owner.post('/groups', { name: 'Rush', permissions: ['rush.manage'], members: [brother.id] });
  assert.equal((await rush(brother).get('/seasons')).status, 200);
  assert.equal((await rush(brother).get(`/seasons/${season._id}`)).status, 200);
  assert.equal((await rush(brother).get(`/seasons/${season._id}/registrations`)).status, 403);
  assert.equal((await rush(brother).put(`/seasons/${season._id}/bid-committee`, { members: [] })).status, 403);
});
