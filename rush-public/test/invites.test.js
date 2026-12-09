const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

const CLOSED = {
  publishedAt: new Date(),
  name: 'Closed Night',
  startsAt: new Date(Date.now() + 6 * 24 * h.HOUR),
  endsAt: new Date(Date.now() + 6 * 24 * h.HOUR + 3 * h.HOUR),
  location: 'Scheller atrium',
  details: 'Business professional',
};

const night = (id, name, extra = {}) => ({
  id,
  name,
  startsAt: new Date(Date.now() + 3 * 24 * h.HOUR),
  endsAt: new Date(Date.now() + 3 * 24 * h.HOUR + 2 * h.HOUR),
  location: 'Student Center',
  details: '',
  ...extra,
});

describe('invites', () => {
  let t;
  let token;
  let email;
  let slot;
  let n = 0;

  before(async () => {
    await h.startDb();
    t = h.createHarness();
  });
  after(async () => {
    await t.close();
    await h.stopDb();
  });
  beforeEach(async () => {
    await h.clearDb();
    await h.seedSeason();
    slot = await h.createSlot({ startsInHours: 48 });
    n += 1;
    email = `person${n}@example.edu`;
    token = await t.register(email);
  });

  const me = async () => (await t.as(token).get('/v1/me').expect(200)).body.registration;
  const save = () => t.as(token).put('/v1/me/pis/availability').send({ slotIds: [String(slot._id)], flexWindow: false });

  const ASSIGNED = () => ({
    startsAt: slot.startsAt,
    endsAt: new Date(new Date(slot.startsAt).getTime() + 30 * 60 * 1000),
    locationText: 'Room 100',
    publishedAt: new Date(),
  });

  it('lets every registered rushee pick times without an invite and shows nothing invite-related', async () => {
    const slots = await t.as(token).get('/v1/pis/slots').expect(200);
    assert.deepEqual(slots.body.slots.map((x) => x.id), [String(slot._id)]);
    await save().expect(200);
    const reg = await me();
    assert.equal(reg.pisEditable, true);
    assert.deepEqual(reg.pis.availability, [String(slot._id)]);
    assert.equal(reg.pisAssigned, null);
    assert.ok(!('invites' in reg));
    assert.ok(!/invite|closed/i.test(JSON.stringify(reg)));
  });

  it('a closed night invite shows up on its own', async () => {
    await h.invite(email, { closedNight: CLOSED });
    await t.as(token).get('/v1/pis/slots').expect(200);
    await save().expect(200);
    const reg = await me();
    assert.equal(reg.pisEditable, true);
    assert.deepEqual(Object.keys(reg.invites), ['closedNight']);
    assert.deepEqual(reg.invites.closedNight, {
      publishedAt: CLOSED.publishedAt.toISOString(),
      name: CLOSED.name,
      startsAt: CLOSED.startsAt.toISOString(),
      endsAt: CLOSED.endsAt.toISOString(),
      location: CLOSED.location,
      details: CLOSED.details,
    });
  });

  it('a PIS invite stays invisible until a time is published', async () => {
    await save().expect(200);
    const before = await me();
    await h.invitePis(email);
    const invited = await me();
    assert.deepEqual(invited, before);
    assert.ok(!('invites' in invited));

    await h.models.Registration.collection.updateOne({ email }, { $set: { pisAssigned: ASSIGNED() } });
    const assigned = await me();
    assert.equal(assigned.pisAssigned.locationText, 'Room 100');
    assert.equal(assigned.pisEditable, false);
    assert.ok(!('invites' in assigned));
  });

  it('a published time without a PIS invite stays hidden and keeps availability locked', async () => {
    await save().expect(200);
    await h.models.Registration.collection.updateOne({ email }, { $set: { pisAssigned: ASSIGNED() } });
    const reg = await me();
    assert.equal(reg.pisAssigned, null);
    assert.equal(reg.pisEditable, false);
    assert.deepEqual(reg.pis.availability, [String(slot._id)]);
    await save().expect(403);
  });

  it('serves the PIS picking settings but never closed nights or schedule state on the public season', async () => {
    await h.setSeason({
      'pis.schedulePublishedAt': new Date(),
      nights: [
        night('open1', 'Night 1', { kind: 'open' }),
        night('event1', 'Cookie decorating', { kind: 'event' }),
        night('closed1', 'Final night', { kind: 'closed' }),
        night('legacy', 'Closed Night'),
        night('legacy2', 'Night 2'),
      ],
    });
    const res = await t.api().get('/v1/season').expect(200);
    const nights = res.body.season.nights;
    assert.deepEqual(
      nights.map((x) => [x.id, x.kind]),
      [
        ['open1', 'open'],
        ['event1', 'event'],
        ['legacy2', 'open'],
      ]
    );
    assert.deepEqual(res.body.season.pis, { intro: 'Sign up for a time.', locationText: 'Room 100', rescheduleCutoffHours: 12, flexWindowMinutes: 30, availabilityClosesAt: null });
    assert.ok(!/closed1|Final night|Closed Night|invite|schedulePublished/i.test(JSON.stringify(res.body)));
  });

  it('rejects the invite fields in rushee writes', async () => {
    await t.as(token).patch('/v1/me').send({ invites: { pis: { publishedAt: new Date() } } }).expect(400);
    assert.equal((await h.models.Registration.findOne({ email }).lean()).invites, undefined);
  });
});
