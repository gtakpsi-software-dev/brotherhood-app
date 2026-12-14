const crypto = require('crypto');

const REQUIRED_IN_PRODUCTION = ['RUSH_JWT_SECRET', 'RUSH_CODE_KEY', 'RUSH_MONGODB_URI'];
const MIN_SECRET_LENGTH = 32;

const list = (value) =>
  String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const positive = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
};

const loadConfig = (env = process.env) => {
  const production = env.NODE_ENV === 'production';
  if (production) {
    const missing = REQUIRED_IN_PRODUCTION.filter((name) => !env[name]);
    if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
    for (const name of ['RUSH_JWT_SECRET', 'RUSH_CODE_KEY']) {
      if (env[name].length < MIN_SECRET_LENGTH) throw new Error(`${name} must be at least ${MIN_SECRET_LENGTH} characters.`);
    }
    if (['resume_db', 'admin', 'local', 'config'].includes(env.RUSH_DB_NAME)) throw new Error('RUSH_DB_NAME must be the rush intake database.');
  }

  const devOrigins = production ? [] : ['http://localhost:3000', 'http://localhost:3001'];

  return {
    production,
    port: positive(env.PORT, 5100),
    trustProxy: env.TRUST_PROXY === undefined ? 1 : Number(env.TRUST_PROXY),
    mongoUri: env.RUSH_MONGODB_URI || 'mongodb://127.0.0.1:27017',
    dbName: env.RUSH_DB_NAME || 'rush_public',
    jwtSecret: env.RUSH_JWT_SECRET || crypto.randomBytes(32).toString('hex'),
    codeKey: env.RUSH_CODE_KEY || crypto.randomBytes(32).toString('hex'),
    webOrigins: [...list(env.RUSH_WEB_ORIGINS), ...devOrigins].map((origin) => origin.replace(/\/+$/, '')),
    emailDomains: list(env.RUSH_EMAIL_DOMAINS).map((domain) => domain.toLowerCase()),
    mailDailyCap: positive(env.RUSH_MAIL_DAILY_CAP, 400),
    seasonCap: positive(env.RUSH_SEASON_CAP, 1000),
    seasonCacheMs: 30 * 1000,
    gmailUser: env.GMAIL_USER || '',
    gmailPassword: env.GMAIL_APP_PASSWORD || '',
    mailFrom: env.MAIL_FROM || 'AKPsi Georgia Tech',
    mailOnlyTo: list(env.MAIL_ONLY_TO).map((address) => address.toLowerCase()),
  };
};

module.exports = { loadConfig };
