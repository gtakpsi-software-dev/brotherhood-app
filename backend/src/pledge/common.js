const mongoose = require('mongoose');
const { User } = require('../models');
const { requireActiveTerm, activeTerm, fullName } = require('../utils/feedbackData');
const { photoUrl } = require('../utils/photoUrl');
const { awardPoints } = require('../points/ledger');
const { httpError } = require('./schemas');

const PERSON_FIELDS = 'firstName lastName photo role isActive';

const isId = (id) => mongoose.isObjectIdOrHexString(id);
const oid = (id) => new mongoose.Types.ObjectId(String(id));
const me = (req) => oid(req.user.id);
const sameId = (a, b) => a != null && b != null && String(a) === String(b);
const includesId = (list, id) => (list || []).some((v) => sameId(v, id));
const uniqueIds = (list) => [...new Set((list || []).map(String))];

const activePledges = () => User.find({ role: 'pledge', isActive: true }).select(PERSON_FIELDS).collation({ locale: 'en', strength: 2 }).sort({ firstName: 1, lastName: 1 }).lean();

const activeBrothers = () =>
  User.find({ role: { $in: ['brother', 'admin'] }, isActive: true }).select(PERSON_FIELDS).collation({ locale: 'en', strength: 2 }).sort({ firstName: 1, lastName: 1 }).lean();

const peopleBy = async (ids) => {
  const unique = uniqueIds(ids.filter(Boolean));
  if (!unique.length) return new Map();
  const users = await User.find({ _id: { $in: unique } }).select(PERSON_FIELDS).lean();
  return new Map(users.map((u) => [String(u._id), u]));
};

const personOf = (people) => (id) => {
  if (!id) return null;
  const user = people.get(String(id));
  return { id: String(id), name: user ? fullName(user) : 'Former member', photoUrl: user?.isActive ? photoUrl(user) : null };
};

const checkPeople = async (ids, roles, message) => {
  const unique = uniqueIds(ids);
  if (!unique.length) return [];
  const found = await User.countDocuments({ _id: { $in: unique }, isActive: true, role: { $in: roles } });
  if (found !== unique.length) throw httpError(400, message);
  return unique.map(oid);
};

const checkPledges = (ids) => checkPeople(ids, ['pledge'], 'One of those pledges is no longer active.');
const checkBrothers = (ids) => checkPeople(ids, ['brother', 'admin'], 'Only active brothers can be picked here.');

const loadOne = async (Model, id, label, termId) => {
  if (!isId(id)) throw httpError(404, `${label} not found.`);
  const doc = await Model.findOne({ _id: id, ...(termId && { termId }) }).lean();
  if (!doc) throw httpError(404, `${label} not found.`);
  return doc;
};

const givePoints = async ({ userIds, points, source, sourceId, reason }) => {
  if (!points) return;
  for (const userId of uniqueIds(userIds)) {
    try {
      await awardPoints({ userId, points, source, sourceId: String(sourceId), reason });
    } catch (error) {
      console.error('Pledge program points error:', error);
    }
  }
};

const send = (res, data, status = 200) => res.status(status).json({ error: false, data });

module.exports = {
  isId,
  oid,
  me,
  sameId,
  includesId,
  uniqueIds,
  requireActiveTerm,
  activeTerm,
  fullName,
  activePledges,
  activeBrothers,
  peopleBy,
  personOf,
  checkPledges,
  checkBrothers,
  loadOne,
  givePoints,
  send,
};
