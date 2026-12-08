const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

const DAY = 24 * h.HOUR;

describe('registration', () => {
  let t;
  let token;
  let EMAIL;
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
    EMAIL = `register${n}@example.edu`;
    token = await t.signIn(EMAIL);
  });

  const create = (body) => t.as(token).post('/v1/me').send(body);
  const update = (body) => t.as(token).patch('/v1/me').send(body);

  it('returns the public season without internal ids', async () => {
    const res = await t.api().get('/v1/season').expect(200);
    assert.equal(res.body.season.name, 'Spring 2027');
    assert.equal(res.body.season.status, 'open');
    assert.deepEqual(res.body.season.form, h.FORM);
    assert.equal(res.body.season.nights.length, 1);
    assert.ok(!('seasonId' in res.body.season));
    assert.ok(!('_id' in res.body.season));
    assert.ok(!JSON.stringify(res.body).includes(h.SEASON_ID));
    assert.ok(res.body.now);
  });

  it('returns a null season when none is published', async () => {
    await h.clearDb();
    const res = await t.api().get('/v1/season').expect(200);
    assert.equal(res.body.season, null);
  });

  it('creates a registration from the token email', async () => {
    const res = await create(h.PROFILE).expect(201);
    const reg = res.body.registration;
    assert.equal(reg.email, EMAIL);
    assert.equal(reg.phone, '4045550134');
    assert.equal(reg.hasPhoto, false);
    assert.equal(reg.photo, null);
    assert.equal(reg.pis, null);
    assert.match(reg.checkinToken, /^[A-Za-z0-9_-]{22}$/);
    for (const key of ['_id', 'seasonId', 'id', '__v']) assert.ok(!(key in reg), key);
    const stored = await h.models.Registration.findOne({ email: EMAIL }).lean();
    assert.equal(stored.seasonId, h.SEASON_ID);
    assert.equal(stored.phone, '4045550134');

    const me = await t.as(token).get('/v1/me').expect(200);
    assert.deepEqual(me.body.registration, reg);
  });

  it('refuses a second registration with 409', async () => {
    await create(h.PROFILE).expect(201);
    await create(h.PROFILE).expect(409);
    assert.equal(await h.models.Registration.countDocuments(), 1);
  });

  it('accepts common US phone formats and stores digits', async () => {
    const formats = ['404-555-0134', '404.555.0134', '4045550134', '+1 404 555 0134', '1-404-555-0134', '(404)555-0134'];
    for (const [i, phone] of formats.entries()) {
      const other = await t.signIn(`phone${i}@example.edu`);
      const res = await t.as(other).post('/v1/me').send({ ...h.PROFILE, phone }).expect(201);
      assert.equal(res.body.registration.phone, '4045550134');
    }
    for (const phone of ['555-0134', '404-555-01345', '+44 20 7946 0958', '404-055-0134', 'call me', '']) {
      await create({ ...h.PROFILE, phone }).expect(400);
    }
  });

  it('validates fields against the season form', async () => {
    const bad = [
      { firstName: '' },
      { firstName: 'x'.repeat(61) },
      { lastName: '   ' },
      { lastName: 'A\u0000B' },
      { housing: 'h'.repeat(101) },
      { major: 'm'.repeat(81) },
      { major: '' },
      { classYear: 'Sixth' },
      { exposure: 'Billboard' },
      { pronouns: 'xe/xem' },
      { firstName: 42 },
      { firstName: ['Test'] },
      { firstName: { $gt: '' } },
    ];
    for (const change of bad) {
      const res = await create({ ...h.PROFILE, ...change }).expect(400);
      assert.equal(res.body.error, true);
      assert.equal(typeof res.body.message, 'string');
    }
    const { classYear, ...missing } = h.PROFILE;
    await create(missing).expect(400);
    const freeMajor = await create({ ...h.PROFILE, major: 'Undeclared Engineering', pronouns: '' }).expect(201);
    assert.equal(freeMajor.body.registration.major, 'Undeclared Engineering');
    assert.equal(freeMajor.body.registration.pronouns, '');
  });

  it('defaults pronouns to empty when omitted', async () => {
    const { pronouns, ...rest } = h.PROFILE;
    const res = await create(rest).expect(201);
    assert.equal(res.body.registration.pronouns, '');
  });

  it('rejects unknown fields on create and edit', async () => {
    for (const extra of [{ email: 'other@example.edu' }, { seasonId: 'x' }, { checkinToken: 'x' }, { photo: null }, { pis: null }, { _id: 'x' }]) {
      await create({ ...h.PROFILE, ...extra }).expect(400);
    }
    await create(h.PROFILE).expect(201);
    for (const extra of [{ email: 'other@example.edu' }, { checkinToken: 'x' }, { hasPhoto: true }]) {
      await update({ firstName: 'New', ...extra }).expect(400);
    }
    await t.as(token).post('/v1/me').set('Content-Type', 'application/json').send('[1,2]').expect(400);
    await t.as(token).post('/v1/me').set('Content-Type', 'application/json').send('{bad json').expect(400);
  });

  it('edits any subset of fields', async () => {
    const created = await create(h.PROFILE).expect(201);
    const res = await update({ housing: 'West Village', phone: '678 555 0199' }).expect(200);
    assert.equal(res.body.registration.housing, 'West Village');
    assert.equal(res.body.registration.phone, '6785550199');
    assert.equal(res.body.registration.firstName, h.PROFILE.firstName);
    assert.equal(res.body.registration.checkinToken, created.body.registration.checkinToken);
    await update({ classYear: 'Nope' }).expect(400);
  });

  it('returns 404 when editing without a registration', async () => {
    await update({ housing: 'West Village' }).expect(404);
  });

  it('rejects oversized bodies', async () => {
    await create({ ...h.PROFILE, housing: 'x'.repeat(30 * 1024) }).expect(413);
  });

  it('blocks create and edit outside the registration window', async () => {
    await create(h.PROFILE).expect(201);
    await h.setSeason({ registrationClosesAt: new Date(Date.now() - 1000) });
    await update({ housing: 'Late' }).expect(403);
    const other = await t.signIn('late@example.edu');
    await t.as(other).post('/v1/me').send(h.PROFILE).expect(403);

    await h.setSeason({ registrationOpensAt: new Date(Date.now() + DAY), registrationClosesAt: new Date(Date.now() + 2 * DAY) });
    await t.as(other).post('/v1/me').send(h.PROFILE).expect(403);
    await update({ housing: 'Early' }).expect(403);
  });

  it('blocks changes when the season is closed or absent', async () => {
    await create(h.PROFILE).expect(201);
    await h.setSeason({ status: 'closed' });
    await update({ housing: 'Closed' }).expect(403);
    const other = await t.signIn('closed@example.edu');
    await t.as(other).post('/v1/me').send(h.PROFILE).expect(403);
    await t.as(token).delete('/v1/me').expect(403);
    const me = await t.as(token).get('/v1/me').expect(200);
    assert.equal(me.body.registration.housing, h.PROFILE.housing);

    await h.models.Season.deleteMany({});
    await t.as(other).post('/v1/me').send(h.PROFILE).expect(403);
    const empty = await t.as(token).get('/v1/me').expect(200);
    assert.equal(empty.body.registration, null);
  });

  it('enforces the season registration cap', async () => {
    const capped = h.createHarness({ seasonCap: 1 });
    try {
      await capped.register('cap1@example.edu');
      const second = await capped.signIn('cap2@example.edu');
      await capped.as(second).post('/v1/me').send(h.PROFILE).expect(403);
    } finally {
      await capped.close();
    }
  });
});
