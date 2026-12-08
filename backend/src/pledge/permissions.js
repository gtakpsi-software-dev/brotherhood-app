const PLEDGE_PERMISSIONS = [
  {
    key: 'pledgeProgram.manage',
    area: 'pledgeEd',
    label: 'Create pledge tasks, feedback sessions and mock interview pairings, review hand-ins, release feedback and see every pledge program record.',
    flag: 'pledgeEd',
    neverPledge: true,
  },
  {
    key: 'pledgeProgram.scribe',
    area: 'pledgeEd',
    label: 'Take notes in every live pledge feedback session. Pledge eds can also add scribes to a single session.',
    neverPledge: true,
  },
];

const isPledge = (req) => req.user?.role === 'pledge';
const has = (req, key) => !isPledge(req) && (req.user?.role === 'admin' || Boolean(req.user?.permissions?.has(key)));

const canManage = (req) => has(req, 'pledgeProgram.manage') || has(req, 'pledgeEd.dashboards');
const canScribeAll = (req) => canManage(req) || has(req, 'pledgeProgram.scribe');
const isBrotherUp = (req) => ['brother', 'admin'].includes(req.user?.role);

const forbid = (res) => res.status(403).json({ error: true, message: 'You do not have access to this.' });

const requireManage = (req, res, next) => (canManage(req) ? next() : forbid(res));
const requirePledge = (req, res, next) => (isPledge(req) ? next() : forbid(res));
const requireBrother = (req, res, next) => (isBrotherUp(req) ? next() : forbid(res));

module.exports = { PLEDGE_PERMISSIONS, isPledge, canManage, canScribeAll, isBrotherUp, requireManage, requirePledge, requireBrother };
