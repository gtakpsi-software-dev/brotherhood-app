const { User } = require('../models');
const { handle } = require('../controllers/alumniEditController');
const { PointsSemester, PointsCategory, ChapterEvent, PointsEntry, REQUIREMENT_KEYS, CATEGORY_TYPES } = require('./models');
const schemas = require('./schemas');
const { parse, httpError } = schemas;
const { canManagePoints, canViewPoints, canManageEvents } = require('./permissions');
const {
  OTHER,
  isId,
  keyOf,
  nameOf,
  namesFor,
  semesterLabel,
  newestFirst,
  pickSemester,
  categoriesOf,
  ledger,
  summaryFor,
  memberDetail,
  presentEntry,
} = require('./ledger');
const { matchLines } = require('./match');
const { toCsv } = require('./csv');

const DUPLICATE_KEY = 11000;
const RECENT_MAX = 200;
const MEMBER_FIELDS = 'firstName lastName altName email role directory.status directory.tier directory.gtEmail';

const members = () => User.find({ isActive: true }).select(MEMBER_FIELDS).collation({ locale: 'en', strength: 2 }).sort({ lastName: 1, firstName: 1 }).lean();

const statusLabel = (user) => user.directory?.status || (user.role === 'pledge' ? 'Pledge' : '');

const presentSemester = (s) => ({
  id: String(s._id),
  term: s.term,
  year: s.year,
  label: semesterLabel(s),
  status: s.status,
  requirements: s.requirements || [],
  finesNote: s.finesNote || '',
});

const presentCategory = (c) => ({
  id: String(c._id),
  name: c.name,
  type: c.type,
  defaultPoints: c.defaultPoints,
  cap: c.cap ?? null,
  notes: c.notes || '',
});

const allSemesters = async () => (await PointsSemester.find({}).lean()).sort(newestFirst);

const semesterOr404 = async (id) => {
  const semester = await pickSemester(id);
  if (!semester) throw httpError(404, 'Semester not found.');
  return semester;
};

const me = handle('Loading your points', async (req, res) => {
  const semesters = await allSemesters();
  const can = { view: canViewPoints(req), manage: canManagePoints(req), events: canManageEvents(req) };
  const list = semesters.map((s) => ({ id: String(s._id), label: semesterLabel(s), status: s.status }));
  const semester = await pickSemester(req.query.semester ? String(req.query.semester) : null);
  if (!semester) return res.status(200).json({ error: false, data: { can, semesters: list, semester: null } });

  const user = await User.findById(req.user.id).select(MEMBER_FIELDS).lean();
  const categories = await categoriesOf(semester._id);
  const row = (await ledger(semester, categories, [user._id])).get(String(user._id));
  const detail = await memberDetail(semester, user._id);
  const raw = new Map();
  [...detail.attended.map((a) => [a.categoryId, a.points]), ...detail.entries.map((e) => [e.categoryId, e.points])]
    .filter(([, points]) => points > 0)
    .forEach(([id, points]) => raw.set(keyOf(id), (raw.get(keyOf(id)) || 0) + points));
  const breakdown = [...categories.map(presentCategory), { id: OTHER, name: 'Other', type: 'Other', cap: null }]
    .map((c) => ({ ...c, points: row?.cells[c.id] || 0, capped: c.cap !== null && (raw.get(c.id) || 0) > c.cap }))
    .filter((c) => c.id !== OTHER || c.points !== 0);

  res.status(200).json({
    error: false,
    data: {
      can,
      semesters: list,
      semester: presentSemester(semester),
      status: statusLabel(user),
      ...summaryFor(semester, user, row),
      categories: breakdown,
      attended: detail.attended,
      adjustments: detail.entries.map(({ createdBy, voided, voidedAt, voidedBy, voidReason, ...rest }) => rest),
    },
  });
});

const listSemesters = handle('Loading semesters', async (req, res) => {
  res.status(200).json({ error: false, data: { semesters: (await allSemesters()).map(presentSemester), statuses: REQUIREMENT_KEYS, types: CATEGORY_TYPES } });
});

