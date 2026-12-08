const jwt = require('jsonwebtoken');
const { EMAIL } = require('./validation');

const AUDIENCE = 'rush';
const ISSUER = 'rush-public';
const ALGORITHM = 'HS256';

const createTokens = (secret) => ({
  sign: (email) => jwt.sign({}, secret, { algorithm: ALGORITHM, audience: AUDIENCE, issuer: ISSUER, subject: email, expiresIn: '14d' }),
  verify: (token) => {
    try {
      const payload = jwt.verify(token, secret, { algorithms: [ALGORITHM], audience: AUDIENCE, issuer: ISSUER });
      const valid = typeof payload.sub === 'string' && payload.sub.length <= 254 && EMAIL.test(payload.sub) && typeof payload.exp === 'number';
      return valid ? payload.sub : null;
    } catch {
      return null;
    }
  },
});

module.exports = { createTokens, AUDIENCE, ISSUER };
