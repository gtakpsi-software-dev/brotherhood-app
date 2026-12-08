const express = require('express');
const helmet = require('helmet');
const { loadConfig } = require('./config');
const { createTokens } = require('./utils/jwt');
const { createMailer } = require('./utils/mail');
const { createCors } = require('./middleware/origins');
const { notFound, errorHandler } = require('./middleware/errors');
const { createRoutes } = require('./routes');

const createApp = (overrides = {}) => {
  const config = { ...loadConfig(), ...overrides.config };
  const ctx = {
    config,
    tokens: overrides.tokens || createTokens(config.jwtSecret),
    mailer: overrides.mailer || createMailer(config),
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.set('etag', false);

  app.use(helmet());
  app.get('/health', (req, res) => res.type('text/plain').send('ok'));
  app.use(createCors(config.webOrigins));
  app.use(express.json({ limit: '20kb' }));
  app.use('/v1', createRoutes(ctx));
  app.use(notFound);
  app.use(errorHandler);

  return app;
};

module.exports = { createApp };
