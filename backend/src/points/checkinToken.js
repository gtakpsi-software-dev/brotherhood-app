const crypto = require('crypto');

const SLICE_MS = 30 * 1000;
const PASS_TTL_MS = 10 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 1000;
const TOKEN = /^[A-Za-z0-9_-]{22}$/;
const PASS = /^(\d{13})\.([A-Za-z0-9_-]{22})$/;

let cachedKey = null;

const key = () => {
  if (cachedKey) return cachedKey;
  const secret = process.env.CHECKIN_SECRET || process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set.');
  cachedKey = crypto.createHmac('sha256', secret).update('chapter-event-checkin').digest();
  return cachedKey;
};

const sign = (...parts) => crypto.createHmac('sha256', key()).update(parts.join('.')).digest('base64url').slice(0, 22);

const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

const sliceAt = (now) => Math.floor(now / SLICE_MS);

const qrToken = (eventId, now = Date.now()) => sign('qr', String(eventId), sliceAt(now));

const refreshInMs = (now = Date.now()) => SLICE_MS - (now % SLICE_MS);

const validQrToken = (eventId, token, now = Date.now()) =>
  typeof token === 'string' && TOKEN.test(token) && [0, 1].some((back) => same(token, sign('qr', String(eventId), sliceAt(now) - back)));

const issuePass = (eventId, now = Date.now()) => `${now}.${sign('pass', String(eventId), now)}`;

const readPass = (eventId, pass, now = Date.now()) => {
  const match = typeof pass === 'string' ? pass.match(PASS) : null;
  if (!match) return null;
  const issuedAt = Number(match[1]);
  if (issuedAt > now + CLOCK_SKEW_MS || now - issuedAt > PASS_TTL_MS) return null;
  return same(match[2], sign('pass', String(eventId), issuedAt)) ? issuedAt : null;
};

module.exports = { SLICE_MS, PASS_TTL_MS, qrToken, refreshInMs, validQrToken, issuePass, readPass };
