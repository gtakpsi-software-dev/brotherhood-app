const { handle } = require('../controllers/alumniEditController');
const { PledgeTask, PledgeTaskSubmission } = require('./models');
const { parse, httpError, isHttps, ...schemas } = require('./schemas');
const { storeUpload, discardFile, copyFile, presentFile } = require('./files');
const { canManage, isPledge } = require('./permissions');
const {
  oid,
  me,
  sameId,
  includesId,
  uniqueIds,
  requireActiveTerm,
  activePledges,
  peopleBy,
  personOf,
  checkPledges,
  loadOne,
  givePoints,
  send,
} = require('./common');

const DAY_MS = 24 * 60 * 60 * 1000;
const DUPLICATE_KEY = 11000;
const NOT_FOUND = 'Task not found.';

const groupOf = (task, pledgeId) => (task.groups || []).find((g) => includesId(g.pledgeIds, pledgeId)) || null;

const audienceIds = (task, activeIds) => {
  const active = new Set(activeIds.map(String));
  let ids;
  if (task.audience === 'all') ids = [...active];
  else if (task.audience === 'selected') ids = task.pledgeIds.map(String);
  else ids = task.groups.flatMap((g) => g.pledgeIds.map(String));
  return uniqueIds(ids).filter((id) => active.has(id));
};

const inAudience = (task, pledgeId) => {
  if (task.audience === 'all') return true;
  if (task.audience === 'selected') return includesId(task.pledgeIds, pledgeId);
  return Boolean(groupOf(task, pledgeId));
};

const unitKey = (task, pledgeId) => {
  const group = task.groupSubmission ? groupOf(task, pledgeId) : null;
  return group ? `g:${group._id}` : `p:${pledgeId}`;
};

const subKey = (sub) => (sub.groupId ? `g:${sub.groupId}` : `p:${sub.pledgeId}`);

const unitFilter = (task, pledgeId) => {
  const group = task.groupSubmission ? groupOf(task, pledgeId) : null;
  return group ? { taskId: task._id, groupId: group._id } : { taskId: task._id, pledgeId: oid(pledgeId) };
};

const isOverdue = (task, now) => Boolean(task.dueAt && new Date(task.dueAt) < now);

const statusFor = (task, sub, now) => {
  if (sub) return sub.status;
  return isOverdue(task, now) ? 'missing' : 'todo';
};

const membersOf = (task, sub) => (sub.groupId ? task.groups.find((g) => sameId(g._id, sub.groupId))?.pledgeIds || [] : [sub.pledgeId]);

const presentSubmission = (sub, who) =>
  sub && {
    id: String(sub._id),
    status: sub.status,
    link: sub.link || '',
    text: sub.text || '',
    file: presentFile(sub.file),
    submittedAt: sub.submittedAt,
    submittedBy: who ? who(sub.submittedBy) : undefined,
    late: Boolean(sub.late),
    reviewComment: sub.reviewComment || '',
    reviewedAt: sub.reviewedAt,
    reviewedBy: who && sub.reviewedBy ? who(sub.reviewedBy) : undefined,
  };

const baseTask = (task) => ({
  id: String(task._id),
  title: task.title,
  brief: task.brief || '',
  links: task.links || [],
  attachment: presentFile(task.attachment),
  dueAt: task.dueAt,
  submission: task.submission,
  groupSubmission: Boolean(task.groupSubmission),
  points: task.points ?? null,
  audience: task.audience,
});

const countsFor = (task, activeIds, subs, now) => {
  const counts = { assigned: 0, todo: 0, missing: 0, submitted: 0, approved: 0, returned: 0, late: 0 };
  audienceIds(task, activeIds).forEach((id) => {
    const sub = subs.get(unitKey(task, id));
    counts.assigned += 1;
    counts[statusFor(task, sub, now)] += 1;
    if (sub?.late) counts.late += 1;
  });
  return counts;
};

const subsByTask = async (taskIds) => {
  const subs = taskIds.length ? await PledgeTaskSubmission.find({ taskId: { $in: taskIds } }).lean() : [];
  const map = new Map(taskIds.map((id) => [String(id), new Map()]));
  subs.forEach((s) => map.get(String(s.taskId))?.set(subKey(s), s));
  return map;
};

const managerTask = (task, extra = {}) => ({
  ...baseTask(task),
  pledgeIds: task.pledgeIds.map(String),
  groups: task.groups.map((g) => ({ id: String(g._id), name: g.name, pledgeIds: g.pledgeIds.map(String) })),
  archived: Boolean(task.archived),
  createdAt: task.createdAt,
  ...extra,
});

