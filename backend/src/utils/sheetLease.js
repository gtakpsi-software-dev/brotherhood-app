const LEASE_MS = 15 * 1000;

const later = (now) => new Date(now.getTime() + LEASE_MS);

const activeLease = (lease, now) => (lease?.userId && new Date(lease.until) > now ? lease : null);

const freeOrMine = (path, userId, now) => ({ $or: [{ [path]: null }, { [`${path}.until`]: { $lte: now } }, { [`${path}.userId`]: userId }] });

const takeLease = (Model, _id, key, userId) => {
  const now = new Date();
  const path = `leases.${key}`;
  return Model.findOneAndUpdate(
    { _id, ...freeOrMine(path, userId, now) },
    { $set: { [path]: { userId, until: later(now) } }, $inc: { rev: 1 } },
    { new: true }
  ).lean();
};

const dropLease = (Model, _id, key, userId) =>
  Model.findOneAndUpdate({ _id, [`leases.${key}.userId`]: userId }, { $set: { [`leases.${key}`]: null }, $inc: { rev: 1 } }, { new: true }).lean();

const saveLeased = (Model, _id, { field, key, userId, value, rev, leased = true }) => {
  const now = new Date();
  const lease = `leases.${key}`;
  const saved = `${field}.${key}`;
  const and = [];
  const filter = { _id };
  if (leased) Object.assign(filter, { [`${lease}.userId`]: userId, [`${lease}.until`]: { $gt: now } });
  else and.push(freeOrMine(lease, userId, now));
  if (rev === 0) and.push({ $or: [{ [saved]: null }, { [`${saved}.rev`]: 0 }] });
  else filter[`${saved}.rev`] = rev;
  if (and.length) filter.$and = and;
  const set = { [saved]: { value, updatedBy: userId, updatedAt: now, rev: rev + 1 } };
  if (leased) set[`${lease}.until`] = later(now);
  return Model.findOneAndUpdate(filter, { $set: set, $inc: { rev: 1 } }, { new: true }).lean();
};

module.exports = { LEASE_MS, activeLease, takeLease, dropLease, saveLeased };
