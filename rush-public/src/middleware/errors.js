const { HttpError } = require('../utils/http');

const notFound = (req, res) => res.status(404).json({ error: true, message: "That page doesn't exist." });

const BODY_MESSAGES = {
  'entity.too.large': 'That request was too large.',
  'entity.parse.failed': "We couldn't read that request.",
};

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const code = Number(err.status || err.statusCode);
  const status = code >= 400 && code < 500 ? code : 500;
  if (status === 500) {
    console.error(`${req.method} ${req.path} failed:`, err.stack || err.message);
    return res.status(500).json({ error: true, message: 'Something went wrong. Try again in a minute.' });
  }
  const message = BODY_MESSAGES[err.type] || (err instanceof HttpError ? err.message : 'Bad request.');
  res.status(status).json({ error: true, message });
};

module.exports = { notFound, errorHandler };
