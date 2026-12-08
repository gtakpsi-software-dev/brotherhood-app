const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;

before(async () => {
  app = await h.start();
});
after(h.stop);
beforeEach(h.reset);

const cast = async () => {
  const owner = await h.makeOwner();
  const people = {
    pledge: await h.makeUser('pledge'),
    brother: await h.makeUser('brother'),
    eventsChair: await h.makeUser('brother'),
    viewer: await h.makeUser('brother'),
    pointsChair: await h.makeUser('brother'),
    admin: await h.makeUser('admin'),
  };
  await h.grant(app, owner, 'Events', ['events.manage'], [people.eventsChair]);
  await h.grant(app, owner, 'Points viewers', ['points.view'], [people.viewer]);
  await h.grant(app, owner, 'Points chair', ['points.manage'], [people.pointsChair]);
  return people;
};

const expect = async (people, call, statuses) => {
  for (const [who, status] of Object.entries(statuses)) {
    const res = await call(h.as(app, people[who]));
    assert.equal(res.status, status, `${who}: ${res.status} ${res.body?.message || ''}`);
  }
};

test('features default to admins only', async () => {
  const brother = await h.makeUser('brother');
  const admin = await h.makeUser('admin');
  assert.equal((await h.as(app, brother).get('/points/me')).status, 404);
  assert.equal((await h.as(app, brother).get('/events')).status, 404);
  assert.equal((await h.as(app, admin).get('/points/me')).status, 200);
  assert.equal((await h.as(app, admin).get('/events')).status, 200);
});

test('points routes follow points.view and points.manage', async () => {
  await h.openFeatures();
  const people = await cast();
  const semester = await h.semester();
  const id = String(semester._id);

  await expect(people, (c) => c.get('/points/me'), { pledge: 200, brother: 200, eventsChair: 200, viewer: 200, pointsChair: 200, admin: 200 });
  await expect(people, (c) => c.get('/points/table'), { pledge: 403, brother: 403, eventsChair: 403, viewer: 200, pointsChair: 200, admin: 200 });
  await expect(people, (c) => c.get(`/points/semesters/${id}/members/${people.brother.id}`), { pledge: 403, brother: 403, viewer: 200, pointsChair: 200 });
  await expect(people, (c) => c.get(`/points/semesters/${id}/export`), { brother: 403, viewer: 403, pointsChair: 200, admin: 200 });
  await expect(people, (c) => c.put(`/points/semesters/${id}`, { finesNote: 'Due at the end of term.' }), { pledge: 403, viewer: 403, eventsChair: 403, pointsChair: 200, admin: 200 });
  await expect(people, (c) => c.post(`/points/semesters/${id}/match`, { text: 'Sample Member2' }), { brother: 403, viewer: 403, pointsChair: 200 });
  await expect(
    people,
    (c) => c.post('/points/entries', { semesterId: id, batchId: h.batchId(), userIds: [people.brother.id], points: 5, reason: 'Helped at tabling' }),
    { pledge: 403, brother: 403, eventsChair: 403, viewer: 403, pointsChair: 201, admin: 201 }
  );
  const created = await h.as(app, people.pointsChair).post('/points/semesters', { term: 'Fall', year: 2027 });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.status, 'closed');
  assert.equal((await h.as(app, people.viewer).post('/points/semesters', { term: 'Fall', year: 2028 })).status, 403);
});

test('event routes follow events.manage and hosts', async () => {
  await h.openFeatures();
  const people = await cast();
  const semester = await h.semester();
  const host = await h.makeUser('brother');
  const event = await h.event(semester._id, { hosts: [host.id] });
  people.host = host;
  const body = { name: 'Workshop', startsAt: new Date(Date.now() + h.HOUR).toISOString(), endsAt: new Date(Date.now() + 2 * h.HOUR).toISOString() };

  await expect(people, (c) => c.post('/events', body), { pledge: 403, brother: 403, viewer: 403, pointsChair: 403, eventsChair: 201, admin: 201 });
  await expect(people, (c) => c.get(`/events/${event._id}/roster`), { pledge: 403, brother: 403, pointsChair: 403, host: 200, eventsChair: 200, admin: 200 });
  await expect(people, (c) => c.get(`/events/${event._id}/screen`), { brother: 403, host: 200, eventsChair: 200 });
  await expect(people, (c) => c.put(`/events/${event._id}/attendance/${people.brother.id}`, { late: true }), { brother: 403, host: 200, eventsChair: 200 });
  await expect(people, (c) => c.put(`/events/${event._id}`, { ...body, name: 'Renamed' }), { host: 403, brother: 403, eventsChair: 200 });
  await expect(people, (c) => c.get('/events/people'), { brother: 403, eventsChair: 200 });

  const created = await h.ChapterEvent.findOne({ name: 'Workshop' }).lean();
  assert.equal(created.checkInOpensAt.getTime(), new Date(body.startsAt).getTime() - 30 * h.MINUTE);
  assert.equal(created.checkInClosesAt.getTime(), new Date(body.endsAt).getTime());
});

test('pledges only see events for them and never get grants', async () => {
  await h.openFeatures();
  const owner = await h.makeOwner();
  const pledge = await h.makeUser('pledge');
  await h.grant(app, owner, 'Everything', ['events.manage', 'points.manage', 'points.view'], [pledge]);
  const semester = await h.semester();
  const brothersOnly = await h.event(semester._id, { name: 'Brothers only', audience: 'brothers' });
  await h.event(semester._id, { name: 'Pledge workshop', audience: 'pledges' });
  await h.event(semester._id, { name: 'Open meeting', audience: 'everyone' });

  const client = h.as(app, pledge);
  assert.equal((await client.get('/points/table')).status, 403);
  assert.equal((await client.post('/events', { name: 'X', startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + h.HOUR).toISOString() })).status, 403);
  const names = (await client.get('/events')).body.data.events.map((e) => e.name).sort();
  assert.deepEqual(names, ['Open meeting', 'Pledge workshop']);
  assert.equal((await client.get(`/events/${brothersOnly._id}`)).status, 404);
  const me = (await client.get('/points/me')).body.data;
  assert.deepEqual(me.can, { view: false, manage: false, events: false });
});
