const fs = require('fs');
const path = require('path');
const { User } = require('../models');
const { cleanPhone } = require('../utils/directoryValues');
const RushSeason = require('./models/RushSeason');
const Rushee = require('./models/Rushee');
const RushBallot = require('./models/RushBallot');
const { intake, PHOTO_BUCKET } = require('./intake');
const { matchLines } = require('../points/match');
const { forgetLive } = require('./liveCache');

const MODELS_DIR = path.join(__dirname, 'models');
const KEPT_MODELS = ['RushSeason'];
const BATCH = 500;
const PAUSE_MS = 25;
const DUPLICATE_KEY = 11000;
const CASE_INSENSITIVE = { locale: 'en', strength: 2 };

const INTAKE_COLLECTIONS = ['season', 'pisslots', 'registrations', 'emailcodes', 'ratecounters'];
const PHOTO_COUNTS = { files: 'photoFiles', chunks: 'photoChunks' };

const SPECIAL_RULES = {
  RushVote: async (seasonId) => ({ ballotId: { $in: await RushBallot.distinct('_id', { seasonId }) } }),
};

const ruleFor = (model) => {
  if (SPECIAL_RULES[model.modelName]) return SPECIAL_RULES[model.modelName];
  if (model.schema.path('seasonId')) return async (seasonId) => ({ seasonId });
  throw new Error(`No purge rule for ${model.modelName}. Give it a seasonId or add it to SPECIAL_RULES in rush/close.js.`);
};

const rushModels = () =>
  fs
    .readdirSync(MODELS_DIR)
    .filter((file) => file.endsWith('.js'))
    .sort()
    .map((file) => require(path.join(MODELS_DIR, file)))
    .filter((model) => !KEPT_MODELS.includes(model.modelName));

const resumePlan = () =>
  rushModels()
    .map((model) => ({ model, collection: model.collection.collectionName, filter: ruleFor(model) }))
    .sort((a, b) => Number(Boolean(SPECIAL_RULES[b.model.modelName])) - Number(Boolean(SPECIAL_RULES[a.model.modelName])));

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ownsIntake = async (key) =>
  !(await intake().Season.exists({ _id: 'current', seasonId: { $ne: key } })) && !(await RushSeason.exists({ status: 'live', _id: { $ne: key } }));

const photoFilters = async (key, exclusive) => {
  const { Registration } = intake();
  if (exclusive) {
    const kept = await Registration.collection.distinct('photo.fileId', { seasonId: { $ne: key }, 'photo.fileId': { $ne: null } });
    return { files: { _id: { $nin: kept } }, chunks: { files_id: { $nin: kept } } };
  }
  const mine = await Registration.collection.distinct('photo.fileId', { seasonId: key, 'photo.fileId': { $ne: null } });
  return { files: { _id: { $in: mine } }, chunks: { files_id: { $in: mine } } };
};

const intakePlan = async (key) => {
  const { db } = intake();
  const exclusive = await ownsIntake(key);
  const photos = await photoFilters(key, exclusive);
  const nothing = { _id: { $in: [] } };
  return [
    { name: PHOTO_COUNTS.chunks, collection: db.collection(`${PHOTO_BUCKET}.chunks`), filter: photos.chunks },
    { name: PHOTO_COUNTS.files, collection: db.collection(`${PHOTO_BUCKET}.files`), filter: photos.files },
    { name: 'registrations', collection: db.collection('registrations'), filter: { seasonId: key } },
    { name: 'pisslots', collection: db.collection('pisslots'), filter: { seasonId: key } },
    { name: 'emailcodes', collection: db.collection('emailcodes'), filter: exclusive ? {} : nothing },
    { name: 'ratecounters', collection: db.collection('ratecounters'), filter: exclusive ? {} : nothing },
    { name: 'season', collection: db.collection('season'), filter: { _id: 'current', seasonId: key } },
  ];
};

const emptyCounts = () => ({
  resumeDb: Object.fromEntries(resumePlan().map((entry) => [entry.collection, 0])),
  intake: Object.fromEntries([...INTAKE_COLLECTIONS, PHOTO_COUNTS.files, PHOTO_COUNTS.chunks].map((name) => [name, 0])),
});

const totalOf = (counts) => [counts.resumeDb, counts.intake].flatMap(Object.values).reduce((sum, n) => sum + (n || 0), 0);

