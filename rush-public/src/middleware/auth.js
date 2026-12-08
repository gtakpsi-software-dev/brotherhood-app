const BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*)$/;

const createAuth = (tokens) => (req, res, next) => {
  const match = BEARER.exec(req.get('authorization') || '');
  const email = match && match[1].length <= 2048 ? tokens.verify(match[1]) : null;
  if (!email) return res.status(401).json({ error: true, message: 'Your sign-in expired. Sign in again.' });
  req.rushee = { email };
  next();
};

module.exports = { createAuth };
