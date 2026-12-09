const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const ROOT = path.join(__dirname, '..');

const envFileFromArgs = (argv) => {
  const index = argv.indexOf('--env');
  return index >= 0 ? argv[index + 1] : null;
};

const resolve = (file) => (path.isAbsolute(file) ? file : path.join(ROOT, file));

const loadEnvFile = (argv = process.argv) => {
  const chosen = resolve(envFileFromArgs(argv) || process.env.SIM_ENV_FILE || '.env');
  const base = resolve('.env');
  [chosen, base].filter((file, i, all) => all.indexOf(file) === i && fs.existsSync(file)).forEach((file) => dotenv.config({ path: file, quiet: true }));
  return chosen;
};

const list = (value) =>
  String(value || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

const int = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
};

const trimSlash = (url) => String(url || '').replace(/\/+$/, '');

const DEFAULT_DENYLIST = 'brothers.gtakpsi.org,rush.gtakpsi.org,brothers-api-213204897887,rush-public-213204897887,brotherhood-app-wine.vercel.app,rush-gtakpsi.vercel.app';

const readConfig = (env = process.env) => {
  const brotherApi = trimSlash(env.SIM_BROTHER_API_URL || 'http://localhost:5000');
  const rushApi = trimSlash(env.SIM_RUSH_API_URL || 'http://localhost:5100');
  const local = [brotherApi, rushApi].every((url) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url));
  const spoof = (env.SIM_SPOOF_IPS || 'auto').toLowerCase();
  return {
    port: int(env.SIM_PORT, 4400),
    brotherApi,
    rushApi,
    mongoUri: env.SIM_MONGODB_URI || 'mongodb://127.0.0.1:27117/?replicaSet=testset',
    resumeDb: env.SIM_RESUME_DB || 'resume_db',
    intakeDb: env.SIM_INTAKE_DB || 'rush_public',
    jwtSecret: env.SIM_JWT_SECRET || '',
    rushCodeKey: env.SIM_RUSH_CODE_KEY || '',
    rushJwtSecret: env.SIM_RUSH_JWT_SECRET || '',
    owner: {
      adminEmail: (env.SIM_OWNER_ADMIN_EMAIL || '').trim().toLowerCase(),
      brotherEmail: (env.SIM_OWNER_BROTHER_EMAIL || '').trim().toLowerCase(),
      rusheeEmail: (env.SIM_OWNER_RUSHEE_EMAIL || '').trim().toLowerCase(),
      password: env.SIM_OWNER_PASSWORD || '',
      firstName: env.SIM_OWNER_FIRST_NAME || 'Owner',
      lastName: env.SIM_OWNER_LAST_NAME || 'Tester',
    },
    counts: {
      brothers: int(env.SIM_BROTHERS, 80),
      bidcom: int(env.SIM_BIDCOM, 18),
      rushees: int(env.SIM_RUSHEES, 200),
    },
    season: {
      term: env.SIM_SEASON_TERM === 'Fall' ? 'Fall' : 'Spring',
      year: int(env.SIM_SEASON_YEAR, 2027),
      timezone: env.SIM_TIMEZONE || 'America/New_York',
    },
    denylist: list(env.SIM_DENYLIST || DEFAULT_DENYLIST).map((h) => h.toLowerCase()),
    maxForeignUsers: int(env.SIM_MAX_FOREIGN_USERS, 5),
    spoofIps: spoof === 'on' || (spoof === 'auto' && local),
    local,
  };
};

const redacted = (config) => ({
  ...config,
  mongoUri: config.mongoUri.replace(/\/\/([^@/]+)@/, '//<credentials>@'),
  jwtSecret: config.jwtSecret ? '<set>' : '<missing>',
  rushCodeKey: config.rushCodeKey ? '<set>' : '<missing>',
  rushJwtSecret: config.rushJwtSecret ? '<set>' : '<not set>',
  owner: { ...config.owner, password: config.owner.password ? '<set>' : '<missing>' },
});

module.exports = { ROOT, loadEnvFile, readConfig, redacted };
