const mongoose = require('mongoose');
const { z } = require('zod');
const { User } = require('../models');
const { handle } = require('../controllers/alumniEditController');
const { ACTIVE_OWNER, NO_OWNER, ownerProblem } = require('../utils/owners');
const { PermissionGroup, PermissionAudit } = require('./models');
const { AREAS, PERMISSIONS, isGrantable, SUGGESTED_GROUPS } = require('./registry');
const { explainPermissions, clearPermissionCache, normalize } = require('./resolver');

const DUPLICATE_KEY = 11000;
const AUDIT_PAGE = 50;
const MEMBERS_MAX = 500;
const ROLE_CHOICES = ['admin', 'brother'];

const httpError = (status, message) => Object.assign(new Error(message), { status });
const isId = (id) => mongoose.isObjectIdOrHexString(id);
const nameOf = (user) => (user ? `${user.firstName} ${user.lastName}` : 'Former member');
const uniqueBy = (items, key) => [...new Map(items.map((i) => [key(i), i])).values()];

const groupInput = z.object({
  name: z.string({ error: 'Name the group.' }).trim().min(1, 'Name the group.').max(60, 'Group names are 60 characters or fewer.'),
  description: z.string().trim().max(300, 'Descriptions are 300 characters or fewer.').default(''),
  permissions: z
    .array(z.string(), { error: 'Permissions must be a list.' })
    .default([])
    .refine((keys) => keys.every(isGrantable), 'One of those permissions cannot be granted to a group.'),
  members: z
    .array(z.string().refine(isId, 'Not a valid member.'), { error: 'Members must be a list.' })
    .max(MEMBERS_MAX, `Groups have at most ${MEMBERS_MAX} members.`)
    .default([]),
  directorships: z
    .array(z.string().trim().min(1).max(60, 'Directorship names are 60 characters or fewer.'), { error: 'Directorships must be a list.' })
    .max(20, 'Match at most 20 directorships.')
    .default([]),
});

const parseGroup = (body) => {
  const parsed = groupInput.safeParse(body || {});
  if (!parsed.success) throw httpError(400, parsed.error.issues[0].message);
  const value = parsed.data;
  return {
    ...value,
    permissions: [...new Set(value.permissions)],
    members: [...new Set(value.members.map((id) => String(new mongoose.Types.ObjectId(id))))],
    directorships: uniqueBy(value.directorships, normalize),
  };
};

const namesFor = async (ids) => {
  const users = await User.find({ _id: { $in: ids } }).select('firstName lastName').lean();
  return new Map(users.map((u) => [String(u._id), nameOf(u)]));
};

const snapshot = (group, names) =>
  group && {
    name: group.name,
    description: group.description || '',
    permissions: [...group.permissions].sort(),
    members: group.members.map((id) => ({ id: String(id), name: names.get(String(id)) || 'Former member' })),
    directorships: [...group.directorships],
  };

const presentGroup = (group, names) => ({
  id: String(group._id),
  name: group.name,
  description: group.description || '',
  permissions: group.permissions,
  members: group.members.map(String),
  directorships: group.directorships,
  createdBy: group.createdBy ? names.get(String(group.createdBy)) || null : null,
  updatedBy: group.updatedBy ? names.get(String(group.updatedBy)) || null : null,
  createdAt: group.createdAt,
  updatedAt: group.updatedAt,
});

const listAll = async () => {
  const groups = await PermissionGroup.find({}).collation({ locale: 'en', strength: 2 }).sort({ name: 1 }).lean();
  const names = await namesFor(groups.flatMap((g) => [g.createdBy, g.updatedBy]).filter(Boolean));
  return groups.map((g) => presentGroup(g, names));
};

const audit = (req, entry) => PermissionAudit.create({ actor: req.user.id, ...entry });

const changed = () => clearPermissionCache();

const saveConflict = (error) => {
  if (error.code === DUPLICATE_KEY) throw httpError(409, 'Another group already has that name.');
  throw error;
};

const checkMembers = async (ids) => {
  if (!ids.length) return;
  const found = await User.countDocuments({ _id: { $in: ids } });
  if (found !== ids.length) throw httpError(400, 'One of those members is no longer on the roster.');
};

const findGroup = async (id) => {
  const group = isId(id) ? await PermissionGroup.findById(id).lean() : null;
  if (!group) throw httpError(404, 'Group not found.');
  return group;
};

const registry = handle('Loading permissions', async (req, res) => {
  res.status(200).json({ error: false, data: { areas: AREAS, permissions: PERMISSIONS, suggested: SUGGESTED_GROUPS } });
});

const listGroups = handle('Loading groups', async (req, res) => {
  res.status(200).json({ error: false, data: await listAll() });
});

const createGroup = handle('Creating group', async (req, res) => {
  const input = parseGroup(req.body);
  await checkMembers(input.members);
  const group = await PermissionGroup.create({ ...input, createdBy: req.user.id, updatedBy: req.user.id }).catch(saveConflict);
  changed();
  await audit(req, {
    action: 'group.create',
    targetType: 'group',
    targetId: group._id,
    targetName: group.name,
    after: snapshot(group, await namesFor(input.members)),
  });
  res.status(201).json({ error: false, data: await listAll() });
});

const updateGroup = handle('Saving group', async (req, res) => {
  const before = await findGroup(req.params.id);
  const input = parseGroup(req.body);
  await checkMembers(input.members);
  const after = await PermissionGroup.findByIdAndUpdate(before._id, { $set: { ...input, updatedBy: req.user.id } }, { new: true, runValidators: true })
    .lean()
    .catch(saveConflict);
  if (!after) throw httpError(404, 'Group not found.');
  changed();
  const names = await namesFor([...before.members, ...after.members]);
  await audit(req, {
    action: 'group.update',
    targetType: 'group',
    targetId: after._id,
    targetName: after.name,
    before: snapshot(before, names),
    after: snapshot(after, names),
  });
  res.status(200).json({ error: false, data: await listAll() });
});

