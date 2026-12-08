const mongoose = require('mongoose');
const { handle } = require('../../controllers/alumniEditController');
const RushPisAvailability = require('../models/RushPisAvailability');
const RushPisInterview = require('../models/RushPisInterview');
const RushPisSheet = require('../models/RushPisSheet');
const { intake } = require('../intake');
const { httpError, parse } = require('../schemas');
const schemas = require('../pisSchemas');
const { namesFor, withRegistrations, findRushee } = require('../roster');
const { presentRushee, BROTHER_FIELDS } = require('../present');
const { questionsOf, revealAt } = require('../pisQuestions');
const { takeLease: take, dropLease: drop, saveLeased, activeLease } = require('../../utils/sheetLease');
const { seasonSlots, sheetFor, touch, reveal, sheetQuestions, presentQuestions, presentVerdicts, sheetPeople } = require('../pis');

const isId = (id) => mongoose.isObjectIdOrHexString(id);
const me = (req) => new mongoose.Types.ObjectId(req.user.id);
const NOT_YOURS = "Only this rushee's interviewers can see these notes.";

const presentSlot = (slot) => ({ id: slot._id, startsAt: slot.startsAt, endsAt: slot.endsAt, closed: Boolean(slot.closed), fallback: Boolean(slot.fallback) });

const getAvailability = handle('Loading your availability', async (req, res) => {
  const [slots, mine] = await Promise.all([
    seasonSlots(req.season),
    RushPisAvailability.findOne({ seasonId: req.season._id, userId: req.user.id }).lean(),
  ]);
  const known = new Set(slots.map((s) => String(s._id)));
  res.status(200).json({
    error: false,
    data: { slots: slots.map(presentSlot), slotIds: (mine?.slotIds || []).map(String).filter((id) => known.has(id)), updatedAt: mine?.updatedAt || null },
  });
});

const putAvailability = handle('Saving your availability', async (req, res) => {
  const { slotIds } = parse(schemas.availability, req.body);
  const slots = await intake().Slot.find({ _id: { $in: slotIds }, seasonId: String(req.season._id), closed: { $ne: true } }).select('_id').lean();
  if (slots.length !== slotIds.length) throw httpError(400, "One of those times isn't open anymore. Refresh and try again.");
  const saved = await RushPisAvailability.findOneAndUpdate(
    { seasonId: req.season._id, userId: req.user.id },
    { $set: { slotIds: slots.map((s) => s._id), updatedAt: new Date() } },
    { upsert: true, new: true }
  ).lean();
  res.status(200).json({ error: false, data: { slotIds: saved.slotIds.map(String), updatedAt: saved.updatedAt } });
});


const person = (names) => (id) => (id ? { id: String(id), name: names.get(String(id)) || 'A brother' } : null);

const myInterviews = handle('Loading your interviews', async (req, res) => {
  const interviews = await RushPisInterview.find({ seasonId: req.season._id, interviewerIds: req.user.id }).sort({ startsAt: 1 }).lean();
  const [cards, names] = await Promise.all([
    withRegistrations(req.season, interviews.map((i) => i.rusheeId), BROTHER_FIELDS),
    namesFor(interviews.flatMap((i) => i.interviewerIds)),
  ]);
  const who = person(names);
  const data = interviews
    .filter((i) => cards.has(String(i.rusheeId)))
    .map((i) => {
      const { rushee, registration } = cards.get(String(i.rusheeId));
      return {
        id: i._id,
        startsAt: i.startsAt,
        endsAt: i.endsAt,
        status: i.status,
        revealAt: revealAt(req.season, i),
        rushee: presentRushee(registration, rushee),
        interviewers: i.interviewerIds.map((id) => ({ ...who(id), me: String(id) === req.user.id })),
      };
    });
  res.status(200).json({ error: false, data: { interviews: data, canManage: req.permissions.has('rush.pis.manage') } });
});

const loadInterview = async (req) => {
  if (!isId(req.params.id)) throw httpError(404, 'Interview not found.');
  const interview = await RushPisInterview.findOne({ _id: req.params.id, seasonId: req.season._id }).lean();
  if (!interview) throw httpError(404, 'Interview not found.');
  const mine = interview.interviewerIds.some((id) => String(id) === req.user.id);
  const manager = req.permissions.has('rush.pis.manage');
  if (!mine && !manager) throw httpError(403, NOT_YOURS);
  return { interview, mine, manager };
};

const presentInterview = async (req, { interview, mine, manager }, sheet) => {
  const now = new Date();
  const verdictIds = Object.keys(sheet?.verdicts || {});
  const [names, found] = await Promise.all([
    namesFor([...sheetPeople(interview, sheet), ...verdictIds]),
    findRushee(req.season, interview.rusheeId, BROTHER_FIELDS),
  ]);
  const who = person(names);
  return {
    id: interview._id,
    rev: sheet?.rev || 0,
    now,
    status: interview.status,
    startsAt: interview.startsAt,
    endsAt: interview.endsAt,
    revealAt: revealAt(req.season, interview),
    revealed: Boolean(interview.drawn),
    completedAt: interview.completedAt || null,
    completedBy: who(interview.completedBy),
    locationText: req.season.pis?.locationText || '',
    rushee: found ? presentRushee(found.registration, found.rushee) : null,
    interviewers: interview.interviewerIds.map((id) => ({ ...who(id), me: String(id) === req.user.id })),
    isInterviewer: mine,
    canManage: manager,
    questions: presentQuestions(req.season, interview, sheet, who, req.user.id, now),
    verdict: {
      questions: questionsOf(req.season).verdict,
      mine: mine ? sheet?.verdicts?.[req.user.id]?.answers || {} : null,
      all: manager ? presentVerdicts(sheet, who) : [],
    },
  };
};

