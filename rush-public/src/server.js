const { loadConfig } = require('./config');
const { connect, disconnect } = require('./db');
const { createApp } = require('./app');

const start = async () => {
  const config = loadConfig();
  if (config.production && !(config.gmailUser && config.gmailPassword)) {
    console.error('GMAIL_USER and GMAIL_APP_PASSWORD are not set; sign-in codes cannot be sent.');
  }
  await connect(config.mongoUri, config.dbName);
  const server = createApp({ config }).listen(config.port, () => console.log(`rush-public listening on ${config.port}`));

  const stop = () => server.close(() => disconnect().finally(() => process.exit(0)));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
};

start().catch((error) => {
  console.error('Unable to start:', error.message);
  process.exit(1);
});
