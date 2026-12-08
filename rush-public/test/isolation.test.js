const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

const FIRST = 'first@example.edu';
const SECOND = 'second@example.edu';
const FIRST_PROFILE = { firstName: 'Alpha', lastName: 'Firstrushee', phone: '404-555-0101', housing: 'Glenn Hall' };
const FIRST_LOCATION = 'Scheller 9F, table Zeta';

describe('isolation', () => {
  let t;
  let first;
  let slot;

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
    slot = await h.createSlot({ capacity: 5 });
    first = await t.register(FIRST, FIRST_PROFILE);
    await t.as(first).put('/v1/me/photo').attach('photo', h.JPEG, 'a.jpg').expect(200);
    await h.invitePis(FIRST);
    await t.as(first).put('/v1/me/pis/availability').send({ slotIds: [String(slot._id)], flexWindow: true }).expect(200);
    const startsAt = new Date(slot.startsAt);
    await h.models.Registration.collection.updateOne(
      { email: FIRST },
      { $set: { pisAssigned: { startsAt, endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000), locationText: FIRST_LOCATION, publishedAt: new Date() } } }
    );
  });

  const secretsOf = async () => {
    const reg = await h.models.Registration.findOne({ email: FIRST }).lean();
    return [FIRST, 'Firstrushee', '4045550101', 'Glenn Hall', FIRST_LOCATION, reg.checkinToken, String(reg._id), String(reg.photo.fileId)];
  };

  const routes = (as) => [
    () => as.get('/v1/me'),
    () => as.post('/v1/me').send(h.PROFILE),
    () => as.patch('/v1/me').send({ housing: 'Elsewhere' }),
    () => as.get('/v1/me/photo'),
    () => as.put('/v1/me/photo').attach('photo', h.PNG, 'b.png'),
    () => as.get('/v1/pis/slots'),
    () => as.put('/v1/me/pis/availability').send({ slotIds: [String(slot._id)], flexWindow: false }),
    () => as.put('/v1/me/pis/availability').send({ slotIds: [], flexWindow: false }),
    () => as.delete('/v1/me'),
  ];

  it("never reveals or changes another rushee's data on any route", async () => {
    const second = await t.signIn(SECOND);
    const secrets = await secretsOf();
    const before = await h.models.Registration.findOne({ email: FIRST }).lean();
    const run = async (label) => {
      for (const call of routes(t.as(second))) {
        const res = await call();
        const text = Buffer.isBuffer(res.body) ? res.body.toString('latin1') : JSON.stringify(res.body) + (res.text || '');
        for (const secret of secrets) assert.ok(!text.includes(secret), `${label} ${res.req.method} ${res.req.path} leaked ${secret}`);
        assert.ok(!/fileId|seasonId|"_id"/.test(text), `${label} ${res.req.method} ${res.req.path} leaked an internal id`);
        if (res.req.path === '/v1/me/photo' && res.req.method === 'GET') assert.notEqual(res.status, 200);
      }
    };
    await run('unregistered');
    await t.as(second).post('/v1/me').send(h.PROFILE).expect(201);
    await run('registered');

    const after = await h.models.Registration.findOne({ email: FIRST }).lean();
    assert.deepEqual(after, before);
    const files = await h.photoFiles();
    assert.ok(files.some((file) => String(file._id) === String(before.photo.fileId)));
  });

  it('erases registration, photo and availability on DELETE /v1/me', async () => {
    assert.equal((await h.photoFiles()).length, 1);
    const res = await t.as(first).delete('/v1/me').expect(200);
    assert.deepEqual(res.body, { ok: true });
    assert.equal(await h.models.Registration.countDocuments({ email: FIRST }), 0);
    assert.equal((await h.photoFiles()).length, 0);
    assert.equal(await h.photoChunks(), 0);
    assert.equal((await h.models.PisSlot.findById(slot._id).lean()).booked, 0);
    const me = await t.as(first).get('/v1/me').expect(200);
    assert.equal(me.body.registration, null);
    await t.as(first).delete('/v1/me').expect(200);
  });

  it('only answers allowlisted origins', async () => {
    const allowed = await t.api().get('/v1/season').set('Origin', h.ORIGIN).expect(200);
    assert.equal(allowed.headers['access-control-allow-origin'], h.ORIGIN);
    assert.equal(allowed.headers['access-control-allow-credentials'], undefined);

    const preflight = await t
      .api()
      .options('/v1/me')
      .set('Origin', h.ORIGIN)
      .set('Access-Control-Request-Method', 'PATCH')
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    assert.ok([200, 204].includes(preflight.status));
    assert.equal(preflight.headers['access-control-allow-origin'], h.ORIGIN);
    assert.match(preflight.headers['access-control-allow-methods'], /PATCH/);

    for (const origin of ['https://evil.example', 'https://rush.example.test.evil.example', 'null', `${h.ORIGIN}:8443`]) {
      const res = await t.api().get('/v1/season').set('Origin', origin).expect(403);
      assert.equal(res.headers['access-control-allow-origin'], undefined);
      const code = await t.api().post('/v1/auth/code').set('Origin', origin).send({ email: 'x@example.edu' }).expect(403);
      assert.equal(code.headers['access-control-allow-origin'], undefined);
      await t.as(first).get('/v1/me').set('Origin', origin).expect(403);
    }
  });

  it('sets security headers, hides internals and answers health', async () => {
    const health = await t.api().get('/health').expect(200);
    assert.equal(health.text, 'ok');
    const res = await t.api().get('/v1/season').expect(200);
    assert.equal(res.headers['x-powered-by'], undefined);
    assert.ok(res.headers['strict-transport-security']);
    assert.ok(res.headers['content-security-policy']);
    const missing = await t.api().get('/v1/registrations').expect(404);
    assert.deepEqual(Object.keys(missing.body).sort(), ['error', 'message']);
    await t.api().get(`/v1/registrations/${String(slot._id)}`).expect(404);
  });
});
