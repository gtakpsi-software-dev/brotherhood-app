const crypto = require('crypto');

const CODE_DIGITS = 6;
const CODE_PATTERN = /^\d{6}$/;

const generateCode = () => String(crypto.randomInt(0, 10 ** CODE_DIGITS)).padStart(CODE_DIGITS, '0');

const hashCode = (key, email, code) => crypto.createHmac('sha256', key).update(`${email}:${code}`).digest('hex');

const sameHash = (a, b) => {
  const left = Buffer.from(String(a), 'hex');
  const right = Buffer.from(String(b), 'hex');
  return left.length === right.length && left.length > 0 && crypto.timingSafeEqual(left, right);
};

const newCheckinToken = () => crypto.randomBytes(16).toString('base64url');

module.exports = { CODE_PATTERN, generateCode, hashCode, sameHash, newCheckinToken };
