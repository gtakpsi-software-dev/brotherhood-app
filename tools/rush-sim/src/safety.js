const { SIM_EMAIL } = require('./world');

const RESERVED_DBS = ['admin', 'local', 'config'];
const MIN_SECRET = 32;

const hostOf = (url) => {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return String(url).toLowerCase();
  }
};

const configProblems = (config) => {
  const problems = [];
  const targets = [
    ['SIM_MONGODB_URI', config.mongoUri.toLowerCase()],
    ['SIM_BROTHER_API_URL', hostOf(config.brotherApi)],
    ['SIM_RUSH_API_URL', hostOf(config.rushApi)],
  ];
  targets.forEach(([name, value]) => {
    const hit = config.denylist.find((entry) => value.includes(entry));
    if (hit) problems.push(`${name} matches the production denylist entry "${hit}". The sim never runs against production.`);
  });
  const local = /mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(config.mongoUri);
  if (!local && (config.resumeDb === 'resume_db' || config.intakeDb === 'rush_public')) {
    problems.push('On a remote cluster the sim only runs against staging databases, never resume_db or rush_public.');
  }
  if (config.resumeDb === config.intakeDb) problems.push('SIM_RESUME_DB and SIM_INTAKE_DB must be different databases.');
  if (RESERVED_DBS.includes(config.intakeDb) || config.intakeDb === 'resume_db') problems.push('SIM_INTAKE_DB must be the rush intake database.');
  if (RESERVED_DBS.includes(config.resumeDb)) problems.push('SIM_RESUME_DB must be the app database.');
  if (config.jwtSecret.length < MIN_SECRET) problems.push('SIM_JWT_SECRET must be the brother API\'s JWT_SECRET (32+ characters).');
  if (!config.rushCodeKey) problems.push('SIM_RUSH_CODE_KEY must be rush-public\'s RUSH_CODE_KEY.');
  return problems;
};

const ownerEmails = (config) => [config.owner.adminEmail, config.owner.brotherEmail, config.owner.rusheeEmail].filter(Boolean);

const dbProblems = async (world) => {
  const { config } = world;
  const problems = [];
  const foreign = await world.users().countDocuments({ email: { $not: SIM_EMAIL, $nin: ownerEmails(config) } });
  if (foreign > config.maxForeignUsers) {
    problems.push(
      `${config.resumeDb}.users has ${foreign} accounts that aren't sim or owner accounts (limit ${config.maxForeignUsers}). This looks like a real database, so the sim refuses to touch it. Point it at staging or raise SIM_MAX_FOREIGN_USERS only for a throwaway copy.`
    );
  }
  return { problems, foreign };
};

const checkSafety = async (world) => {
  const problems = configProblems(world.config);
  let foreign = null;
  if (!problems.length) {
    const result = await dbProblems(world);
    problems.push(...result.problems);
    foreign = result.foreign;
  }
  world.safety = { ok: problems.length === 0, problems, foreign, checkedAt: Date.now() };
  return world.safety;
};

const assertSafe = async (world) => {
  const safety = await checkSafety(world);
  if (!safety.ok) throw new Error(`Safety check failed: ${safety.problems.join(' ')}`);
};

module.exports = { configProblems, checkSafety, assertSafe, ownerEmails, hostOf };
