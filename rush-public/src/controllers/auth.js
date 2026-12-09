const { EmailCode, Registration } = require('../models');
const { CODE_PATTERN, generateCode, hashCode, sameHash } = require('../utils/codes');
const { hit } = require('../utils/rateCounters');
const { loadSeason } = require('../utils/season');
const { codeRequestSchema, verifySchema, parse } = require('../utils/validation');
const { fail } = require('../utils/http');

const CODE_MINUTES = 10;
const RESEND_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const SENDS_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;
const DUPLICATE_KEY = 11000;
const BAD_CODE = 'That code is wrong or has expired. Request a new one.';

const skip = (reason) => console.warn(`[auth] code not sent: ${reason}`);

const SENDS_PER_IP_PER_DAY = 300;

const baseAddress = (email) => email.replace(/\+[^@]*@/, '@');

const createAuthController = ({ config, mailer, tokens }) => {
  const allowedDomain = (email) =>
    config.emailDomains.length === 0 || config.emailDomains.includes(email.slice(email.lastIndexOf('@') + 1));

  const storeCode = async (email, code, now) => {
    try {
      const result = await EmailCode.updateOne(
        { email, lastSentAt: { $lte: new Date(now - RESEND_MS) } },
        {
          $set: {
            codeHash: hashCode(config.codeKey, email, code),
            expiresAt: new Date(now + CODE_MINUTES * 60 * 1000),
            attempts: 0,
            lastSentAt: new Date(now),
          },
        },
        { upsert: true }
      );
      return result.modifiedCount + result.upsertedCount === 1;
    } catch (error) {
      if (error.code === DUPLICATE_KEY) return false;
      throw error;
    }
  };

  const issue = async (email, ip) => {
    const now = Date.now();
    if (await EmailCode.exists({ email, lastSentAt: { $gt: new Date(now - RESEND_MS) } })) return skip('cooldown');
    if ((await hit(`code:email:${baseAddress(email)}`, HOUR_MS)) > SENDS_PER_HOUR) return skip('hourly limit for address');
    if ((await hit(`code:ip:${ip}`, DAY_MS)) > SENDS_PER_IP_PER_DAY) return skip('daily limit for ip');
    const day = new Date(now).toISOString().slice(0, 10);
    if ((await hit(`code:global:${day}`, DAY_MS)) > config.mailDailyCap) {
      console.error('[auth] daily mail cap reached');
      return;
    }
    const code = generateCode();
    if (!(await storeCode(email, code, now))) return skip('cooldown');
    mailer.sendCode(email, code, CODE_MINUTES).catch((error) => console.error('[auth] code email failed:', error.message));
  };

  const requestCode = async (req, res) => {
    const { email } = parse(codeRequestSchema, req.body);
    if (!allowedDomain(email)) fail(400, `Use your ${config.emailDomains.map((d) => `@${d}`).join(' or ')} email.`);
    await issue(email, req.ip);
    res.status(202).json({ ok: true });
  };

  const consume = async (email, code) => {
    if (!CODE_PATTERN.test(code)) return false;
    const record = await EmailCode.findOneAndUpdate(
      { email, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { new: true, lean: true }
    );
    if (!record) return false;
    if (!sameHash(record.codeHash, hashCode(config.codeKey, email, code))) {
      if (record.attempts >= MAX_ATTEMPTS) await EmailCode.deleteOne({ _id: record._id, codeHash: record.codeHash });
      return false;
    }
    const { deletedCount } = await EmailCode.deleteOne({ _id: record._id, codeHash: record.codeHash });
    return deletedCount === 1;
  };

  const verify = async (req, res) => {
    const { email, code } = parse(verifySchema, req.body);
    if (!(await consume(email, code))) fail(400, BAD_CODE);
    const season = await loadSeason();
    const registered = Boolean(season?.seasonId && (await Registration.exists({ seasonId: season.seasonId, email })));
    res.json({ token: tokens.sign(email), registered });
  };

  return { requestCode, verify };
};

module.exports = { createAuthController };