const send = async (res, status, req, access, sheet, extra = {}) =>
  res.status(status).json({ ...extra, error: status >= 400, data: await presentInterview(req, access, sheet) });

const getInterview = handle('Loading interview', async (req, res) => {
  const { since } = parse(schemas.since, req.query);
  const access = await loadInterview(req);
  const now = new Date();
  const due = !access.interview.drawn && now >= revealAt(req.season, access.interview);
  if (since !== undefined && !due) {
    const current = await RushPisSheet.findOne({ interviewId: access.interview._id }).select('rev').lean();
    if (current && current.rev === since) return res.status(200).json({ error: false, data: { unchanged: true, rev: current.rev, now } });
  }
  access.interview = await reveal(req.season, access.interview, now);
  return send(res, 200, req, access, await sheetFor(access.interview));
});

const questionOf = (req, interview) => {
  const question = sheetQuestions(req.season, interview).find((q) => q.key === req.params.key);
  if (!question) throw httpError(404, 'Unknown question.');
  return question;
};

const holderMessage = async (sheet, question) => {
  const lease = activeLease(sheet.leases?.[question.key], new Date());
  if (!lease) return 'Your lock on this question ran out. Try again.';
  const names = await namesFor([lease.userId]);
  return `${names.get(String(lease.userId)) || 'Someone'} is typing in this answer.`;
};

const takeLease = handle('Taking question', async (req, res) => {
  const access = await loadInterview(req);
  const question = questionOf(req, access.interview);
  const sheet = await sheetFor(access.interview);
  const taken = await take(RushPisSheet, sheet._id, question.key, me(req));
  if (taken) return send(res, 200, req, access, taken);
  const current = await RushPisSheet.findById(sheet._id).lean();
  return send(res, 409, req, access, current, { message: await holderMessage(current, question) });
});

const dropLease = handle('Leaving question', async (req, res) => {
  const access = await loadInterview(req);
  const question = questionOf(req, access.interview);
  const sheet = await sheetFor(access.interview);
  const dropped = await drop(RushPisSheet, sheet._id, question.key, me(req));
  return send(res, 200, req, access, dropped || sheet);
});

const saveAnswer = handle('Saving answer', async (req, res) => {
  const body = parse(schemas.answer, req.body);
  const access = await loadInterview(req);
  const question = questionOf(req, access.interview);
  if (question.type === 'mc' && body.value && !question.options.includes(body.value)) throw httpError(400, 'Pick one of the choices.');
  const sheet = await sheetFor(access.interview);
  const updated = await saveLeased(RushPisSheet, sheet._id, { field: 'answers', key: question.key, userId: me(req), value: body.value, rev: body.rev, leased: question.type !== 'mc' });
  if (updated) return send(res, 200, req, access, updated);
  const current = await RushPisSheet.findById(sheet._id).lean();
  const held = activeLease(current.leases?.[question.key], new Date());
  const message =
    (held && String(held.userId) === req.user.id) || (question.type === 'mc' && !held)
      ? 'Someone else changed this answer first. Your text is kept below.'
      : await holderMessage(current, question);
  return send(res, 409, req, access, current, { message });
});

const saveVerdict = handle('Saving verdict', async (req, res) => {
  const { answers } = parse(schemas.verdict, req.body);
  const access = await loadInterview(req);
  if (!access.mine) throw httpError(403, 'Only interviewers on this PIS give a verdict.');
  const questions = new Map(questionsOf(req.season).verdict.map((q) => [q.id, q]));
  const set = { [`verdicts.${req.user.id}.updatedAt`]: new Date() };
  Object.entries(answers).forEach(([id, value]) => {
    const q = questions.get(id);
    if (!q) throw httpError(400, 'Unknown verdict question.');
    if (q.type === 'mc' && value && !q.options.includes(value)) throw httpError(400, 'Pick one of the choices.');
    set[`verdicts.${req.user.id}.answers.${id}`] = value;
  });
  const sheet = await sheetFor(access.interview);
  const saved = await RushPisSheet.findByIdAndUpdate(sheet._id, { $set: set, $inc: { rev: 1 } }, { new: true }).lean();
  return send(res, 200, req, access, saved);
});

const setStatus = handle('Saving interview status', async (req, res) => {
  const { status } = parse(schemas.status, req.body);
  const access = await loadInterview(req);
  const done = status !== 'scheduled';
  access.interview = await RushPisInterview.findByIdAndUpdate(
    access.interview._id,
    { $set: { status, completedAt: done ? new Date() : null, completedBy: done ? me(req) : null, updatedAt: new Date() } },
    { new: true }
  ).lean();
  await sheetFor(access.interview);
  await touch([access.interview._id]);
  return send(res, 200, req, access, await RushPisSheet.findOne({ interviewId: access.interview._id }).lean());
});

module.exports = { getAvailability, putAvailability, myInterviews, getInterview, takeLease, dropLease, saveAnswer, saveVerdict, setStatus };
