const cors = require('cors');

const createCors = (allowed) => {
  const isAllowed = (origin) => allowed.includes(origin);
  const guard = (req, res, next) => {
    const origin = req.get('origin');
    if (origin && !isAllowed(origin)) return res.status(403).json({ error: true, message: 'Requests from this site are not allowed.' });
    next();
  };
  const headers = cors({
    origin: (origin, callback) => callback(null, Boolean(origin) && isAllowed(origin)),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    credentials: false,
    maxAge: 600,
  });
  return [guard, headers];
};

module.exports = { createCors };
