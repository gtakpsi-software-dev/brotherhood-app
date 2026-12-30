const { standbyTonight, writesNotes } = require('./meetingNight');

const RUSH_PERMISSIONS = [
  { key: 'rush.view', label: 'See rushees: the roster, rushee pages and your own comments.', default: 'brother' },
  { key: 'rush.comment', label: 'Comment on and rate rushees during the comment window.', default: 'brother' },
  { key: 'rush.checkin', label: 'Check rushees in at the door.', default: 'brother' },
  { key: 'rush.manage', label: 'Season settings, nights, the rushee form, publishing and closing.' },
  { key: 'rush.pis.manage', label: 'PIS slots, questions and interviewer assignments.' },
  { key: 'rush.release', label: 'Release a night\'s comments to bid committee, and open names, comments and bid comm notes to every brother before the bid vote.' },
  { key: 'rush.bidcom.manage', label: 'Choose the season\'s bid committee, set up meeting rooms and run room votes.' },
  { key: 'rush.bidcom', label: 'The bid committee workspace: comments, flags, summaries and room votes.', season: true },
  { key: 'rush.bidcom.write', label: 'Write bid committee notes and mark invites: leads, scribes and chairs.', season: true },
  { key: 'rush.sorting.edit', label: 'Move cards and edit tags on the sorting board.', season: true },
  { key: 'rush.sorting.view', label: 'See the sorting board.', season: true },
  { key: 'rush.pii', label: 'Rushee email, phone and housing, and exports with them.' },
  { key: 'rush.vote.run', label: 'Open and close bid votes.' },
];

const MEMBER_ROLES = ['brother', 'admin'];
const EVERY_MEMBER = RUSH_PERMISSIONS.filter((p) => p.default === 'brother').map((p) => p.key);
const ADMIN_ONLY = RUSH_PERMISSIONS.filter((p) => !p.default && !p.season).map((p) => p.key);

const NO_ACCESS = "You don't have access to this part of rush.";

const isAdmin = (user) => user.role === 'admin';

const granted = (user, permission) => isAdmin(user) || Boolean(user.permissions?.has(permission));

const onBidCommittee = (user, season) =>
  season?.status !== 'closed' && (Boolean(season?.bidCommittee?.some((id) => String(id) === String(user.id))) || standbyTonight(season, user.id));

const rushPermissions = (user, season) => {
  const permissions = new Set();
  if (!user || !MEMBER_ROLES.includes(user.role)) return permissions;
  EVERY_MEMBER.forEach((p) => permissions.add(p));
  ADMIN_ONLY.filter((p) => granted(user, p)).forEach((p) => permissions.add(p));
  if (isAdmin(user) || onBidCommittee(user, season)) {
    ['rush.bidcom', 'rush.sorting.edit', 'rush.sorting.view'].forEach((p) => permissions.add(p));
    if (permissions.has('rush.bidcom.manage') || writesNotes(season, user.id)) permissions.add('rush.bidcom.write');
  }
  if (season?.sorting?.brothersCanView) permissions.add('rush.sorting.view');
  return permissions;
};

const can = (user, permission, season) => rushPermissions(user, season).has(permission);

const permissionMap = (user, season) => Object.fromEntries([...rushPermissions(user, season)].sort().map((p) => [p, true]));

const forbidden = (res, message = NO_ACCESS) => res.status(403).json({ error: true, message });

const canAny = (user, permissions, season) => {
  const held = rushPermissions(user, season);
  return [].concat(permissions).some((p) => held.has(p));
};

const requireManageAny = (req, res, next) => (can(req.user, 'rush.manage', null) ? next() : forbidden(res));

const requireStaffAny = (req, res, next) => (canAny(req.user, ADMIN_ONLY, null) ? next() : forbidden(res));

module.exports = { RUSH_PERMISSIONS, ADMIN_ONLY, NO_ACCESS, rushPermissions, can, canAny, permissionMap, requireManageAny, requireStaffAny, forbidden };
