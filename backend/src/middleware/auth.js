const mongoose = require('mongoose');
const { User } = require('../models');
const { verifyToken } = require('../utils/jwt');
const { effectivePermissions } = require('../permissions/resolver');

const RANK = { pledge: 1, brother: 2, admin: 3 };
const POLL_USER_TTL_MS = 10 * 1000;
const POLL_USER_MAX = 2000;

const findUser = (id) =>
  User.findOne({ _id: id, isActive: true, password: { $exists: true } })
    .select('email role alumniEditor pledgeEd owner tokenVersion directory.directorships')
    .lean();

const pollUsers = new Map();

const cachedUser = async (id) => {
  const hit = pollUsers.get(id);
  if (hit && hit.expires > Date.now()) return hit.user;
  const user = await findUser(id);
  if (pollUsers.size >= POLL_USER_MAX) pollUsers.clear();
  if (user) pollUsers.set(id, { user, expires: Date.now() + POLL_USER_TTL_MS * (0.5 + Math.random()) });
  else pollUsers.delete(id);
  return user;
};

const forgetSession = (id) => pollUsers.delete(String(id));

const signIn = (lookup) => async (req, res, next) => {
  const header = req.headers.authorization || '';
  const decoded = header.startsWith('Bearer ') ? verifyToken(header.slice(7)) : null;
  if (!decoded || !mongoose.isValidObjectId(decoded.id)) {
    return res.status(401).json({ error: true, message: 'Please sign in again.' });
  }

  try {
    const user = await lookup(String(decoded.id));
    if (!user || (decoded.v || 0) !== (user.tokenVersion || 0)) {
      return res.status(401).json({ error: true, message: 'Please sign in again.' });
    }
    const permissions = await effectivePermissions(user);
    req.user = {
      id: String(user._id),
      email: user.email,
      role: user.role,
      canEditAlumni: permissions.has('alumni.edit'),
      canPledgeEd: permissions.has('pledgeEd.dashboards'),
      isOwner: user.role === 'admin' && Boolean(user.owner),
      permissions,
    };
    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(500).json({ error: true, message: 'Internal server error.' });
  }
};

const authenticate = signIn(findUser);

const authenticatePoll = signIn(cachedUser);

const requireRole = (minimum) => {
  if (!RANK[minimum]) throw new Error(`Unknown role: ${minimum}`);
  return (req, res, next) => {
    if ((RANK[req.user?.role] || 0) < RANK[minimum]) {
      return res.status(403).json({ error: true, message: 'You do not have access to this.' });
    }
    next();
  };
};

const isAdmin = requireRole('admin');
const isBrother = requireRole('brother');

const isOwner = (req, res, next) => {
  if (!req.user?.isOwner) {
    return res.status(403).json({ error: true, message: 'Only owners can do this.' });
  }
  next();
};

const canEditAlumni = (req, res, next) => {
  if (!req.user?.canEditAlumni) {
    return res.status(403).json({ error: true, message: 'You do not have access to this.' });
  }
  next();
};

const canPledgeEd = (req, res, next) => {
  if (!req.user?.canPledgeEd) {
    return res.status(403).json({ error: true, message: 'You do not have access to this.' });
  }
  next();
};

module.exports = {
  canPledgeEd,
  authenticate,
  authenticatePoll,
  forgetSession,
  requireRole,
  isAdmin,
  isBrother,
  isOwner,
  canEditAlumni
};