const listTasks = handle('Loading tasks', async (req, res) => {
  const term = await requireActiveTerm();
  const archived = req.query.archived === '1';
  const [tasks, pledges] = await Promise.all([
    PledgeTask.find({ termId: term._id, archived }).sort({ dueAt: 1, createdAt: 1 }).lean(),
    activePledges(),
  ]);
  const subs = await subsByTask(tasks.map((t) => t._id));
  const activeIds = pledges.map((p) => p._id);
  const now = new Date();
  send(res, {
    tasks: tasks.map((t) => managerTask(t, { counts: countsFor(t, activeIds, subs.get(String(t._id)), now) })),
    toReview: tasks.reduce((n, t) => n + [...subs.get(String(t._id)).values()].filter((s) => s.status === 'submitted').length, 0),
  });
});

const grid = handle('Loading the completion grid', async (req, res) => {
  const term = await requireActiveTerm();
  const [tasks, pledges] = await Promise.all([PledgeTask.find({ termId: term._id, archived: false }).sort({ dueAt: 1, createdAt: 1 }).lean(), activePledges()]);
  const subs = await subsByTask(tasks.map((t) => t._id));
  const now = new Date();
  const who = personOf(new Map(pledges.map((p) => [String(p._id), p])));
  send(res, {
    tasks: tasks.map((t) => ({ id: String(t._id), title: t.title, dueAt: t.dueAt })),
    rows: pledges.map((p) => ({
      pledge: who(p._id),
      cells: tasks.map((t) => {
        if (!inAudience(t, p._id)) return null;
        const sub = subs.get(String(t._id)).get(unitKey(t, p._id));
        return { status: statusFor(t, sub, now), late: Boolean(sub?.late) };
      }),
    })),
  });
});

const cleanTask = async (body) => {
  const value = parse(schemas.taskBody, body);
  await checkPledges([...value.pledgeIds, ...value.groups.flatMap((g) => g.pledgeIds)]);
  return {
    title: value.title,
    brief: value.brief,
    links: value.links,
    audience: value.audience,
    pledgeIds: value.audience === 'selected' ? value.pledgeIds.map(oid) : [],
    groups:
      value.audience === 'groups'
        ? value.groups.map((g) => ({ ...(g.id && { _id: oid(g.id) }), name: g.name, pledgeIds: g.pledgeIds.map(oid) }))
        : [],
    dueAt: value.dueAt ? new Date(value.dueAt) : null,
    submission: value.submission,
    groupSubmission: value.groupSubmission,
    points: value.points,
  };
};

const createTask = handle('Creating task', async (req, res) => {
  const term = await requireActiveTerm();
  const values = await cleanTask(req.body);
  const task = await PledgeTask.create({ ...values, termId: term._id, createdBy: me(req) });
  send(res, managerTask(task.toObject()), 201);
});

const updateTask = handle('Saving task', async (req, res) => {
  const term = await requireActiveTerm();
  const task = await loadOne(PledgeTask, req.params.id, 'Task', term._id);
  const values = await cleanTask(req.body);
  const subs = await PledgeTaskSubmission.find({ taskId: task._id }).select('groupId').lean();
  if (subs.length && values.groupSubmission !== Boolean(task.groupSubmission)) {
    throw httpError(409, "Pledges already handed this in, so it can't switch between one hand-in per group and one per pledge.");
  }
  const kept = new Set(values.groups.filter((g) => g._id).map((g) => String(g._id)));
  if (subs.some((s) => s.groupId && !kept.has(String(s.groupId)))) throw httpError(409, "A group that already handed this in can't be removed.");
  const saved = await PledgeTask.findByIdAndUpdate(task._id, { $set: values }, { new: true, runValidators: true }).lean();
  send(res, managerTask(saved));
});

const archiveTask = handle('Archiving task', async (req, res) => {
  const term = await requireActiveTerm();
  const task = await loadOne(PledgeTask, req.params.id, 'Task', term._id);
  const { archived } = parse(schemas.archive, req.body);
  const saved = await PledgeTask.findByIdAndUpdate(task._id, { $set: { archived } }, { new: true }).lean();
  send(res, managerTask(saved));
});

const duplicateTask = handle('Copying task', async (req, res) => {
  const term = await requireActiveTerm();
  const task = await loadOne(PledgeTask, req.params.id, 'Task', term._id);
  const attachment = await copyFile(task.attachment);
  const copy = await PledgeTask.create({
    termId: term._id,
    title: `${task.title} (copy)`.slice(0, 120),
    brief: task.brief,
    links: task.links,
    attachment,
    audience: task.audience,
    pledgeIds: task.pledgeIds,
    groups: task.groups.map((g) => ({ name: g.name, pledgeIds: g.pledgeIds })),
    dueAt: task.dueAt ? new Date(new Date(task.dueAt).getTime() + 7 * DAY_MS) : null,
    submission: task.submission,
    groupSubmission: task.groupSubmission,
    points: task.points,
    createdBy: me(req),
  });
  send(res, managerTask(copy.toObject()), 201);
});

