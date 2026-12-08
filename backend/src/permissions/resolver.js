const { PermissionGroup } = require('./models');
const { PERMISSIONS, BY_KEY, FLAGS } = require('./registry');

const CACHE_MS = 30 * 1000;
const RANK = { pledge: 1, brother: 2, admin: 3 };
const ROLE_LABEL = { pledge: 'Every pledge', brother: 'Every brother', admin: 'Every admin' };

let cache = null;

const loadGroups = async () => {
  if (cache && cache.expires > Date.now()) return cache.groups;
  const groups = await PermissionGroup.find({}).select('name permissions members directorships').lean();
  cache = { groups, expires: Date.now() + CACHE_MS };
  return groups;
};

const clearPermissionCache = () => {
  cache = null;
};

const normalize = (value) => String(value || '').trim().toLowerCase();

const isAdmin = (user) => user.role === 'admin';

const directorshipsOf = (user) => new Set((user.directory?.directorships || []).map(normalize).filter(Boolean));

const groupSource = (group, user, directorships) => {
  const id = String(user._id || user.id);
  if (group.members.some((m) => String(m) === id)) return { type: 'group', id: String(group._id), name: group.name, via: 'member' };
  const match = group.directorships.find((d) => directorships.has(normalize(d)));
  return match ? { type: 'group', id: String(group._id), name: group.name, via: `directorship: ${match.trim()}` } : null;
};

const grantsFor = (user, groups) => {
  const grants = new Map(PERMISSIONS.map((p) => [p.key, []]));
  const add = (key, source) => grants.get(key)?.push(source);
  if (isAdmin(user)) PERMISSIONS.forEach((p) => add(p.key, { type: 'admin', name: 'Admin' }));
  PERMISSIONS.forEach((p) => {
    const role = p.roles.find((r) => (RANK[user.role] || 0) >= RANK[r]);
    if (role && !isAdmin(user)) add(p.key, { type: 'role', name: ROLE_LABEL[role] });
    if (p.flag && user[p.flag]) add(p.key, { type: 'flag', name: FLAGS[p.flag] });
  });
  const directorships = directorshipsOf(user);
  groups.forEach((group) => {
    const source = groupSource(group, user, directorships);
    if (source) group.permissions.filter((key) => BY_KEY.has(key)).forEach((key) => add(key, source));
  });
  return grants;
};

const blockedFor = (user, permission) => user.role === 'pledge' && permission.neverPledge;

const explain = (user, groups) => {
  const grants = grantsFor(user, groups);
  return PERMISSIONS.map((p) => {
    const sources = grants.get(p.key);
    const blocked = sources.length > 0 && blockedFor(user, p);
    return { key: p.key, granted: sources.length > 0 && !blocked, blocked, sources };
  });
};

const explainPermissions = async (user) => explain(user, await loadGroups());

const effectivePermissions = async (user) => {
  if (!user || user.isActive === false) return new Set();
  const rows = explain(user, await loadGroups());
  return new Set(rows.filter((r) => r.granted).map((r) => r.key));
};

const hasPermission = async (user, key) => {
  if (!BY_KEY.has(key)) throw new Error(`Unknown permission: ${key}`);
  return (await effectivePermissions(user)).has(key);
};

module.exports = { effectivePermissions, explainPermissions, hasPermission, clearPermissionCache, normalize };