const deleteGroup = handle('Deleting group', async (req, res) => {
  const group = await findGroup(req.params.id);
  await PermissionGroup.deleteOne({ _id: group._id });
  changed();
  await audit(req, {
    action: 'group.delete',
    targetType: 'group',
    targetId: group._id,
    targetName: group.name,
    before: snapshot(group, await namesFor(group.members)),
  });
  res.status(200).json({ error: false, data: await listAll() });
});

const createSuggested = handle('Creating suggested groups', async (req, res) => {
  const existing = new Set((await PermissionGroup.find({}).select('name').lean()).map((g) => normalize(g.name)));
  const missing = SUGGESTED_GROUPS.filter((g) => !existing.has(normalize(g.name)));
  for (const suggestion of missing) {
    const group = await PermissionGroup.create({ ...suggestion, createdBy: req.user.id, updatedBy: req.user.id }).catch((error) => {
      if (error.code !== DUPLICATE_KEY) throw error;
      return null;
    });
    if (group) {
      await audit(req, { action: 'group.create', targetType: 'group', targetId: group._id, targetName: group.name, after: snapshot(group, new Map()) });
    }
  }
  if (missing.length) changed();
  res.status(200).json({ error: false, data: await listAll() });
});

const roleProblem = async (req, target, role) => {
  if (!target.isActive) return [400, 'Restore their access on People first.'];
  if (target.role === 'pledge') return [400, 'Cross pledges over on People first.'];
  if (role === 'admin' && !target.password) return [400, 'Only people who have signed up can be made admins.'];
  const ownership = await ownerProblem(req.user, [target._id], { role, ...(role !== 'admin' && { owner: false }) });
  if (ownership.message) return [ownership.status, ownership.message];
  const lastAdmin = target.role === 'admin' && !(await User.exists({ _id: { $ne: target._id }, role: 'admin', isActive: true }));
  if (lastAdmin) return [400, 'The chapter needs at least one active admin.'];
  return null;
};

const brief = (user) => ({ id: String(user._id), name: nameOf(user), role: user.role, owner: user.role === 'admin' && Boolean(user.owner) });

const setRole = handle('Changing role', async (req, res) => {
  const { role } = req.body || {};
  if (!ROLE_CHOICES.includes(role)) throw httpError(400, 'Choose admin or brother.');
  const target = isId(req.params.id)
    ? await User.findById(req.params.id).select('firstName lastName role owner isActive password').lean()
    : null;
  if (!target) throw httpError(404, 'Member not found.');
  if (target.role === role) return res.status(200).json({ error: false, data: brief(target) });

  const problem = await roleProblem(req, target, role);
  if (problem) throw httpError(...problem);

  const set = { role, ...(role !== 'admin' && { owner: false }) };
  const updated = await User.findOneAndUpdate({ _id: target._id, role: target.role, isActive: true }, { $set: set }, { new: true }).lean();
  if (!updated) throw httpError(409, 'Their access just changed. Reload and try again.');
  if (target.owner && !(await User.exists(ACTIVE_OWNER))) {
    await User.updateOne({ _id: target._id }, { $set: { role: target.role, owner: true } });
    throw httpError(409, `${NO_OWNER} Nothing was changed.`);
  }
  changed();
  await audit(req, {
    action: 'role.set',
    targetType: 'user',
    targetId: target._id,
    targetName: nameOf(target),
    before: { role: target.role, owner: target.role === 'admin' && Boolean(target.owner) },
    after: { role: updated.role, owner: updated.role === 'admin' && Boolean(updated.owner) },
  });
  res.status(200).json({ error: false, data: brief(updated) });
});

const preview = handle('Loading preview', async (req, res) => {
  const user = isId(req.params.userId)
    ? await User.findById(req.params.userId).select('firstName lastName role owner isActive alumniEditor pledgeEd directory.directorships').lean()
    : null;
  if (!user) throw httpError(404, 'Member not found.');
  const rows = await explainPermissions(user);
  res.status(200).json({
    error: false,
    data: {
      user: { ...brief(user), isActive: user.isActive !== false, directorships: user.directory?.directorships || [] },
      permissions: user.isActive === false ? rows.map((r) => ({ ...r, granted: false })) : rows,
    },
  });
});

const listAudit = handle('Loading audit log', async (req, res) => {
  const before = req.query.before ? String(req.query.before) : null;
  if (before && !isId(before)) throw httpError(400, 'Bad page.');
  const entries = await PermissionAudit.find(before ? { _id: { $lt: before } } : {})
    .sort({ _id: -1 })
    .limit(AUDIT_PAGE + 1)
    .lean();
  const page = entries.slice(0, AUDIT_PAGE);
  const actors = await namesFor([...new Set(page.map((e) => String(e.actor)))]);
  res.status(200).json({
    error: false,
    data: {
      entries: page.map((e) => ({
        id: String(e._id),
        action: e.action,
        actor: actors.get(String(e.actor)) || 'Former member',
        targetType: e.targetType,
        targetId: String(e.targetId),
        targetName: e.targetName,
        before: e.before,
        after: e.after,
        createdAt: e.createdAt,
      })),
      more: entries.length > AUDIT_PAGE,
    },
  });
});

const me = (req, res) => {
  res.status(200).json({ error: false, data: { permissions: [...req.user.permissions].sort(), isOwner: req.user.isOwner } });
};

module.exports = { registry, listGroups, createGroup, updateGroup, deleteGroup, createSuggested, setRole, preview, listAudit, me };