const createSemester = handle('Creating semester', async (req, res) => {
  const input = parse(schemas.semesterCreate, req.body);
  const first = !(await PointsSemester.exists({ status: 'active' }));
  const semester = await PointsSemester.create({ ...input, status: first ? 'active' : 'closed', createdBy: req.user.id }).catch((error) => {
    if (error.code === DUPLICATE_KEY) throw httpError(409, `${input.term} ${input.year} already exists.`);
    throw error;
  });
  res.status(201).json({ error: false, data: presentSemester(semester.toObject()) });
});

const updateSemester = handle('Saving semester', async (req, res) => {
  const semester = await semesterOr404(req.params.id);
  const input = parse(schemas.semesterUpdate, req.body);
  if (input.status === 'active' && semester.status !== 'active') {
    await PointsSemester.updateMany({ status: 'active', _id: { $ne: semester._id } }, { $set: { status: 'closed' } });
  }
  const updated = await PointsSemester.findByIdAndUpdate(semester._id, { $set: input }, { new: true, runValidators: true }).lean();
  res.status(200).json({ error: false, data: presentSemester(updated) });
});

const seedSemester = handle('Copying categories', async (req, res) => {
  const semester = await semesterOr404(req.params.id);
  if (await PointsCategory.exists({ semesterId: semester._id })) throw httpError(409, 'This semester already has categories.');
  const others = (await allSemesters()).filter((s) => String(s._id) !== String(semester._id));
  const older = others.filter((s) => newestFirst(semester, s) < 0);
  let source = null;
  for (const candidate of [...older, ...others]) {
    if (await PointsCategory.exists({ semesterId: candidate._id })) {
      source = candidate;
      break;
    }
  }
  if (!source) throw httpError(404, 'No earlier semester has categories to copy.');
  const copied = await categoriesOf(source._id);
  await PointsCategory.insertMany(
    copied.map((c, order) => ({ semesterId: semester._id, name: c.name, type: c.type, defaultPoints: c.defaultPoints, cap: c.cap, notes: c.notes, order }))
  );
  if (!semester.requirements?.length && source.requirements?.length) {
    await PointsSemester.updateOne({ _id: semester._id }, { $set: { requirements: source.requirements } });
  }
  res.status(200).json({
    error: false,
    data: { from: semesterLabel(source), count: copied.length, categories: (await categoriesOf(semester._id)).map(presentCategory) },
  });
});

const listCategories = handle('Loading categories', async (req, res) => {
  const semester = await semesterOr404(req.params.id);
  res.status(200).json({ error: false, data: (await categoriesOf(semester._id)).map(presentCategory) });
});

const saveCategories = handle('Saving categories', async (req, res) => {
  const semester = await semesterOr404(req.params.id);
  const { categories } = parse(schemas.categories, req.body);
  const existing = await categoriesOf(semester._id);
  const existingIds = new Set(existing.map((c) => String(c._id)));
  if (categories.some((c) => c.id && !existingIds.has(c.id))) throw httpError(400, 'One of those categories is from another semester.');
  const keep = new Set(categories.filter((c) => c.id).map((c) => c.id));
  const removed = existing.filter((c) => !keep.has(String(c._id)));
  for (const c of removed) {
    const used = (await ChapterEvent.exists({ categoryId: c._id })) || (await PointsEntry.exists({ categoryId: c._id }));
    if (used) throw httpError(409, `"${c.name}" has events or points, so it can't be removed.`);
  }
  try {
    if (removed.length) await PointsCategory.deleteMany({ _id: { $in: removed.map((c) => c._id) } });
    for (const [order, { id, ...fields }] of categories.entries()) {
      if (id) await PointsCategory.updateOne({ _id: id }, { $set: { ...fields, order } }, { runValidators: true });
      else await PointsCategory.create({ ...fields, order, semesterId: semester._id });
    }
  } catch (error) {
    if (error.code === DUPLICATE_KEY) throw httpError(409, 'Two categories have the same name.');
    throw error;
  }
  res.status(200).json({ error: false, data: (await categoriesOf(semester._id)).map(presentCategory) });
});