const uploadAttachment = handle('Uploading attachment', async (req, res) => {
  const term = await requireActiveTerm();
  const task = await loadOne(PledgeTask, req.params.id, 'Task', term._id);
  const stored = await storeUpload(req.file);
  if (!stored) throw httpError(400, 'Choose a PDF, PNG or JPEG.');
  const saved = await PledgeTask.findByIdAndUpdate(task._id, { $set: { attachment: stored } }, { new: true }).lean();
  await discardFile(task.attachment?.fileId);
  send(res, managerTask(saved));
});

const removeAttachment = handle('Removing attachment', async (req, res) => {
  const term = await requireActiveTerm();
  const task = await loadOne(PledgeTask, req.params.id, 'Task', term._id);
  const saved = await PledgeTask.findByIdAndUpdate(task._id, { $set: { attachment: null } }, { new: true }).lean();
  await discardFile(task.attachment?.fileId);
  send(res, managerTask(saved));
});

const pledgeTask = async (task, pledgeId, sub) => {
  const group = groupOf(task, pledgeId);
  const people = await peopleBy(group ? group.pledgeIds : []);
  const who = personOf(people);
  return {
    ...baseTask(task),
    status: statusFor(task, sub, new Date()),
    group: group ? { name: group.name, members: group.pledgeIds.filter((id) => !sameId(id, pledgeId)).map(who) } : null,
    mine: presentSubmission(sub, null),
  };
};

const reviewTask = async (task, activeIds) => {
  const subs = await PledgeTaskSubmission.find({ taskId: task._id }).sort({ submittedAt: 1 }).lean();
  const audience = audienceIds(task, activeIds);
  const people = await peopleBy([...audience, ...subs.flatMap((s) => [s.pledgeId, s.submittedBy, s.reviewedBy]), ...task.groups.flatMap((g) => g.pledgeIds)]);
  const who = personOf(people);
  const byKey = new Map(subs.map((s) => [subKey(s), s]));
  const unitOf = (key, id) => {
    if (key.startsWith('g:')) {
      const group = task.groups.find((g) => `g:${g._id}` === key);
      return { key, group: group ? { id: String(group._id), name: group.name } : null, members: (group?.pledgeIds || []).map(who) };
    }
    return { key, group: null, members: [who(id)] };
  };
  const units = new Map();
  audience.forEach((id) => {
    const key = unitKey(task, id);
    if (!units.has(key)) units.set(key, unitOf(key, id));
  });
  const now = new Date();
  return {
    ...managerTask(task, { counts: countsFor(task, activeIds, byKey, now) }),
    submissions: subs.map((s) => ({ ...presentSubmission(s, who), ...unitOf(subKey(s), s.pledgeId) })),
    waiting: [...units.values()].filter((u) => !byKey.has(u.key)).map((u) => ({ ...u, status: statusFor(task, null, now) })),
  };
};

const getTask = handle('Loading task', async (req, res) => {
  const term = await requireActiveTerm();
  const task = await loadOne(PledgeTask, req.params.id, 'Task', term._id);
  if (canManage(req)) {
    const pledges = await activePledges();
    return send(res, await reviewTask(task, pledges.map((p) => p._id)));
  }
  if (!isPledge(req)) throw httpError(403, 'You do not have access to this.');
  if (task.archived || !inAudience(task, req.user.id)) throw httpError(404, NOT_FOUND);
  const sub = await PledgeTaskSubmission.findOne(unitFilter(task, req.user.id)).lean();
  send(res, await pledgeTask(task, req.user.id, sub));
});

const contentFor = (task, body, file, existing) => {
  const link = body.link || '';
  const text = body.text || '';
  const has = { link: Boolean(link), text: Boolean(text), file: Boolean(file) };
  const only = (kind) => Object.entries(has).some(([k, v]) => v && k !== kind);
  if (link && !isHttps(link)) throw httpError(400, 'Links must start with https://.');
  switch (task.submission) {
    case 'none':
      if (has.link || has.text || has.file) throw httpError(400, 'This task only needs to be marked done.');
      break;
    case 'link':
      if (only('link') || !has.link) throw httpError(400, 'This task takes a link.');
      break;
    case 'text':
      if (only('text') || !has.text) throw httpError(400, 'This task takes a written answer.');
      break;
    case 'file':
      if (only('file') || (!has.file && !existing?.file)) throw httpError(400, 'This task takes a PDF, PNG or JPEG file.');
      break;
    default:
      if (!has.link && !has.text && !has.file && !existing?.file) throw httpError(400, 'Add a link, a file or a written answer.');
  }
  return { link, text };
};

