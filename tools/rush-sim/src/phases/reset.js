const { log } = require('../log');
const { assertSafe } = require('../safety');
const { oid, isOid, STATE_COLLECTION } = require('../db');
const { SIM_EMAIL, TOKENS } = require('../world');
const { missingRoute } = require('./close');

const RUSH_BY_SEASON = [
  'rushees',
  'rushattendance',
  'rushcomments',
  'rushcommentflags',
  'rushbidcomreviews',
  'rushquickvotes',
  'rushbidcompresence',
  'rushpisavailability',
  'rushpisinterviews',
  'rushpissheets',
  'rushaudit',
];

const ids = (list) => (list || []).filter((id) => isOid(id)).map(oid);

const dropFiles = async (db, bucket, fileIds) => {
  const list = ids(fileIds);
  if (!list.length) return 0;
  await db.collection(`${bucket}.chunks`).deleteMany({ files_id: { $in: list } });
  const { deletedCount } = await db.collection(`${bucket}.files`).deleteMany({ _id: { $in: list } });
  return deletedCount;
};

const tryPurge = async (world, seasonId) => {
  try {
    const admin = await world.admin();
    const api = world.api(admin);
    const season = await api.get(`/rush/seasons/${seasonId}`);
    if (!season.ok) return 'season not reachable through the API';
    const res = await api.post(`/rush/seasons/${seasonId}/close/purge`, { confirm: season.data.data.name, skipConvert: true });
    if (missingRoute(res)) return 'no purge route yet';
    return res.ok ? 'purged through the API' : `purge answered ${res.status} ${res.message}`;
  } catch (error) {
    return `purge skipped: ${error.message}`;
  }
};

const wipeRush = async (world, seasonId) => {
  const { resume, intake } = world.db;
  const sid = oid(seasonId);
  const counts = {};
  for (const name of RUSH_BY_SEASON) counts[name] = (await resume.collection(name).deleteMany({ seasonId: sid })).deletedCount;
  const ballots = await resume.collection('rushballots').find({ seasonId: sid }).project({ _id: 1 }).toArray();
  counts.rushvotes = (await resume.collection('rushvotes').deleteMany({ ballotId: { $in: ballots.map((b) => b._id) } })).deletedCount;
  counts.rushballots = (await resume.collection('rushballots').deleteMany({ seasonId: sid })).deletedCount;
  counts.rushseasons = (await resume.collection('rushseasons').deleteMany({ _id: sid })).deletedCount;
  const regs = await intake.collection('registrations').find({ seasonId }).project({ 'photo.fileId': 1 }).toArray();
  counts.rushphotos = await dropFiles(intake, 'rushphotos', regs.map((r) => r.photo?.fileId).filter(Boolean));
  counts.registrations = (await intake.collection('registrations').deleteMany({ seasonId })).deletedCount;
  counts.pisslots = (await intake.collection('pisslots').deleteMany({ seasonId })).deletedCount;
  counts.season = (await intake.collection('season').deleteMany({ _id: 'current', seasonId })).deletedCount;
  return counts;
};

const wipeProgram = async (world, state, userIds) => {
  const { resume } = world.db;
  const terms = ids(state.termIds);
  const users = { $in: userIds };
  const counts = {};
  const taskFiles = await resume.collection('pledgetasks').find({ termId: { $in: terms } }).project({ 'attachment.fileId': 1 }).toArray();
  const subFiles = await resume
    .collection('pledgetasksubmissions')
    .find({ $or: [{ termId: { $in: terms } }, { pledgeId: users }] })
    .project({ 'file.fileId': 1 })
    .toArray();
  counts.pledgework = await dropFiles(resume, 'pledgework', [...taskFiles.map((t) => t.attachment?.fileId), ...subFiles.map((s) => s.file?.fileId)].filter(Boolean));
  counts.pledgetasksubmissions = (await resume.collection('pledgetasksubmissions').deleteMany({ $or: [{ termId: { $in: terms } }, { pledgeId: users }] })).deletedCount;
  counts.pledgetasks = (await resume.collection('pledgetasks').deleteMany({ termId: { $in: terms } })).deletedCount;
  const sessions = await resume.collection('feedbacksessions').find({ $or: [{ termId: { $in: terms } }, { _id: { $in: ids(state.sessionIds) } }] }).project({ _id: 1 }).toArray();
  counts.feedbacksessionsheets = (await resume.collection('feedbacksessionsheets').deleteMany({ $or: [{ sessionId: { $in: sessions.map((s) => s._id) } }, { pledgeId: users }] })).deletedCount;
  counts.feedbacksessions = (await resume.collection('feedbacksessions').deleteMany({ _id: { $in: sessions.map((s) => s._id) } })).deletedCount;
  const rounds = await resume
    .collection('mockinterviewrounds')
    .find({ $or: [{ termId: { $in: terms } }, { _id: { $in: ids(state.mockRoundIds) } }] })
    .project({ _id: 1 })
    .toArray();
  counts.mockinterviewpairs = (await resume.collection('mockinterviewpairs').deleteMany({ $or: [{ roundId: { $in: rounds.map((r) => r._id) } }, { pledgeId: users }, { brotherId: users }] })).deletedCount;
  counts.mockinterviewrounds = (await resume.collection('mockinterviewrounds').deleteMany({ _id: { $in: rounds.map((r) => r._id) } })).deletedCount;
  counts.oneonones = (await resume.collection('oneonones').deleteMany({ $or: [{ term: { $in: terms } }, { pledge: users }, { brother: users }] })).deletedCount;
  counts.feedbacksummaries = (await resume.collection('feedbacksummaries').deleteMany({ $or: [{ term: { $in: terms } }, { pledge: users }] })).deletedCount;
  counts.feedbackadjustments = (await resume.collection('feedbackadjustments').deleteMany({ $or: [{ term: { $in: terms } }, { pledge: users }] })).deletedCount;
  counts.feedbackweeks = (await resume.collection('feedbackweeks').deleteMany({ $or: [{ term: { $in: terms } }, { _id: { $in: ids(state.weekIds) } }] })).deletedCount;
  counts.feedbackterms = (await resume.collection('feedbackterms').deleteMany({ _id: { $in: terms } })).deletedCount;
  return counts;
};

