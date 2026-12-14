const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const h = require('./helpers');

describe('pis', () => {
  let t;
  let token;
  let email;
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
    n += 1;
    email = `pis${n}@example.edu`;
    token = await t.register(email);
  });

  const save = (slots, flexWindow = false, as = token) =>
    t.as(as).put('/v1/me/pis/availability').send({ slotIds: slots.map((slot) => String(slot._id)), flexWindow });
  const stored = async () => (await h.models.Registration.findOne({ email }).lean()).pis;
  const assign = (changes) => h.models.Registration.collection.updateOne({ email }, { $set: changes });
  const ASSIGNED = {
    startsAt: new Date(Date.now() + 48 * h.HOUR),
    endsAt: new Date(Date.now() + 48 * h.HOUR + 30 * 60 * 1000),
    locationText: 'Room 100, table 4',
    publishedAt: new Date(),
  };

  it('lists slots with availability and no counts', async () => {
    const open = await h.createSlot({ startsInHours: 48 });
    const full = await h.createSlot({ startsInHours: 50, capacity: 2, booked: 2 });
    const soon = await h.createSlot({ startsInHours: 6 });
    const fallback = await h.createSlot({ startsInHours: 72, fallback: true });
    await h.createSlot({ startsInHours: 60, closed: true });
    await h.createSlot({ startsInHours: -2 });
    await h.createSlot({ startsInHours: 40, seasonId: 'another-season' });

    const res = await t.as(token).get('/v1/pis/slots').expect(200);
    const byId = Object.fromEntries(res.body.slots.map((slot) => [slot.id, slot]));
    assert.equal(res.body.slots.length, 4);
    assert.equal(byId[String(open._id)].available, true);
    assert.equal(byId[String(full._id)].available, true);
    assert.equal(byId[String(soon._id)].available, false);
    assert.equal(byId[String(fallback._id)].fallback, true);
    assert.equal(byId[String(fallback._id)].available, true);
    assert.equal(byId[String(open._id)].fallback, false);
    for (const slot of res.body.slots) {
      assert.deepEqual(Object.keys(slot).sort(), ['available', 'endsAt', 'fallback', 'id', 'startsAt']);
    }
    assert.ok(!/booked|capacity/.test(JSON.stringify(res.body)));
    const sorted = [...res.body.slots].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
    assert.deepEqual(res.body.slots, sorted);
  });

  it('saves availability, including fallback slots and the flex window', async () => {
    const a = await h.createSlot({ startsInHours: 48 });
    const b = await h.createSlot({ startsInHours: 50 });
    const fallback = await h.createSlot({ startsInHours: 72, fallback: true });
    const res = await save([a, b, fallback], true).expect(200);
    const reg = res.body.registration;
    assert.deepEqual(reg.pis.availability, [a, b, fallback].map((slot) => String(slot._id)));
    assert.equal(reg.pis.flexWindow, true);
    assert.ok(reg.pis.updatedAt);
    assert.equal(reg.pisAssigned, null);
    assert.equal(reg.pisEditable, true);
    assert.ok(!('pisReopenedAt' in reg));

    const pis = await stored();
    assert.equal(pis.availability.length, 3);
    for (const id of pis.availability) assert.ok(id instanceof mongoose.Types.ObjectId);
    assert.equal(pis.flexWindow, true);

    const me = await t.as(token).get('/v1/me').expect(200);
    assert.deepEqual(me.body.registration, reg);
  });

  it('replaces availability, drops duplicates and clears on an empty list', async () => {
    const a = await h.createSlot({ startsInHours: 48 });
    const b = await h.createSlot({ startsInHours: 50 });
    await save([a, b], true).expect(200);
    const res = await t
      .as(token)
      .put('/v1/me/pis/availability')
      .send({ slotIds: [String(b._id), String(b._id), String(b._id).toUpperCase()], flexWindow: false })
      .expect(200);
    assert.deepEqual(res.body.registration.pis.availability, [String(b._id)]);
    assert.equal(res.body.registration.pis.flexWindow, false);

    const cleared = await save([]).expect(200);
    assert.equal(cleared.body.registration.pis, null);
    assert.equal(await stored(), null);
  });

  it('validates the body and refuses unusable slots without saving', async () => {
    const good = await h.createSlot({ startsInHours: 48 });
    const closed = await h.createSlot({ startsInHours: 52, closed: true });
    const other = await h.createSlot({ startsInHours: 54, seasonId: 'another-season' });
    const soon = await h.createSlot({ startsInHours: 6 });
    const past = await h.createSlot({ startsInHours: -2 });
    await save([good], true).expect(200);
    const before = await stored();

    const id = String(good._id);
    const tooMany = Array.from({ length: 101 }, (_, i) => i.toString(16).padStart(24, '0'));
    const bodies = [
      {},
      { slotIds: [id] },
      { flexWindow: true },
      { slotIds: id, flexWindow: false },
      { slotIds: ['abc'], flexWindow: false },
      { slotIds: [{ $ne: null }], flexWindow: false },
      { slotIds: [id], flexWindow: 'yes' },
      { slotIds: [id], flexWindow: false, extra: 1 },
      { slotIds: tooMany, flexWindow: false },
    ];
    for (const body of bodies) await t.as(token).put('/v1/me/pis/availability').send(body).expect(400);

    for (const slot of [closed, other, soon, past, { _id: '65f0000000000000000000ff' }]) {
      const res = await save([good, slot]).expect(400);
      assert.match(res.body.message, /isn't available anymore/);
    }
    assert.deepEqual(await stored(), before);
  });

  it('locks availability after availabilityClosesAt unless a manager reopened it', async () => {
    const a = await h.createSlot({ startsInHours: 48 });
    await save([a]).expect(200);
    const closesAt = new Date(Date.now() - h.HOUR);
    await h.setSeason({ 'pis.availabilityClosesAt': closesAt });
    const pub = await t.api().get('/v1/season').expect(200);
    assert.equal(pub.body.season.pis.availabilityClosesAt, closesAt.toISOString());
    const me = await t.as(token).get('/v1/me').expect(200);
    assert.equal(me.body.registration.pisEditable, false);
    const res = await save([a], true).expect(403);
    assert.match(res.body.message, /availability is closed/);
    assert.equal((await stored()).flexWindow, false);

    await assign({ pisReopenedAt: new Date() });
    const reopened = await t.as(token).get('/v1/me').expect(200);
    assert.equal(reopened.body.registration.pisEditable, true);
    assert.ok(!('pisReopenedAt' in reopened.body.registration));
    await save([a], true).expect(200);
    assert.equal((await stored()).flexWindow, true);

    await h.setSeason({ 'pis.availabilityClosesAt': new Date(Date.now() + h.HOUR) });
    await assign({ pisReopenedAt: null });
    await save([a], false).expect(200);
  });

  it('locks availability once an interview is assigned, even when reopened earlier', async () => {
    const a = await h.createSlot({ startsInHours: 48 });
    await save([a]).expect(200);
    await assign({ pisAssigned: ASSIGNED, pisReopenedAt: new Date() });
    const res = await save([a], true).expect(403);
    assert.match(res.body.message, /already set/);
    assert.equal((await stored()).flexWindow, false);
  });

  it('locks availability for everyone once the schedule is published, unless a manager reopened them', async () => {
    const a = await h.createSlot({ startsInHours: 48 });
    await save([a]).expect(200);
    await h.setSeason({ 'pis.schedulePublishedAt': new Date() });
    const pub = await t.api().get('/v1/season').expect(200);
    assert.ok(!('schedulePublishedAt' in pub.body.season.pis));
    assert.ok(!/schedulePublished/.test(JSON.stringify(pub.body)));
    const me = (await t.as(token).get('/v1/me').expect(200)).body.registration;
    assert.equal(me.pisEditable, false);
    assert.equal(me.pisAssigned, null);
    assert.deepEqual(me.pis.availability, [String(a._id)]);
    assert.ok(!/schedulePublished|invite/i.test(JSON.stringify(me)));
    const res = await save([a], true).expect(403);
    assert.match(res.body.message, /availability is closed/);
    assert.equal((await stored()).flexWindow, false);
    await t.as(token).get('/v1/pis/slots').expect(200);

    await assign({ pisReopenedAt: new Date() });
    assert.equal((await t.as(token).get('/v1/me').expect(200)).body.registration.pisEditable, true);
    await save([a], true).expect(200);
    assert.equal((await stored()).flexWindow, true);
  });

  it('shows the assigned interview on /me to a PIS invitee', async () => {
    const a = await h.createSlot({ startsInHours: 48 });
    await save([a]).expect(200);
    await h.invitePis(email);
    await assign({ pisAssigned: ASSIGNED });
    const me = await t.as(token).get('/v1/me').expect(200);
    const reg = me.body.registration;
    assert.deepEqual(reg.pisAssigned, {
      startsAt: ASSIGNED.startsAt.toISOString(),
      endsAt: ASSIGNED.endsAt.toISOString(),
      locationText: ASSIGNED.locationText,
      publishedAt: ASSIGNED.publishedAt.toISOString(),
    });
    assert.equal(reg.pisEditable, false);
    assert.deepEqual(reg.pis.availability, [String(a._id)]);
  });

  it('locks availability when the season is closed', async () => {
    const a = await h.createSlot({ startsInHours: 48 });
    await h.setSeason({ status: 'closed' });
    await save([a]).expect(403);
    const me = await t.as(token).get('/v1/me').expect(200);
    assert.equal(me.body.registration.pisEditable, false);
    assert.equal(await stored(), null);
  });

  it('requires a registration', async () => {
    const a = await h.createSlot();
    const stranger = await t.signIn(`nopis${n}@example.edu`);
    const res = await save([a], false, stranger).expect(404);
    assert.equal(res.body.message, "You haven't registered yet.");
    const slots = await t.as(stranger).get('/v1/pis/slots').expect(404);
    assert.equal(slots.body.message, "You haven't registered yet.");
    assert.equal(await h.models.Registration.countDocuments({ email: `nopis${n}@example.edu` }), 0);
  });

  it('no longer accepts the old booking routes', async () => {
    const a = await h.createSlot();
    await t.as(token).put('/v1/me/pis').send({ slotId: String(a._id), flexWindow: false }).expect(404);
    await t.as(token).delete('/v1/me/pis').expect(404);
    assert.equal((await h.models.PisSlot.findById(a._id).lean()).booked, 0);
  });
});