const upsertSubmission = async (filter, update) => {
  try {
    return await PledgeTaskSubmission.findOneAndUpdate(filter, update, { upsert: true, new: true, runValidators: true }).lean();
  } catch (error) {
    if (error.code !== DUPLICATE_KEY) throw error;
    return PledgeTaskSubmission.findOneAndUpdate(filter, update, { new: true }).lean();
  }
};

const submit = handle('Handing in task', async (req, res) => {
  const term = await requireActiveTerm();
  const task = await loadOne(PledgeTask, req.params.id, 'Task', term._id);
  if (task.archived || !inAudience(task, req.user.id)) throw httpError(404, NOT_FOUND);
  const filter = unitFilter(task, req.user.id);
  const existing = await PledgeTaskSubmission.findOne(filter).lean();
  if (existing?.status === 'approved') throw httpError(409, "This was already approved, so it can't be changed.");
  const body = parse(schemas.submissionBody, req.body);
  const content = contentFor(task, body, req.file, existing);
  const stored = req.file ? await storeUpload(req.file) : null;
  if (req.file && !stored) throw httpError(400, 'Files must be a PDF, PNG or JPEG.');
  const now = new Date();
  const checkOff = task.submission === 'none';
  const set = {
    ...content,
    submittedAt: now,
    submittedBy: me(req),
    status: checkOff ? 'approved' : 'submitted',
    ...(checkOff && { reviewedAt: now, reviewedBy: null }),
  };
  if (stored) set.file = stored;
  else if (!['file', 'any'].includes(task.submission)) set.file = null;
  const saved = await upsertSubmission(filter, { $set: set, $setOnInsert: { termId: term._id, late: isOverdue(task, now) } });
  if (existing?.file && !sameId(existing.file.fileId, saved.file?.fileId)) await discardFile(existing.file.fileId);
  if (checkOff) await givePoints({ userIds: membersOf(task, saved), points: task.points, source: 'task', sourceId: task._id, reason: task.title });
  send(res, await pledgeTask(task, req.user.id, saved));
});

const reviewSubmission = handle('Reviewing hand-in', async (req, res) => {
  const term = await requireActiveTerm();
  const sub = await loadOne(PledgeTaskSubmission, req.params.id, 'Hand-in', term._id);
  const task = await loadOne(PledgeTask, sub.taskId, 'Task', term._id);
  const { decision, comment } = parse(schemas.review, req.body);
  const status = decision === 'approve' ? 'approved' : 'returned';
  const saved = await PledgeTaskSubmission.findByIdAndUpdate(
    sub._id,
    { $set: { status, reviewComment: comment, reviewedBy: me(req), reviewedAt: new Date() } },
    { new: true }
  ).lean();
  if (status === 'approved' && sub.status !== 'approved') {
    await givePoints({ userIds: membersOf(task, saved), points: task.points, source: 'task', sourceId: task._id, reason: task.title });
  }
  const people = await peopleBy([saved.submittedBy, saved.reviewedBy]);
  send(res, presentSubmission(saved, personOf(people)));
});

const tasksForPledge = async (term, pledgeId, now = new Date()) => {
  const tasks = (await PledgeTask.find({ termId: term._id, archived: false }).sort({ dueAt: 1, createdAt: 1 }).lean()).filter((t) => inAudience(t, pledgeId));
  if (!tasks.length) return [];
  const filters = tasks.map((t) => unitFilter(t, pledgeId));
  const subs = await PledgeTaskSubmission.find({ $or: filters }).lean();
  const byTask = new Map(subs.map((s) => [String(s.taskId), s]));
  return tasks.map((t) => {
    const sub = byTask.get(String(t._id));
    return {
      id: String(t._id),
      title: t.title,
      dueAt: t.dueAt,
      submission: t.submission,
      points: t.points ?? null,
      group: groupOf(t, pledgeId)?.name || null,
      status: statusFor(t, sub, now),
      late: Boolean(sub?.late),
      reviewComment: sub?.status === 'returned' ? sub.reviewComment : '',
    };
  });
};

const reviewCount = async (termId) => {
  const tasks = await PledgeTask.find({ termId, archived: false }).select('_id').lean();
  return tasks.length ? PledgeTaskSubmission.countDocuments({ taskId: { $in: tasks.map((t) => t._id) }, status: 'submitted' }) : 0;
};

module.exports = {
  listTasks,
  grid,
  createTask,
  updateTask,
  archiveTask,
  duplicateTask,
  uploadAttachment,
  removeAttachment,
  getTask,
  submit,
  reviewSubmission,
  tasksForPledge,
  reviewCount,
  inAudience,
};
