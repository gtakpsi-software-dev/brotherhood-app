const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, makeOwner, as, setRushAudience, RushSeason } = require('./helpers');
const Rushee = require('../../src/rush/models/Rushee');
const RushAudit = require('../../src/rush/models/RushAudit');
const { intake } = require('../../src/rush/intake');

let app;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await Promise.all([Rushee.deleteMany({}), RushAudit.deleteMany({}), intake().Registration.collection.deleteMany({})]);
});

const rush = (user) => as(app, user, '/api/rush');

test('invite publishing follows rush.bidcom.manage, not rush.manage', async () => {
  await setRushAudience('everyone');
  const owner = as(app, await makeOwner());
  const [member, chair, runner] = [await makeUser('brother'), await makeUser('brother'), await makeUser('brother')];
  const season = await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027, status: 'live', bidCommittee: [member.id, chair.id, runner.id] });
  await intake().Registration.collection.insertOne({
    seasonId: String(season._id),
    email: 'sample@example.com',
    firstName: 'Sample',
    lastName: 'Rushee',
    checkinToken: 'tok0000000000000000001',
    createdAt: new Date(),
  });
  await owner.post('/groups', { name: 'Bid chair', permissions: ['rush.bidcom.manage'], members: [chair.id] });
  await owner.post('/groups', { name: 'Rush', permissions: ['rush.manage'], members: [runner.id] });

  const list = await rush(member).get('/bidcom/invites');
  assert.equal(list.status, 200, list.body.message);
  assert.equal(list.body.data.canPublish, false);
  const code = list.body.data.rushees[0].code;
  assert.equal((await rush(member).put(`/bidcom/invites/pis/${code}`, { invited: true })).status, 200);

  assert.equal((await rush(member).post('/bidcom/invites/pis/publish')).status, 403);
  assert.equal((await rush(runner).post('/bidcom/invites/pis/publish')).status, 403);
  assert.equal((await rush(chair).get('/bidcom/invites')).body.data.canPublish, true);
  const published = await rush(chair).post('/bidcom/invites/pis/publish');
  assert.equal(published.status, 200, published.body.message);
  assert.equal(published.body.data.updated, 1);
});