const buildTable = async (semester) => {
  const [categories, people] = await Promise.all([categoriesOf(semester._id), members()]);
  const totals = await ledger(semester, categories, null);
  const rows = people.map((user) => {
    const row = totals.get(String(user._id));
    return {
      id: String(user._id),
      name: nameOf(user),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
      status: statusLabel(user),
      tier: user.directory?.tier || '',
      ...summaryFor(semester, user, row),
      cells: row?.cells || {},
    };
  });
  const hasOther = rows.some((r) => r.cells[OTHER] !== undefined);
  return { categories: categories.map(presentCategory), hasOther, rows };
};

const table = handle('Loading points', async (req, res) => {
  const semester = await semesterOr404(req.query.semester ? String(req.query.semester) : null);
  res.status(200).json({ error: false, data: { semester: presentSemester(semester), statuses: REQUIREMENT_KEYS, ...(await buildTable(semester)) } });
});

const memberEntries = handle('Loading entries', async (req, res) => {
  const semester = await semesterOr404(req.params.id);
  if (!isId(req.params.userId)) throw httpError(404, 'Member not found.');
  const user = await User.findById(req.params.userId).select(MEMBER_FIELDS).lean();
  if (!user) throw httpError(404, 'Member not found.');
  const category = req.query.category ? String(req.query.category) : null;
  const categories = await categoriesOf(semester._id);
  const row = (await ledger(semester, categories, [user._id])).get(String(user._id));
  const detail = await memberDetail(semester, user._id, { categoryKey: category, includeVoided: true });
  res.status(200).json({
    error: false,
    data: { member: { id: String(user._id), name: nameOf(user), status: statusLabel(user) }, ...summaryFor(semester, user, row), cell: category ? row?.cells[category] || 0 : null, ...detail },
  });
});

const recentEntries = handle('Loading activity', async (req, res) => {
  const semester = await semesterOr404(req.params.id);
  const entries = await PointsEntry.find({ semesterId: semester._id }).sort({ createdAt: -1 }).limit(RECENT_MAX).lean();
  const categories = new Map((await categoriesOf(semester._id)).map((c) => [String(c._id), c]));
  const names = await namesFor(entries.flatMap((e) => [e.userId, e.createdBy, e.voidedBy]));
  res.status(200).json({
    error: false,
    data: entries.map((e) => ({ ...presentEntry(e, names, categories), member: names.get(String(e.userId)) || 'Former member', memberId: String(e.userId) })),
  });
});

const matchNames = handle('Matching names', async (req, res) => {
  await semesterOr404(req.params.id);
  const { text } = parse(schemas.bulkMatch, req.body);
  res.status(200).json({ error: false, data: matchLines(text, await members()) });
});

const checkCategory = async (semester, categoryId) => {
  if (!categoryId) return null;
  const category = await PointsCategory.findOne({ _id: categoryId, semesterId: semester._id }).lean();
  if (!category) throw httpError(400, 'That category is not in this semester.');
  return category;
};

const checkMembers = async (userIds) => {
  const unique = [...new Set(userIds)];
  const found = await User.countDocuments({ _id: { $in: unique }, isActive: true });
  if (found !== unique.length) throw httpError(400, 'One of those members is no longer on the roster.');
  return unique;
};

const insertOnce = async (docs) => {
  if (!docs.length) return 0;
  const { source, sourceId } = docs[0];
  const existing = new Set(
    (await PointsEntry.find({ source, sourceId, userId: { $in: docs.map((d) => d.userId) } }).select('userId').lean()).map((e) => String(e.userId))
  );
  const fresh = docs.filter((d) => !existing.has(String(d.userId)));
  if (!fresh.length) return 0;
  try {
    return (await PointsEntry.insertMany(fresh, { ordered: false })).length;
  } catch (error) {
    if (error.code !== DUPLICATE_KEY && !error.writeErrors?.every((e) => e.code === DUPLICATE_KEY)) throw error;
    return error.insertedDocs?.length ?? 0;
  }
};

