const POINTS_PERMISSIONS = [
  { key: 'events.manage', area: 'points', label: 'Create and edit chapter events, run check-in and mark attendance.', neverPledge: true },
  { key: 'points.manage', area: 'points', label: 'Points semesters, categories and requirements, adding or voiding points, and export.', neverPledge: true },
  { key: 'points.view', area: 'points', label: "See every member's points.", neverPledge: true },
];

const has = (req, key) => req.user?.role === 'admin' || Boolean(req.user?.permissions?.has(key));

const canManagePoints = (req) => has(req, 'points.manage');
const canViewPoints = (req) => canManagePoints(req) || has(req, 'points.view');
const canManageEvents = (req) => has(req, 'events.manage');

const forbid = (res) => res.status(403).json({ error: true, message: 'You do not have access to this.' });

const requirePoints = (check) => (req, res, next) => (check(req) ? next() : forbid(res));

module.exports = { POINTS_PERMISSIONS, canManagePoints, canViewPoints, canManageEvents, requirePoints, forbid };
