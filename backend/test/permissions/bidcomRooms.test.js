const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, makeOwner, as, setRushAudience, RushSeason } = require('./helpers');
const Rushee = require('../../src/rush/models/Rushee');
const RushBidcomReview = require('../../src/rush/models/RushBidcomReview');
const RushQuickVote = require('../../src/rush/models/RushQuickVote');
const RushBidcomPresence = require('../../src/rush/models/RushBidcomPresence');
const { intake } = require('../../src/rush/intake');
const { nightOf } = require('../../src/rush/meetingNight');

let app;

before(async () => {
  app = await start();
  await Promise.all([RushQuickVote.init(), RushBidcomPresence.init(), RushBidcomReview.init(), Rushee.init()]);
});
after(stop);
beforeEach(async () => {
  await reset();
  await Promise.all([
    Rushee.deleteMany({}),
    RushBidcomReview.deleteMany({}),
    RushQuickVote.deleteMany({}),
    RushBidcomPresence.deleteMany({}),
    intake().Registration.collection.deleteMany({}),
  ]);
});

const rush = (user) => as(app, user, '/api/rush');

const world = async () => {
  await setRushAudience('everyone');
  const owner = as(app, await makeOwner());
  const [member, lead, chair, brother, pledge] = await Promise.all(['brother', 'brother', 'brother', 'brother', 'pledge'].map((role) => makeUser(role)));
  const admin = await makeUser('admin');
  const season = await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027, status: 'live', bidCommittee: [member.id, lead.id, pledge.id] });
  await intake().Registration.collection.insertMany(
    [1, 2].map((n) => ({ seasonId: String(season._id), email: `sample${n}@example.com`, firstName: 'Sample', lastName: `Rushee${n}`, checkinToken: `tok000000000000000000${n}`, createdAt: new Date() }))
  );
  await owner.post('/groups', { name: 'Bid chair', permissions: ['rush.bidcom.manage'], members: [chair.id] });
  return { season, date: nightOf(season), member, lead, chair, brother, pledge, admin };
};

const nightBody = (w) => ({ stage: 'open', groups: [{ leadId: w.lead.id, memberIds: [w.lead.id, w.member.id] }] });

test('only chairs and admins set up the rooms; members read them; outsiders and pledges get nothing', async () => {
  const w = await world();
  const path = `/bidcom/nights/${w.date}`;
  for (const user of [w.member, w.lead, w.brother, w.pledge]) assert.equal((await rush(user).put(path, nightBody(w))).status, 403);
  const saved = await rush(w.chair).put(path, nightBody(w));
  assert.equal(saved.status, 200, saved.body.message);
  assert.ok(saved.body.data.people.length >= 5);
  assert.equal((await rush(w.admin).put(path, nightBody(w))).status, 200);

  const read = await rush(w.member).get('/bidcom/nights');
  assert.equal(read.status, 200, read.body.message);
  assert.equal(read.body.data.canManage, false);
  assert.deepEqual(read.body.data.people, []);
  assert.equal((await rush(w.chair).get('/bidcom/nights')).body.data.canManage, true);
  assert.equal((await rush(w.brother).get('/bidcom/nights')).status, 403);
  assert.equal((await rush(w.pledge).get('/bidcom/nights')).status, 403);
  assert.equal((await rush(w.member).delete(path)).status, 403);
  assert.equal((await rush(w.chair).delete(path)).status, 200);
});

test('quick votes and discussed marks: only the lead starts votes, chairs and admins can end them and mark, members vote, outsiders and pledges are out', async () => {
  const w = await world();
  await rush(w.admin).put(`/bidcom/nights/${w.date}`, nightBody(w));
  const code = (await rush(w.member).get('/bidcom/rushees')).body.data.rushees[0].code;
  const start = (user, extra = {}) => rush(user).post('/bidcom/votes', { code, kind: 'pisInvite', ...extra });

  for (const user of [w.member, w.brother, w.pledge]) assert.equal((await start(user)).status, 403);
  for (const user of [w.brother, w.pledge]) assert.equal((await rush(user).get('/bidcom/room')).status, 403);

  const opened = await start(w.lead);
  assert.equal(opened.status, 201, opened.body.message);
  const id = opened.body.data.votes[0].id;
  assert.equal((await rush(w.chair).get('/bidcom/room')).body.data.votes[0].id, id);
  for (const user of [w.brother, w.pledge, w.chair, w.admin]) assert.equal((await rush(user).post(`/bidcom/votes/${id}/cast`, { choice: 'yes' })).status, 403);
  assert.equal((await rush(w.member).post(`/bidcom/votes/${id}/cast`, { choice: 'yes' })).status, 200);
  for (const user of [w.member, w.brother, w.pledge]) assert.equal((await rush(user).post(`/bidcom/votes/${id}/end`)).status, 403);
  assert.equal((await rush(w.chair).post(`/bidcom/votes/${id}/end`)).status, 200);

  for (const user of [w.chair, w.admin]) {
    assert.equal((await start(user)).status, 403);
    assert.equal((await start(user, { group: 1 })).status, 403);
  }
  assert.equal((await start(w.lead)).status, 201);
  const second = (await rush(w.admin).get('/bidcom/room')).body.data.votes[0];
  assert.equal(second.canEnd, true);
  assert.equal((await rush(w.admin).post(`/bidcom/votes/${second.id}/end`)).status, 200);

  const mark = (user, body = {}) => rush(user).post(`/bidcom/rushees/${code}/discussed`, body);
  for (const user of [w.member, w.brother, w.pledge]) assert.equal((await mark(user)).status, 403);
  assert.equal((await mark(w.lead)).status, 200);
  for (const user of [w.member, w.brother, w.pledge]) assert.equal((await rush(user).delete(`/bidcom/rushees/${code}/discussed`)).status, 403);
  assert.equal((await rush(w.chair).delete(`/bidcom/rushees/${code}/discussed`)).status, 200);
  assert.equal((await mark(w.admin)).status, 400);
  assert.equal((await mark(w.admin, { group: 1 })).status, 200);

  assert.equal((await rush(w.member).put(`/seasons/${w.season._id}/bidcom-criteria`, { criteria: [{ key: 'in', label: 'In', points: [] }] })).status, 403);
  assert.equal((await rush(w.chair).put(`/seasons/${w.season._id}/bidcom-criteria`, { criteria: [{ key: 'in', label: 'In', points: [] }] })).status, 200);
});