const countAll = async (season) => {
  const counts = emptyCounts();
  for (const entry of resumePlan()) {
    counts.resumeDb[entry.collection] = await entry.model.countDocuments(await entry.filter(season._id));
  }
  for (const entry of await intakePlan(String(season._id))) {
    counts.intake[entry.name] = await entry.collection.countDocuments(entry.filter);
  }
  return { ...counts, total: totalOf(counts) };
};

const deleteInBatches = async (collection, filter, onBatch) => {
  for (;;) {
    const ids = (await collection.find(filter, { projection: { _id: 1 } }).limit(BATCH).toArray()).map((d) => d._id);
    if (!ids.length) return;
    const { deletedCount } = await collection.deleteMany({ _id: { $in: ids } });
    if (deletedCount) await onBatch(deletedCount);
    if (ids.length < BATCH) return;
    await pause(PAUSE_MS);
  }
};

const SCHOOL_DOMAINS = ['gatech.edu'];
const EMAIL_SHAPE = /^\S+@\S+\.\S+$/;

const schoolDomains = () => [
  ...new Set([
    ...SCHOOL_DOMAINS,
    ...String(process.env.RUSH_EMAIL_DOMAINS || '')
      .split(',')
      .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
      .filter(Boolean),
  ]),
];

const domainOf = (email) => email.slice(email.lastIndexOf('@') + 1);

const isSchoolEmail = (email, domains = schoolDomains()) => {
  const domain = domainOf(email);
  return domains.some((d) => domain === d || domain.endsWith(`.${d}`));
};

const cleanEmail = (value) => String(value ?? '').trim().toLowerCase();

const bidRushees = (seasonId) =>
  Rushee.find({ seasonId, outcome: 'bid' }).select('_id intakeId pledgeUserId').sort({ rushNumber: 1, createdAt: 1 }).lean();

const USER_FIELDS = '_id email role directory.gtEmail';

const accountsFor = async ({ ids = [], emails = [] }) => {
  const clauses = [];
  if (ids.length) clauses.push({ _id: { $in: ids } });
  if (emails.length) clauses.push({ email: { $in: emails } }, { 'directory.gtEmail': { $in: emails } });
  if (!clauses.length) return [];
  return User.find({ $or: clauses }).collation(CASE_INSENSITIVE).select(USER_FIELDS).lean();
};

const indexAccounts = (users) => {
  const byId = new Map();
  const byEmail = new Map();
  users.forEach((u) => {
    byId.set(String(u._id), u);
    [u.email, u.directory?.gtEmail].filter(Boolean).forEach((e) => {
      const key = String(e).toLowerCase();
      if (!byEmail.has(key)) byEmail.set(key, u);
    });
  });
  return { byId, byEmail };
};

const bidList = async (season) => {
  const rushees = await bidRushees(season._id);
  const registrations = await intake()
    .Registration.find({ _id: { $in: rushees.map((r) => r.intakeId) } })
    .select('email firstName lastName phone major classYear photo.fileId')
    .lean();
  const byId = new Map(registrations.map((r) => [String(r._id), r]));
  const accounts = indexAccounts(
    await accountsFor({
      ids: rushees.map((r) => r.pledgeUserId).filter(Boolean),
      emails: registrations.map((r) => cleanEmail(r.email)).filter(Boolean),
    })
  );
  return rushees.map((rushee) => {
    const reg = byId.get(String(rushee.intakeId));
    const gtEmail = reg?.email ? cleanEmail(reg.email) : null;
    const pledge = rushee.pledgeUserId ? accounts.byId.get(String(rushee.pledgeUserId)) : null;
    const account = pledge || (gtEmail ? accounts.byEmail.get(gtEmail) : null);
    return {
      rusheeId: String(rushee._id),
      registrationId: reg ? String(reg._id) : null,
      hasPhoto: Boolean(reg?.photo?.fileId),
      firstName: reg?.firstName ?? null,
      lastName: reg?.lastName ?? null,
      gtEmail,
      phone: reg?.phone ?? null,
      major: reg?.major ?? null,
      classYear: reg?.classYear ?? null,
      accountEmail: account?.email ?? null,
      existingUserId: account ? String(account._id) : null,
      existingRole: account?.role ?? null,
      converted: Boolean(pledge),
    };
  });
};

const nameOf = (bid) => [bid.firstName, bid.lastName].filter(Boolean).join(' ') || 'A rushee';

