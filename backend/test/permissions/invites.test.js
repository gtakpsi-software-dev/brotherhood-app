const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, makeOwner, as, setRushAudience, RushSeason } = require('./helpers');
const Rushee = require('../../src/rush/models/Rushee');
const RushAudit = require('../../src/rush/models/RushAudit');
const { intake } = require('../../src/rush/intake');
const { nightOf } = require('../../src/rush/meetingNight');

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
  const season = await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027, status: 'live', bidCommittee: [member.id, chair.id, runner.id], bidcomNights: [{ date: nightOf(), stage: 'open', groups: [{ n: 1, leadId: member.id, memberIds: [member.id] }] }] });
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

test('invitee emails need rush.pii or admin; bid committee and pledges are refused', async () => {
  await setRushAudience('everyone');
  const owner = as(app, await makeOwner());
  const [member, chair, privacy] = [await makeUser('brother'), await makeUser('brother'), await makeUser('brother')];
  const [admin, pledge] = [await makeUser('admin'), await makeUser('pledge')];
  const season = await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027, status: 'live', bidCommittee: [member.id, chair.id, pledge.id] });
  await intake().Registration.collection.insertMany(
    [1, 2, 3].map((n) => ({ seasonId: String(season._id), email: `Sample${n}@Example.com`, firstName: 'Sample', lastName: `Rushee${n}`, checkinToken: `tok000000000000000000${n}`, createdAt: new Date() }))
  );
  await owner.post('/groups', { name: 'Bid chair', permissions: ['rush.bidcom.manage'], members: [chair.id] });
  await owner.post('/groups', { name: 'Rushee info', permissions: ['rush.pii'], members: [privacy.id] });

  const list = (await rush(member).get('/bidcom/invites')).body.data;
  assert.equal(list.canCopyEmails, false);
  assert.equal((await rush(admin).get('/bidcom/invites')).body.data.canCopyEmails, true);
  const codes = list.rushees.map((r) => r.code).sort();
  await rush(chair).put(`/bidcom/invites/pis/${codes[0]}`, { invited: true });
  await rush(chair).put(`/bidcom/invites/pis/${codes[1]}`, { invited: true });
  await rush(chair).post('/bidcom/invites/pis/publish');
  await rush(chair).put(`/bidcom/invites/pis/${codes[2]}`, { invited: true });

  const path = '/bidcom/invites/pis/emails';
  for (const user of [member, chair, pledge]) assert.equal((await rush(user).get(path)).status, 403);
  for (const user of [admin, privacy]) {
    const res = await rush(user).get(path);
    assert.equal(res.status, 200, res.body.message);
    assert.equal(res.body.data.count, 2);
    assert.equal(res.body.data.emails.length, 2);
    res.body.data.emails.forEach((email) => assert.match(email, /^sample\d@example\.com$/));
  }
  assert.deepEqual((await rush(admin).get('/bidcom/invites/closedNight/emails')).body.data, { stage: 'closedNight', count: 0, emails: [] });
  assert.equal((await rush(admin).get('/bidcom/invites/nope/emails')).status, 404);
  assert.equal(await RushAudit.countDocuments({ action: 'invite.emails' }), 3);
});