const round = (n) => Math.round(n * 100) / 100;

const addEntries = handle('Adding points', async (req, res) => {
  const input = parse(schemas.entries, req.body);
  const semester = await semesterOr404(input.semesterId);
  await checkCategory(semester, input.categoryId);
  const userIds = await checkMembers(input.userIds);
  let { points, reason } = input;
  if (input.kind === 'directorship') {
    const { title, multiplier, base } = input.directorship;
    points = round(multiplier * base);
    if (!points) throw httpError(400, 'That works out to zero points.');
    reason = [`${title} (${multiplier} × ${base})`, reason].filter(Boolean).join(' · ');
  }
  const docs = userIds.map((userId) => ({
    semesterId: semester._id,
    userId,
    categoryId: input.categoryId,
    points,
    reason,
    source: input.kind,
    sourceId: input.batchId,
    createdBy: req.user.id,
  }));
  const added = await insertOnce(docs);
  res.status(201).json({ error: false, data: { added, points } });
});

const setTotal = handle('Setting total', async (req, res) => {
  const input = parse(schemas.setTotal, req.body);
  const semester = await semesterOr404(input.semesterId);
  const [userId] = await checkMembers([input.userId]);
  const categories = await categoriesOf(semester._id);
  const current = (await ledger(semester, categories, [userId])).get(String(userId))?.total || 0;
  const points = round(input.total - current);
  if (!points) throw httpError(400, `Their total is already ${input.total}.`);
  const added = await insertOnce([
    {
      semesterId: semester._id,
      userId,
      categoryId: null,
      points,
      reason: `Total set to ${input.total} · ${input.reason}`,
      source: 'manual',
      sourceId: input.batchId,
      createdBy: req.user.id,
    },
  ]);
  res.status(201).json({ error: false, data: { added, points } });
});

const voidEntry = handle('Voiding entry', async (req, res) => {
  const { reason } = parse(schemas.voidEntry, req.body);
  if (!isId(req.params.id)) throw httpError(404, 'Entry not found.');
  const updated = await PointsEntry.findOneAndUpdate(
    { _id: req.params.id, voidedAt: null },
    { $set: { voidedAt: new Date(), voidedBy: req.user.id, voidReason: reason } },
    { new: true }
  ).lean();
  if (!updated) {
    if (await PointsEntry.exists({ _id: req.params.id })) throw httpError(409, 'That entry was already voided.');
    throw httpError(404, 'Entry not found.');
  }
  res.status(200).json({ error: false, data: { id: String(updated._id), voidedAt: updated.voidedAt } });
});

const exportCsv = handle('Exporting points', async (req, res) => {
  const semester = await semesterOr404(req.params.id);
  const { categories, hasOther, rows } = await buildTable(semester);
  const columns = [...categories.map((c) => ({ key: c.id, name: c.name })), ...(hasOther ? [{ key: OTHER, name: 'Other' }] : [])];
  const lines = [
    ['Name', 'Email', 'Status', 'Tier', 'Total', 'Needed', 'Difference', ...columns.map((c) => c.name)],
    ...rows.map((r) => [r.name, r.email, r.status, r.tier, r.total, r.needed, r.difference, ...columns.map((c) => r.cells[c.key] ?? 0)]),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="points-${semester.term.toLowerCase()}-${semester.year}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(toCsv(lines));
});

module.exports = {
  me,
  listSemesters,
  createSemester,
  updateSemester,
  seedSemester,
  listCategories,
  saveCategories,
  table,
  memberEntries,
  recentEntries,
  matchNames,
  addEntries,
  setTotal,
  voidEntry,
  exportCsv,
};
