const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const REPO = path.join(ROOT, '..', '..');
const ENV_FILE = path.join(ROOT, '.env.localstack');

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};

const MONGO_PORT = Number(arg('mongo-port', 27217));
const API_PORT = Number(arg('api-port', 5055));
const RUSH_PORT = Number(arg('rush-port', 5155));
const INTAKE_DB = 'rush_public_sim';

const secret = () => crypto.randomBytes(32).toString('hex');

const waitFor = async (url, label) => {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${label} did not start.`);
};

const quietEnv = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  NODE_ENV: 'development',
  GMAIL_USER: '',
  GMAIL_APP_PASSWORD: '',
  ANTHROPIC_API_KEY: '',
  CLAUDE_VERTEX_PROJECT: '',
  GEMINI_API_KEY: '',
  VOYAGE_API_KEY: '',
};

const main = async () => {
  process.env.MONGOMS_VERSION ||= '7.0.14';
  process.env.MONGOMS_DISTRO ||= 'debian-12';
  const { MongoMemoryReplSet } = require('mongodb-memory-server');
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' }, instanceOpts: [{ port: MONGO_PORT }] });
  const uri = mongo.getUri();
  const jwtSecret = secret();
  const codeKey = secret();
  const rushJwt = secret();
  const logs = path.join(ROOT, '.localstack-logs');
  fs.mkdirSync(logs, { recursive: true });

  const run = (label, cwd, env) => {
    const out = fs.openSync(path.join(logs, `${label}.log`), 'a');
    const child = spawn(process.execPath, ['src/server.js'], { cwd, env: { ...quietEnv, ...env }, stdio: ['ignore', out, out] });
    child.on('exit', (code) => console.log(`${label} exited (${code})`));
    return child;
  };

  const api = run('brother-api', path.join(REPO, 'backend'), {
    MONGODB_URI: uri.replace('/?', '/resume_db?'),
    PORT: String(API_PORT),
    JWT_SECRET: jwtSecret,
    RUSH_DB_NAME: INTAKE_DB,
    JOB_SECRET: secret(),
    CORS_ORIGINS: 'http://localhost:3000',
  });
  const rush = run('rush-public', path.join(REPO, 'rush-public'), {
    RUSH_MONGODB_URI: uri,
    RUSH_DB_NAME: INTAKE_DB,
    RUSH_JWT_SECRET: rushJwt,
    RUSH_CODE_KEY: codeKey,
    PORT: String(RUSH_PORT),
  });
  await waitFor(`http://127.0.0.1:${API_PORT}/health`, 'brother API');
  await waitFor(`http://127.0.0.1:${RUSH_PORT}/health`, 'rush-public');

  fs.writeFileSync(
    ENV_FILE,
    [
      `SIM_BROTHER_API_URL=http://localhost:${API_PORT}`,
      `SIM_RUSH_API_URL=http://localhost:${RUSH_PORT}`,
      `SIM_MONGODB_URI=${uri}`,
      'SIM_RESUME_DB=resume_db',
      `SIM_INTAKE_DB=${INTAKE_DB}`,
      `SIM_JWT_SECRET=${jwtSecret}`,
      `SIM_RUSH_CODE_KEY=${codeKey}`,
      `SIM_RUSH_JWT_SECRET=${rushJwt}`,
      '',
    ].join('\n'),
    { mode: 0o600 }
  );
  console.log(`Throwaway stack is up:
  Mongo        ${uri} (in memory, gone when this stops)
  brother API  http://localhost:${API_PORT}  (resume_db, intake ${INTAKE_DB})
  rush-public  http://localhost:${RUSH_PORT}
  logs         ${logs}
Wrote ${ENV_FILE}. Keep your SIM_OWNER_* lines in .env, then in another terminal:
  npm start -- --env .env.localstack
Ctrl-C stops everything.`);

  const stop = async () => {
    api.kill('SIGTERM');
    rush.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 800));
    await mongo.stop();
    fs.rmSync(ENV_FILE, { force: true });
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
};

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