const checkEmails = (bids, emails) => {
  const byId = new Map(bids.map((b) => [b.rusheeId, b]));
  const domains = schoolDomains();
  const owners = new Map();
  const cleaned = new Map();
  for (const [rusheeId, raw] of Object.entries(emails)) {
    const bid = byId.get(rusheeId);
    if (!bid) return { error: 'Only rushees with a bid can become pledges.' };
    const email = cleanEmail(raw);
    if (!email) continue;
    if (!EMAIL_SHAPE.test(email)) return { error: `${nameOf(bid)}'s personal email isn't a valid email address.` };
    if (isSchoolEmail(email, domains)) {
      return { error: `${nameOf(bid)}'s personal email is a school address (@${domainOf(email)}). Use their personal email; the GT email is kept on their profile.` };
    }
    if (owners.has(email)) return { error: `${nameOf(owners.get(email))} and ${nameOf(bid)} have the same personal email.` };
    owners.set(email, bid);
    cleaned.set(rusheeId, email);
  }
  return { emails: cleaned };
};

const LINES_MAX = 1000;
const EMAILS_IN_LINE = /<?(?:mailto:)?([^\s<>,;"'()]+@[^\s<>,;"'()]+\.[^\s<>,;"'()]+?)\.?>?(?=$|[\s<>,;"'()])/gi;

const parseLine = (line) => {
  const found = [...line.matchAll(EMAILS_IN_LINE)];
  const name = found
    .reduce((rest, m) => rest.replace(m[0], ' '), line)
    .replace(/[\t,;"<>()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { name, emails: found.map((m) => cleanEmail(m[1])) };
};

const matchEmails = (text, bids) => {
  const people = bids.filter((b) => b.firstName && b.lastName).map((b) => ({ _id: b.rusheeId, firstName: b.firstName, lastName: b.lastName }));
  const byId = new Map(bids.map((b) => [b.rusheeId, b]));
  const domains = schoolDomains();
  const takenBids = new Set();
  const takenEmails = new Set();
  const matched = [];
  const unmatched = [];
  String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, LINES_MAX)
    .forEach((line) => {
      const miss = (reason) => unmatched.push({ line, reason });
      const { name, emails } = parseLine(line);
      if (!emails.length) return miss('noEmail');
      const email = emails.find((e) => !isSchoolEmail(e, domains));
      if (!email) return miss('schoolEmail');
      if (!name) return miss('noName');
      const hit = matchLines(name, people);
      if (hit.ambiguous.length) return miss('ambiguous');
      const found = hit.matched[0];
      if (!found) return miss('noName');
      const bid = byId.get(found.userId);
      if (bid.converted || bid.existingUserId) return miss('hasAccount');
      if (takenBids.has(bid.rusheeId) || takenEmails.has(email)) return miss('duplicate');
      takenBids.add(bid.rusheeId);
      takenEmails.add(email);
      matched.push({ line, rusheeId: bid.rusheeId, name: found.name, email, via: found.via });
    });
  return { matched, unmatched };
};

const conversionOf = (season) => ({
  done: Boolean(season.convertedAt),
  at: season.convertedAt || null,
  pledgeClass: season.conversion?.pledgeClass?.term ? `${season.conversion.pledgeClass.term} ${season.conversion.pledgeClass.year}` : null,
  created: season.conversion?.created || 0,
  existing: season.conversion?.existing || 0,
});

const pledgeDoc = (bid, email, pledgeClass) => {
  const phone = cleanPhone(bid.phone);
  const major = String(bid.major || '').trim();
  return {
    email,
    firstName: String(bid.firstName).trim(),
    lastName: String(bid.lastName).trim(),
    role: 'pledge',
    pledgeClass,
    directory: { gtEmail: bid.gtEmail, ...(phone.value && { phone: phone.value }), ...(major && { major }) },
  };
};

const convertBids = async (season, pledgeClass, emails, known) => {
  const bids = known || (await bidList(season));
  const personal = indexAccounts(await accountsFor({ emails: [...emails.values()] }));
  const created = [];
  const skipped = [];
  const existingIds = new Set((season.conversion?.existingRusheeIds || []).map(String));
  for (const bid of bids) {
    const email = emails.get(bid.rusheeId) || null;
    const base = { rusheeId: bid.rusheeId, email: email || bid.accountEmail, gtEmail: bid.gtEmail, firstName: bid.firstName, lastName: bid.lastName };
    const skip = (reason, account = null) => {
      skipped.push({ ...base, reason, existingUserId: account ? String(account._id) : null, existingRole: account?.role ?? null });
      if (reason === 'existingAccount') existingIds.add(bid.rusheeId);
    };
    if (bid.converted) {
      skip('alreadyConverted', { _id: bid.existingUserId, role: bid.existingRole });
      continue;
    }
    if (!bid.gtEmail || !bid.firstName || !bid.lastName) {
      skip('noRegistration');
      continue;
    }
    if (bid.existingUserId) {
      skip('existingAccount', { _id: bid.existingUserId, role: bid.existingRole });
      continue;
    }
    if (!email) {
      skip('noEmail');
      continue;
    }
    const match = personal.byEmail.get(email);
    if (match) {
      skip('existingAccount', match);
      continue;
    }
    try {
      const user = await User.create(pledgeDoc(bid, email, pledgeClass));
      await Rushee.updateOne({ _id: bid.rusheeId }, { $set: { pledgeUserId: user._id } });
      existingIds.delete(bid.rusheeId);
      created.push({ ...base, userId: String(user._id) });
    } catch (error) {
      if (error.name === 'ValidationError') {
        skip('invalid');
        continue;
      }
      if (error.code !== DUPLICATE_KEY) throw error;
      const [account] = await accountsFor({ emails: [email] });
      skip('existingAccount', account);
    }
  }
  const all = await bidList(season);
  const madeIds = new Set(all.filter((b) => b.converted).map((b) => b.rusheeId));
  all.filter((b) => b.existingUserId && !b.converted).forEach((b) => existingIds.add(b.rusheeId));
  const existingRusheeIds = [...existingIds].filter((id) => !madeIds.has(id) && all.some((b) => b.rusheeId === id));
  const conversion = { pledgeClass, created: madeIds.size, existing: existingRusheeIds.length, existingRusheeIds };
  const saved = await RushSeason.findByIdAndUpdate(season._id, { $set: { convertedAt: new Date(), conversion } }, { new: true }).lean();
  return { created, skipped, season: saved };
};

const tally = (seasonId, group, name) => (n) =>
  RushSeason.collection.updateOne({ _id: seasonId }, { $inc: { [`purged.${group}.${name}`]: n } });

const stubOf = (season, now) => ({
  _id: season._id,
  name: season.name,
  term: season.term,
  year: season.year,
  status: 'closed',
  closedAt: season.closedAt || now,
  convertedAt: season.convertedAt || null,
  ...(season.conversion && { conversion: { pledgeClass: season.conversion.pledgeClass, created: season.conversion.created, existing: season.conversion.existing } }),
  purgedAt: season.purgedAt || now,
  purged: season.purged || {},
  createdAt: season.createdAt,
  updatedAt: now,
});

const fullCounts = (partial = {}) => {
  const counts = emptyCounts();
  Object.keys(counts).forEach((group) => Object.assign(counts[group], partial[group] || {}));
  return { ...counts, total: totalOf(counts) };
};

const purgeSeason = async (season) => {
  const seasonId = season._id;
  const key = String(seasonId);
  const now = new Date();
  const run = emptyCounts();
  const counted = (group, name) => {
    const save = tally(seasonId, group, name);
    return async (n) => {
      run[group][name] += n;
      await save(n);
    };
  };

  await RushSeason.collection.updateOne({ _id: seasonId }, { $set: { status: 'closed', closedAt: season.closedAt || now } });
  forgetLive();
  await intake().Season.updateOne({ _id: 'current', seasonId: key }, { $set: { status: 'closed' } });

  for (const entry of resumePlan()) {
    await deleteInBatches(entry.model.collection, await entry.filter(seasonId), counted('resumeDb', entry.collection));
  }
  for (const entry of await intakePlan(key)) {
    await deleteInBatches(entry.collection, entry.filter, counted('intake', entry.name));
  }

  const latest = await RushSeason.collection.findOne({ _id: seasonId });
  const totals = fullCounts(latest?.purged);
  if (!latest?.convertedAt) {
    await RushSeason.collection.deleteOne({ _id: seasonId });
    forgetLive();
    return { removed: true, deleted: { ...run, total: totalOf(run) }, totals, season: null };
  }
  const stub = stubOf(latest, now);
  await RushSeason.collection.replaceOne({ _id: seasonId }, stub);
  forgetLive();
  return { removed: false, deleted: { ...run, total: totalOf(run) }, totals, season: stub };
};

module.exports = {
  INTAKE_COLLECTIONS,
  KEPT_MODELS,
  MODELS_DIR,
  ruleFor,
  rushModels,
  resumePlan,
  countAll,
  bidList,
  checkEmails,
  matchEmails,
  isSchoolEmail,
  conversionOf,
  convertBids,
  purgeSeason,
  fullCounts,
};