const wipePoints = async (world, state, userIds) => {
  const { resume } = world.db;
  const semesters = ids(state.pointsSemesterIds);
  const events = await resume.collection('chapterevents').find({ $or: [{ semesterId: { $in: semesters } }, { _id: { $in: ids(state.eventIds) } }] }).project({ _id: 1 }).toArray();
  const eventIds = events.map((e) => e._id);
  const counts = {};
  counts.eventattendance = (await resume.collection('eventattendance').deleteMany({ $or: [{ eventId: { $in: eventIds } }, { userId: { $in: userIds } }] })).deletedCount;
  counts.chapterevents = (await resume.collection('chapterevents').deleteMany({ _id: { $in: eventIds } })).deletedCount;
  counts.pointsentries = (await resume.collection('pointsentries').deleteMany({ $or: [{ semesterId: { $in: semesters } }, { userId: { $in: userIds } }] })).deletedCount;
  counts.pointscategories = (await resume.collection('pointscategories').deleteMany({ semesterId: { $in: semesters } })).deletedCount;
  counts.pointssemesters = (await resume.collection('pointssemesters').deleteMany({ _id: { $in: semesters } })).deletedCount;
  return counts;
};

const restoreFeatures = async (world, state) => {
  const before = state.featuresBefore;
  if (!before) return 0;
  const features = world.db.resume.collection('features');
  for (const [key, audience] of Object.entries(before)) {
    if (audience === null) await features.deleteOne({ key });
    else await features.updateOne({ key }, { $set: { audience, updatedAt: new Date() } });
  }
  return Object.keys(before).length;
};

const summarize = (counts) =>
  Object.entries(counts)
    .filter(([, n]) => n)
    .map(([name, n]) => `${name} ${n}`)
    .join(', ');

const reset = async (world, ctx) => {
  await assertSafe(world);
  const state = await world.state();
  const { resume, intake } = world.db;
  const simUsers = await world.simUsers();
  const rusheeEmail = world.config.owner.rusheeEmail;
  const ownerPledge = rusheeEmail ? await resume.collection('users').findOne({ email: rusheeEmail, role: 'pledge' }) : null;
  const userIds = [...simUsers.map((u) => u._id), ...ids(state.ownerCreatedIds), ...(ownerPledge ? [ownerPledge._id] : [])];
  const notes = [];

  if (state.seasonId) {
    ctx.progress('purging rush data');
    notes.push(await tryPurge(world, state.seasonId));
    const counts = await wipeRush(world, state.seasonId);
    log.info(`Rush data removed: ${summarize(counts) || 'nothing left'}.`);
  }
  ctx.progress('pledge program and 1:1s');
  log.info(`Pledge program removed: ${summarize(await wipeProgram(world, state, userIds)) || 'nothing'}.`);
  ctx.progress('points');
  log.info(`Points removed: ${summarize(await wipePoints(world, state, userIds)) || 'nothing'}.`);

  const codes = await intake.collection('emailcodes').deleteMany({ email: { $in: [SIM_EMAIL, ...(world.config.owner.rusheeEmail ? [world.config.owner.rusheeEmail] : [])] } });
  const counters = await intake.collection('ratecounters').deleteMany({ key: /sim\.invalid/ });
  const restored = await restoreFeatures(world, state);

  ctx.progress('accounts');
  const photos = await resume.collection('users').find({ _id: { $in: userIds }, 'photo.fileId': { $exists: true } }).project({ 'photo.fileId': 1 }).toArray();
  await dropFiles(resume, 'photos', photos.map((u) => u.photo.fileId));
  const removed = await resume.collection('users').deleteMany({ _id: { $in: userIds } });
  await resume.collection(STATE_COLLECTION).deleteMany({});
  await resume.collection(TOKENS).deleteMany({});
  world.tokens.clear();
  world.rusheeTokens.clear();
  world.qualityCache = null;
  world.ownerCode = null;
  world.notes = {};
  const leftover = await resume.collection('users').countDocuments({ email: SIM_EMAIL });
  return `removed ${removed.deletedCount} accounts (${leftover} sim accounts left), ${codes.deletedCount} email codes, ${counters.deletedCount} rate counters; ${restored} feature switches restored (the API caches them for 30 s)${notes.length ? `; ${notes.join('; ')}` : ''}`;
};

module.exports = { reset };
