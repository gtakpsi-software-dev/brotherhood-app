const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const h = require('./helpers');

const EMAIL = 'rushee@example.edu';

describe('auth', () => {
  let t;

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
    t.sent.length = 0;
    await h.seedSeason();
  });

  const sendCode = (email, harness = t) => harness.api().post('/v1/auth/code').set('X-Forwarded-For', h.nextIp()).send({ email });
  const verify = (email, code) => t.api().post('/v1/auth/verify').set('X-Forwarded-For', h.nextIp()).send({ email, code });
  const wrongCode = (code) => String((Number(code) + 1) % 1000000).padStart(6, '0');

  it('sends a 6-digit code and stores only its hash', async () => {
    const res = await sendCode(' Rushee@Example.edu ').expect(202);
    assert.deepEqual(res.body, { ok: true });
    assert.equal(t.sent.length, 1);
    assert.equal(t.sent[0].email, EMAIL);
    assert.match(t.sent[0].code, /^\d{6}$/);
    const stored = await h.models.EmailCode.findOne({ email: EMAIL }).lean();
    assert.ok(stored.codeHash);
    assert.notEqual(stored.codeHash, t.sent[0].code);
    assert.ok(!JSON.stringify(stored).includes(t.sent[0].code));
  });

  it('verifies a correct code once, returns a token and deletes the code', async () => {
    await sendCode(EMAIL).expect(202);
    const code = t.lastCode(EMAIL);
    const res = await verify(EMAIL, code).expect(200);
    assert.equal(res.body.registered, false);
    const payload = jwt.verify(res.body.token, h.JWT_SECRET);
    assert.equal(payload.sub, EMAIL);
    assert.equal(payload.aud, 'rush');
    assert.equal(payload.iss, 'rush-public');
    assert.equal(payload.exp - payload.iat, 14 * 24 * 60 * 60);
    assert.equal(await h.models.EmailCode.countDocuments(), 0);
    await verify(EMAIL, code).expect(400);
  });

  it('caps codes per IP per day and treats +tags as the same address', async () => {
    const ip = h.nextIp();
    await h.models.RateCounter.create({ key: `code:ip:${ip}`, count: 300, expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
    await t.api().post('/v1/auth/code').set('X-Forwarded-For', ip).send({ email: 'ip@example.edu' }).expect(202);
    assert.equal(t.sent.length, 0);
    for (let i = 0; i < 6; i += 1) {
      await h.models.EmailCode.deleteMany({});
      await sendCode(`victim+${i}@example.edu`).expect(202);
    }
    assert.equal(t.sent.length, 5);
  });

  it('reports registered for an existing registration', async () => {
    await t.register(EMAIL);
    await sendCode(EMAIL).expect(202);
    await h.models.EmailCode.updateOne({ email: EMAIL }, { $set: { lastSentAt: new Date(0) } });
    await sendCode(EMAIL).expect(202);
    const res = await verify(EMAIL, t.lastCode(EMAIL)).expect(200);
    assert.equal(res.body.registered, true);
  });

  it('burns the code after 5 wrong tries', async () => {
    await sendCode(EMAIL).expect(202);
    const code = t.lastCode(EMAIL);
    for (let i = 0; i < 5; i += 1) {
      const res = await verify(EMAIL, wrongCode(code)).expect(400);
      assert.equal(res.body.error, true);
    }
    assert.equal(await h.models.EmailCode.countDocuments(), 0);
    await verify(EMAIL, code).expect(400);
  });

  it('rejects an expired code and malformed codes', async () => {
    await sendCode(EMAIL).expect(202);
    const code = t.lastCode(EMAIL);
    await verify(EMAIL, '12345').expect(400);
    await verify(EMAIL, 123456).expect(400);
    await h.models.EmailCode.updateOne({ email: EMAIL }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await verify(EMAIL, code).expect(400);
  });

  it('rejects unknown fields and bad emails', async () => {
    await t.api().post('/v1/auth/code').set('X-Forwarded-For', h.nextIp()).send({ email: EMAIL, admin: true }).expect(400);
    await sendCode('not-an-email').expect(400);
    await sendCode({ $gt: '' }).expect(400);
    await verify(EMAIL, { $ne: null }).expect(400);
    assert.equal(t.sent.length, 0);
  });

  it('enforces a 60 second resend cooldown', async () => {
    await sendCode(EMAIL).expect(202);
    const first = t.lastCode(EMAIL);
    const res = await sendCode(EMAIL).expect(202);
    assert.deepEqual(res.body, { ok: true });
    assert.equal(t.sent.length, 1);
    await verify(EMAIL, first).expect(200);
  });

  it('allows 5 sends per hour per address', async () => {
    for (let i = 0; i < 7; i += 1) {
      await sendCode(EMAIL).expect(202);
      await h.models.EmailCode.updateOne({ email: EMAIL }, { $set: { lastSentAt: new Date(0) } });
    }
    assert.equal(t.sent.length, 5);
  });

  it('gives the identical reply when allowed, cooling down, limited or capped', async () => {
    const capped = h.createHarness({ mailDailyCap: 1, emailDomains: ['example.edu'] });
    try {
      const replies = [];
      const record = (res) => replies.push({ status: res.status, body: res.body, type: res.headers['content-type'] });
      record(await sendCode('first@example.edu', capped));
      record(await sendCode('first@example.edu', capped));
      const off = await sendCode('someone@other.test', capped).expect(400);
      assert.equal(off.body.message, 'Use your @example.edu email.');
      record(await sendCode('second@example.edu', capped));
      for (let i = 0; i < 6; i += 1) {
        await h.models.EmailCode.updateOne({ email: 'first@example.edu' }, { $set: { lastSentAt: new Date(0) } });
        record(await sendCode('first@example.edu', capped));
      }
      assert.equal(capped.sent.length, 1);
      for (const reply of replies) assert.deepEqual(reply, replies[0]);
      assert.equal(replies[0].status, 202);
    } finally {
      await capped.close();
    }
  });

  it('limits code requests per IP', async () => {
    const ip = h.nextIp();
    for (let i = 0; i < 100; i += 1) {
      await t.api().post('/v1/auth/code').set('X-Forwarded-For', ip).send({ email: `ip${i}@example.edu` }).expect(202);
    }
    await t.api().post('/v1/auth/code').set('X-Forwarded-For', ip).send({ email: 'ip100@example.edu' }).expect(429);
  });

  describe('tokens', () => {
    const sign = (claims, options, secret = h.JWT_SECRET) => jwt.sign(claims, secret, options);
    const base = { algorithm: 'HS256', audience: 'rush', issuer: 'rush-public', subject: EMAIL, expiresIn: '1h' };
    const me = (token) => t.api().get('/v1/me').set('Authorization', `Bearer ${token}`);

    it('accepts a valid token', async () => {
      const res = await me(sign({}, base)).expect(200);
      assert.equal(res.body.email, EMAIL);
      assert.equal(res.body.registration, null);
    });

    it('rejects wrong audience, issuer, algorithm, secret, expiry and missing subject', async () => {
      const bad = [
        sign({}, { ...base, audience: 'brothers' }),
        sign({}, { ...base, issuer: 'brothers-api' }),
        sign({}, { ...base, algorithm: 'HS384' }),
        sign({}, { ...base, algorithm: 'HS512' }),
        sign({}, base, 'some-other-secret-0123456789abcdef0123'),
        sign({}, { ...base, expiresIn: -10 }),
        sign({}, { algorithm: 'HS256', audience: 'rush', issuer: 'rush-public', expiresIn: '1h' }),
        sign({}, { algorithm: 'HS256', audience: 'rush', issuer: 'rush-public', subject: EMAIL }),
        sign({}, { ...base, subject: 'not an email' }),
        sign({ id: '1', role: 'admin' }, { algorithm: 'HS256', expiresIn: '1h' }),
      ];
      const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const body = Buffer.from(JSON.stringify({ sub: EMAIL, aud: 'rush', iss: 'rush-public', exp: 9999999999 })).toString('base64url');
      bad.push(`${header}.${body}.`);
      for (const token of bad) {
        const res = await me(token).expect(401);
        assert.equal(res.body.error, true);
      }
      await t.api().get('/v1/me').expect(401);
      await t.api().get('/v1/me').set('Authorization', `Basic ${sign({}, base)}`).expect(401);
    });
  });
});
