const RushPisInterview = require('./models/RushPisInterview');
const RushPisSheet = require('./models/RushPisSheet');
const RushAttendance = require('./models/RushAttendance');
const { intake } = require('./intake');
const { activeLease } = require('../utils/sheetLease');
const { namesFor } = require('./roster');
const { questionsOf, revealAt, drawQuestions, isOpenNight } = require('./pisQuestions');

const DUPLICATE_KEY = 11000;

const seasonSlots = (season) => intake().Slot.find({ seasonId: String(season._id) }).sort({ startsAt: 1 }).lean();

const sheetFor = async (interview) => {
  const filter = { interviewId: interview._id };
  const existing = await RushPisSheet.findOne(filter).lean();
  if (existing) return existing;
  try {
    return await RushPisSheet.findOneAndUpdate(
      filter,
      { $setOnInsert: { seasonId: interview.seasonId, rev: 0, answers: {}, leases: {}, verdicts: {} } },
      { upsert: true, new: true }
    ).lean();
  } catch (error) {
    if (error.code !== DUPLICATE_KEY) throw error;
    return RushPisSheet.findOne(filter).lean();
  }
};

const touch = (interviewIds) => (interviewIds.length ? RushPisSheet.updateMany({ interviewId: { $in: interviewIds } }, { $inc: { rev: 1 } }) : null);

const removeInterviews = async (ids) => {
  if (!ids.length) return;
  await RushPisInterview.deleteMany({ _id: { $in: ids } });
  await RushPisSheet.deleteMany({ interviewId: { $in: ids } });
};

const syncBooked = async (season) => {
  const [slots, counts] = await Promise.all([
    seasonSlots(season),
    RushPisInterview.aggregate([{ $match: { seasonId: season._id } }, { $group: { _id: '$slotId', n: { $sum: 1 } } }]),
  ]);
  const bySlot = new Map(counts.map((c) => [String(c._id), c.n]));
  const ops = slots
    .filter((s) => (s.booked || 0) !== (bySlot.get(String(s._id)) || 0))
    .map((s) => ({ updateOne: { filter: { _id: s._id }, update: { $set: { booked: bySlot.get(String(s._id)) || 0 } } } }));
  if (ops.length) await intake().Slot.bulkWrite(ops, { ordered: false });
};

const reveal = async (season, interview, now = new Date()) => {
  if (interview.drawn || now < revealAt(season, interview)) return interview;
  const drawn = await RushPisInterview.findOneAndUpdate(
    { _id: interview._id, drawn: { $exists: false } },
    { $set: { drawn: drawQuestions(season), drawnAt: now } },
    { new: true }
  ).lean();
  if (!drawn) return RushPisInterview.findById(interview._id).lean();
  await touch([interview._id]);
  return drawn;
};

const sheetQuestions = (season, interview) => [
  ...questionsOf(season).fixed.map((q) => ({ key: q.id, kind: 'fixed', bucket: null, text: q.text, type: q.type, options: q.options })),
  ...(interview.drawn || []).map((d) => ({ key: d.questionId, kind: 'bucket', bucket: d.bucketName, text: d.text, type: 'long', options: [] })),
];

const presentQuestions = (season, interview, sheet, person, userId, now = new Date()) =>
  sheetQuestions(season, interview).map((q) => {
    const saved = sheet?.answers?.[q.key] || {};
    const lease = activeLease(sheet?.leases?.[q.key], now);
    return {
      ...q,
      value: saved.value || '',
      rev: saved.rev || 0,
      updatedBy: person(saved.updatedBy),
      updatedAt: saved.updatedAt || null,
      holder: lease ? { ...person(lease.userId), until: lease.until, mine: String(lease.userId) === String(userId) } : null,
    };
  });

const presentVerdicts = (sheet, person) =>
  Object.entries(sheet?.verdicts || {}).map(([id, v]) => ({ by: person(id), answers: v?.answers || {}, updatedAt: v?.updatedAt || null }));

const sheetPeople = (interview, sheet) => [
  ...interview.interviewerIds,
  ...(interview.completedBy ? [interview.completedBy] : []),
  ...Object.values(sheet?.answers || {}).map((a) => a?.updatedBy).filter(Boolean),
  ...Object.values(sheet?.leases || {}).map((l) => l?.userId).filter(Boolean),
  ...Object.keys(sheet?.verdicts || {}),
];

const eligibilityOf = async (season) => {
  const open = (season.nights || []).filter(isOpenNight).map((n) => n.id);
  const [attended, completed] = await Promise.all([
    RushAttendance.distinct('rusheeId', { seasonId: season._id, nightId: { $in: open } }),
    RushPisInterview.distinct('rusheeId', { seasonId: season._id, status: 'completed' }),
  ]);
  const nights = new Set(attended.map(String));
  const pis = new Set(completed.map(String));
  return (rusheeId) => ({ openNight: nights.has(String(rusheeId)), pis: pis.has(String(rusheeId)) });
};

const pisForReview = async (season, rusheeId) => {
  const interview = await RushPisInterview.findOne({ seasonId: season._id, rusheeId }).lean();
  if (!interview) return null;
  const sheet = await RushPisSheet.findOne({ interviewId: interview._id }).lean();
  const names = await namesFor(sheetPeople(interview, sheet));
  const person = (id) => (id ? { id: String(id), name: names.get(String(id)) || 'A brother' } : null);
  return {
    status: interview.status,
    startsAt: interview.startsAt,
    endsAt: interview.endsAt,
    interviewers: interview.interviewerIds.map(person),
    questions: presentQuestions(season, interview, sheet, person, null).map(({ key, kind, bucket, text, type, value, updatedBy }) => ({ key, kind, bucket, text, type, value, updatedBy })),
    verdictQuestions: questionsOf(season).verdict,
    verdicts: presentVerdicts(sheet, person),
  };
};

module.exports = { pisForReview, seasonSlots, sheetFor, touch, removeInterviews, syncBooked, reveal, sheetQuestions, presentQuestions, presentVerdicts, sheetPeople, eligibilityOf };
