const rateLimit = require('express-rate-limit');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

const limiter = (windowMs, limit, message, keyGenerator, skipFailedRequests = false) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipFailedRequests,
    ...(keyGenerator ? { keyGenerator } : {}),
    message: { error: true, message },
  });

const byRushee = (req) => `rushee:${req.rushee.email}`;
const SLOW_DOWN = 'Too many requests. Wait a moment and try again.';
const LATER = 'Too many changes. Try again in an hour.';

const networkScale = () => {
  const scale = Number(process.env.RUSH_IP_LIMIT_SCALE);
  return Number.isFinite(scale) && scale >= 1 ? scale : 1;
};

const createLimiters = () => ({
  season: limiter(MINUTE, 600 * networkScale(), SLOW_DOWN),
  code: limiter(15 * MINUTE, 100 * networkScale(), 'Too many code requests from this network. Try again in a few minutes.'),
  verify: limiter(15 * MINUTE, 200 * networkScale(), 'Too many attempts. Try again in a few minutes.'),
  anyRushee: limiter(MINUTE, 300, SLOW_DOWN, byRushee),
  readMe: limiter(MINUTE, 120, SLOW_DOWN, byRushee),
  createMe: limiter(HOUR, 10, LATER, byRushee, true),
  updateMe: limiter(HOUR, 30, LATER, byRushee, true),
  uploadPhoto: limiter(HOUR, 10, 'Too many photo changes. Try again in an hour.', byRushee),
  readPhoto: limiter(MINUTE, 120, SLOW_DOWN, byRushee),
  slots: limiter(MINUTE, 60, SLOW_DOWN, byRushee),
  availability: limiter(HOUR, 30, 'Too many availability changes. Try again in an hour.', byRushee, true),
  deleteMe: limiter(HOUR, 3, LATER, byRushee),
});

module.exports = { createLimiters };
