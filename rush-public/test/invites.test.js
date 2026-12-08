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

  it('refuses interview times without a PIS invite and shows nothing invite-related', async () => {
    const slots = await t.as(token).get('/v1/pis/slots').expect(403);
    assert.ok(!/slot|startsAt/.test(JSON.stringify(slots.body.message)));
    await save().expect(403);
    const reg = await me();
    assert.equal(reg.pisEditable, false);
    assert.equal(reg.pis, null);
    assert.equal(reg.pisAssigned, null);
    assert.ok(!('invites' in reg));
    assert.ok(!/invite|closed/i.test(JSON.stringify(reg)));
    assert.equal((await h.models.Registration.findOne({ email }).lean()).pis, null);
  });

  it('a closed night invite alone does not open interview times', async () => {
    await h.invite(email, { closedNight: CLOSED });
    await t.as(token).get('/v1/pis/slots').expect(403);
    await save().expect(403);
    const reg = await me();
    assert.equal(reg.pisEditable, false);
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

  it('a PIS invite opens interview times and carries the PIS settings', async () => {
    await h.invitePis(email);
    await t.as(token).get('/v1/pis/slots').expect(200);
    await save().expect(200);
    const reg = await me();
    assert.equal(reg.pisEditable, true);
    assert.deepEqual(Object.keys(reg.invites), ['pis']);
    assert.deepEqual(Object.keys(reg.invites.pis).sort(), ['availabilityClosesAt', 'flexWindowMinutes', 'intro', 'locationText', 'publishedAt', 'rescheduleCutoffHours']);
    assert.equal(reg.invites.pis.locationText, 'Room 100');
  });

  it('removing the PIS invite locks availability again and hides saved picks', async () => {
    await h.invitePis(email);
    await save().expect(200);
    await h.models.Registration.collection.updateOne({ email }, { $unset: { invites: '' } });
    await t.as(token).get('/v1/pis/slots').expect(403);
    await save().expect(403);
    const reg = await me();
    assert.equal(reg.pis, null);
    assert.ok(!('invites' in reg));
  });

  it('never serves closed nights or PIS settings on the public season', async () => {
    await h.setSeason({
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
    assert.ok(!('pis' in res.body.season));
    assert.ok(!/closed1|Final night|Closed Night|invite/i.test(JSON.stringify(res.body)));
  });

  it('rejects the invite fields in rushee writes', async () => {
    await t.as(token).patch('/v1/me').send({ invites: { pis: { publishedAt: new Date() } } }).expect(400);
    assert.equal((await h.models.Registration.findOne({ email }).lean()).invites, undefined);
  });
});
