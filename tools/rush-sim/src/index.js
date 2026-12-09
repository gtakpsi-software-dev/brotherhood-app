const { loadEnvFile, readConfig, redacted } = require('./config');
const { configProblems, checkSafety } = require('./safety');
const { connect } = require('./db');
const { World } = require('./world');
const { log } = require('./log');
const tasks = require('./tasks');
const { startPanel } = require('./panel/server');

const main = async () => {
  const envFile = loadEnvFile();
  const config = readConfig();
  const problems = configProblems(config);
  if (problems.length) {
    problems.forEach((p) => log.error(p));
    log.error(`Refusing to start. Fix ${envFile} and try again.`);
    process.exit(1);
  }
  const db = await connect(config);
  const world = new World(config, db);
  const safety = await checkSafety(world);
  if (!safety.ok) {
    safety.problems.forEach((p) => log.error(p));
    log.error('Refusing to start.');
    await db.client.close();
    process.exit(1);
  }
  await world.loadRusheeTokens();
  const shown = redacted(config);
  log.info(`Target: brother API ${shown.brotherApi}, rush-public ${shown.rushApi}, Mongo ${shown.mongoUri} (${config.resumeDb} + ${config.intakeDb}). Spoofed client IPs: ${config.spoofIps ? 'on' : 'off'}.`);
  log.ok(`Safety check passed (${safety.foreign} non-sim accounts).`);
  const server = startPanel(world);
  const shutdown = async () => {
    tasks.stopAll();
    server.close();
    await new Promise((resolve) => setTimeout(resolve, 500));
    await db.client.close().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
};

main().catch((error) => {
  log.error(error.message);
  process.exit(1);
});
