const { handle } = require('../controllers/alumniEditController');
const { matchLines } = require('../points/match');
const { MockInterviewRound, MockInterviewPair } = require('./models');
const { parse, httpError, ...schemas } = require('./schemas');
const { canManage } = require('./permissions');
const { oid, me, sameId, requireActiveTerm, activePledges, activeBrothers, fullName, peopleBy, personOf, checkPledges, checkBrothers, loadOne, givePoints, send } = require('./common');

const DUPLICATE_KEY = 11000;
const TEXT_MAX = 4000;
const LINES_MAX = 300;

const DEFAULT_QUESTIONS = [
  { key: 'type', label: 'Interview type', type: 'choice', options: ['Technical', 'Behavioral'], required: true },
  { key: 'preparation', label: 'Preparation', type: 'rating', required: true },
  { key: 'communication', label: 'Communication', type: 'rating', required: true },
  { key: 'depth', label: 'Technical or content depth', type: 'rating', required: true },
  { key: 'overall', label: 'Overall', type: 'rating', required: true },
  { key: 'doneWell', label: 'Things done well', type: 'text', required: true },
  { key: 'improve', label: 'Things to improve', type: 'text', required: true },
  { key: 'hire', label: 'Would you hire?', type: 'yesno', required: false },
];

const isOverdue = (round, pair, now) => Boolean(round.dueAt && new Date(round.dueAt) < now && pair.status !== 'done');

const presentRound = (round) => ({
  id: String(round._id),
  title: round.title,
  dueAt: round.dueAt,
  points: round.points ?? null,
  formQuestions: round.formQuestions,
  createdAt: round.createdAt,
});

const countPairs = (round, pairs, now) => ({
  pairs: pairs.length,
  assigned: pairs.filter((p) => p.status === 'assigned').length,
  scheduled: pairs.filter((p) => p.status === 'scheduled').length,
  done: pairs.filter((p) => p.status === 'done').length,
  overdue: pairs.filter((p) => isOverdue(round, p, now)).length,
  released: pairs.filter((p) => p.releasedAt).length,
});

const listRounds = handle('Loading mock interview rounds', async (req, res) => {
  const term = await requireActiveTerm();
  const rounds = await MockInterviewRound.find({ termId: term._id }).sort({ createdAt: -1 }).lean();
  const pairs = rounds.length ? await MockInterviewPair.find({ roundId: { $in: rounds.map((r) => r._id) } }).select('roundId status releasedAt').lean() : [];
  const now = new Date();
  send(res, rounds.map((r) => ({ ...presentRound(r), counts: countPairs(r, pairs.filter((p) => sameId(p.roundId, r._id)), now) })));
});

const createRound = handle('Creating mock interview round', async (req, res) => {
  const term = await requireActiveTerm();
  const value = parse(schemas.roundCreate, req.body);
  const round = await MockInterviewRound.create({
    termId: term._id,
    title: value.title,
    dueAt: value.dueAt ? new Date(value.dueAt) : null,
    points: value.points,
    formQuestions: value.formQuestions || DEFAULT_QUESTIONS,
    createdBy: me(req),
  });
  send(res, presentRound(round.toObject()), 201);
});

const loadRound = async (req) => {
  const term = await requireActiveTerm();
  return loadOne(MockInterviewRound, req.params.id, 'Round', term._id);
};

const hasFeedback = (roundId) => MockInterviewPair.exists({ roundId, feedback: { $ne: null } });

const updateRound = handle('Saving mock interview round', async (req, res) => {
  const round = await loadRound(req);
  const value = parse(schemas.roundUpdate, req.body);
  if (value.formQuestions && (await hasFeedback(round._id))) throw httpError(409, "Brothers already sent feedback, so the questions can't change.");
  const set = { ...value };
  if (value.dueAt !== undefined) set.dueAt = value.dueAt ? new Date(value.dueAt) : null;
  const saved = await MockInterviewRound.findByIdAndUpdate(round._id, { $set: set }, { new: true, runValidators: true }).lean();
  send(res, presentRound(saved));
});

const deleteRound = handle('Deleting mock interview round', async (req, res) => {
  const round = await loadRound(req);
  if (await hasFeedback(round._id)) throw httpError(409, "Brothers already sent feedback for this round, so it can't be deleted.");
  await MockInterviewPair.deleteMany({ roundId: round._id });
  await MockInterviewRound.deleteOne({ _id: round._id });
  send(res, { id: String(round._id) });
});

const managerPair = (round, pair, who, now) => ({
  id: String(pair._id),
  pledge: who(pair.pledgeId),
  brother: who(pair.brotherId),
  notes: pair.notes || '',
  status: pair.status,
  overdue: isOverdue(round, pair, now),
  submittedAt: pair.feedback?.submittedAt || null,
  answers: pair.feedback?.answers || null,
  releasedAt: pair.releasedAt,
});

const tracker = async (round) => {
  const [pairs, pledges] = await Promise.all([MockInterviewPair.find({ roundId: round._id }).lean(), activePledges()]);
  const people = await peopleBy([...pairs.flatMap((p) => [p.pledgeId, p.brotherId]), ...pledges.map((p) => p._id)]);
  const who = personOf(people);
  const now = new Date();
  const brothers = new Map();
  pairs.forEach((p) => {
    const row = brothers.get(String(p.brotherId)) || { brother: who(p.brotherId), assigned: 0, done: 0 };
    row.assigned += 1;
    if (p.status === 'done') row.done += 1;
    brothers.set(String(p.brotherId), row);
  });
  const paired = new Set(pairs.map((p) => String(p.pledgeId)));
  return {
    round: presentRound(round),
    counts: countPairs(round, pairs, now),
    pairs: pairs.map((p) => managerPair(round, p, who, now)).sort((a, b) => a.pledge.name.localeCompare(b.pledge.name)),
    brothers: [...brothers.values()].sort((a, b) => b.assigned - a.assigned || a.brother.name.localeCompare(b.brother.name)),
    unpaired: pledges.filter((p) => !paired.has(String(p._id))).map((p) => who(p._id)),
  };
};

const getRound = handle('Loading mock interview round', async (req, res) => {
  send(res, await tracker(await loadRound(req)));
});

const insertPair = async (round, { pledgeId, brotherId, notes }, userId) => {
  try {
    return await MockInterviewPair.create({ roundId: round._id, termId: round.termId, pledgeId, brotherId, notes, createdBy: userId });
  } catch (error) {
    if (error.code === DUPLICATE_KEY) throw httpError(409, 'That pledge already has a pairing in this round.');
    throw error;
  }
};

const addPair = handle('Adding pairing', async (req, res) => {
  const round = await loadRound(req);
  const value = parse(schemas.pairCreate, req.body);
  const [pledgeId] = await checkPledges([value.pledgeId]);
  const [brotherId] = await checkBrothers([value.brotherId]);
  await insertPair(round, { pledgeId, brotherId, notes: value.notes }, me(req));
  send(res, await tracker(round), 201);
});

const SEPARATORS = [/\t/, /;/, /,/, /\s+(?:->|→|=>|-|–|—|\/)\s+/];

const splitLine = (line) => {
  const separator = SEPARATORS.find((re) => re.test(line));
  if (!separator) return null;
  const [pledge, brother, ...rest] = line.split(separator).map((c) => c.trim());
  return pledge && brother ? { pledge, brother, notes: rest.filter(Boolean).join(', ').slice(0, 500) } : null;
};

const matchCell = (cell, users, label) => {
  const result = matchLines(cell, users);
  if (result.matched.length) return { person: { id: result.matched[0].userId, name: result.matched[0].name } };
  if (result.ambiguous.length) return { problem: `More than one ${label} matches "${cell}".` };
  return { problem: `No active ${label} matches "${cell}".` };
};

const matchPairs = handle('Matching pairs', async (req, res) => {
  const round = await loadRound(req);
  const { text } = parse(schemas.bulkMatch, req.body);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > LINES_MAX) throw httpError(400, `Paste at most ${LINES_MAX} lines at once.`);
  const [pledges, brothers, existing] = await Promise.all([activePledges(), activeBrothers(), MockInterviewPair.find({ roundId: round._id }).select('pledgeId').lean()]);
  const taken = new Set(existing.map((p) => String(p.pledgeId)));
  const seen = new Set();
  const pairs = [];
  const problems = [];
  lines.forEach((line) => {
    const cells = splitLine(line);
    if (!cells) return problems.push({ line, reason: 'Write each line as "pledge name, brother name".' });
    const pledge = matchCell(cells.pledge, pledges, 'pledge');
    const brother = matchCell(cells.brother, brothers, 'brother');
    const reason = [pledge.problem, brother.problem].filter(Boolean).join(' ');
    if (reason) return problems.push({ line, reason });
    if (seen.has(pledge.person.id)) return problems.push({ line, reason: `${pledge.person.name} is on more than one line.` });
    seen.add(pledge.person.id);
    pairs.push({ line, pledge: pledge.person, brother: brother.person, notes: cells.notes, existing: taken.has(pledge.person.id) });
  });
  send(res, { pairs, problems });
});

const addPairs = handle('Adding pairings', async (req, res) => {
  const round = await loadRound(req);
  const { pairs } = parse(schemas.bulkPairs, req.body);
  if (new Set(pairs.map((p) => p.pledgeId)).size !== pairs.length) throw httpError(400, 'A pledge is on more than one line.');
  await checkPledges(pairs.map((p) => p.pledgeId));
  await checkBrothers(pairs.map((p) => p.brotherId));
  const done = await MockInterviewPair.find({ roundId: round._id, pledgeId: { $in: pairs.map((p) => oid(p.pledgeId)) }, feedback: { $ne: null } }).select('pledgeId').lean();
  const locked = new Set(done.map((p) => String(p.pledgeId)));
  const writes = pairs
    .filter((p) => !locked.has(p.pledgeId))
    .map((p) => ({
      updateOne: {
        filter: { roundId: round._id, pledgeId: oid(p.pledgeId) },
        update: {
          $set: { brotherId: oid(p.brotherId), notes: p.notes },
          $setOnInsert: { termId: round.termId, status: 'assigned', feedback: null, releasedAt: null, createdBy: me(req) },
        },
        upsert: true,
      },
    }));
  if (writes.length) await MockInterviewPair.bulkWrite(writes, { ordered: false });
  send(res, { saved: writes.length, skipped: locked.size, tracker: await tracker(round) });
});

const loadPair = async (req) => {
  const term = await requireActiveTerm();
  const pair = await loadOne(MockInterviewPair, req.params.id, 'Pairing', term._id);
  const round = await loadOne(MockInterviewRound, pair.roundId, 'Round', term._id);
  return { pair, round, mine: sameId(pair.brotherId, req.user.id), manager: canManage(req) };
};

const updatePair = handle('Saving pairing', async (req, res) => {
  const { pair, round } = await loadPair(req);
  const value = parse(schemas.pairUpdate, req.body);
  const set = {};
  if (value.brotherId && !sameId(value.brotherId, pair.brotherId)) {
    if (pair.feedback) throw httpError(409, "Feedback was already sent, so the brother can't change.");
    [set.brotherId] = await checkBrothers([value.brotherId]);
    set.status = 'assigned';
  }
  if (value.notes !== undefined) set.notes = value.notes;
  if (value.status && pair.status !== 'done') set.status = value.status;
  await MockInterviewPair.updateOne({ _id: pair._id }, { $set: set });
  send(res, await tracker(round));
});

const deletePair = handle('Removing pairing', async (req, res) => {
  const { pair, round } = await loadPair(req);
  if (pair.feedback) throw httpError(409, "Feedback was already sent, so this pairing can't be removed.");
  await MockInterviewPair.deleteOne({ _id: pair._id });
  send(res, await tracker(round));
});

const brotherPair = async (pair, round) => {
  const people = await peopleBy([pair.pledgeId]);
  return {
    id: String(pair._id),
    round: { id: String(round._id), title: round.title, dueAt: round.dueAt, questions: round.formQuestions },
    pledge: personOf(people)(pair.pledgeId),
    notes: pair.notes || '',
    status: pair.status,
    answers: pair.feedback?.answers || {},
    submittedAt: pair.feedback?.submittedAt || null,
    locked: Boolean(pair.releasedAt),
  };
};

const forbidden = () => httpError(403, 'Only the brother paired with this pledge can do this.');

const getPair = handle('Loading mock interview', async (req, res) => {
  const { pair, round, mine, manager } = await loadPair(req);
  if (!mine && !manager) throw forbidden();
  send(res, await brotherPair(pair, round));
});

const setStatus = handle('Saving status', async (req, res) => {
  const { pair, round, mine, manager } = await loadPair(req);
  if (!mine && !manager) throw forbidden();
  const { status } = parse(schemas.pairStatus, req.body);
  if (pair.status === 'done') throw httpError(409, 'Feedback is already in, so this interview is done.');
  const saved = await MockInterviewPair.findByIdAndUpdate(pair._id, { $set: { status } }, { new: true }).lean();
  send(res, await brotherPair(saved, round));
});

const cleanAnswers = (questions, answers) => {
  const known = new Set(questions.map((q) => q.key));
  if (Object.keys(answers).some((k) => !known.has(k))) throw httpError(400, 'One of those answers is for a question that is not on this form.');
  const out = {};
  const problems = [];
  questions.forEach((q) => {
    let v = answers[q.key];
    if (typeof v === 'string') v = v.trim();
    if (v === undefined || v === null || v === '') {
      if (q.required) problems.push(`Answer "${q.label}".`);
      return;
    }
    if (q.type === 'rating' && !(Number.isInteger(v) && v >= 1 && v <= 5)) problems.push(`Rate "${q.label}" from 1 to 5.`);
    else if (q.type === 'choice' && !(q.options || []).includes(v)) problems.push(`Pick one of the choices for "${q.label}".`);
    else if (q.type === 'yesno' && typeof v !== 'boolean') problems.push(`Answer yes or no for "${q.label}".`);
    else if (q.type === 'text' && (typeof v !== 'string' || v.length > TEXT_MAX)) problems.push(`"${q.label}" must be ${TEXT_MAX} characters or fewer.`);
    out[q.key] = v;
  });
  if (problems.length) throw httpError(400, problems.join(' '));
  return out;
};

const submitFeedback = handle('Sending feedback', async (req, res) => {
  const { pair, round, mine } = await loadPair(req);
  if (!mine) throw forbidden();
  if (pair.releasedAt) throw httpError(409, "This feedback was already released to the pledge, so it can't change.");
  const { answers } = parse(schemas.feedback, req.body);
  const clean = cleanAnswers(round.formQuestions, answers);
  const now = new Date();
  const saved = await MockInterviewPair.findOneAndUpdate(
    { _id: pair._id, brotherId: me(req), releasedAt: null },
    { $set: { status: 'done', feedback: { answers: clean, submittedAt: pair.feedback?.submittedAt || now, updatedAt: now } } },
    { new: true }
  ).lean();
  if (!saved) throw httpError(409, 'This pairing changed. Refresh and try again.');
  if (!pair.feedback) await givePoints({ userIds: [pair.pledgeId], points: round.points, source: 'mockInterview', sourceId: pair._id, reason: round.title });
  send(res, await brotherPair(saved, round));
});

const releasePair = handle('Releasing feedback', async (req, res) => {
  const { pair, round } = await loadPair(req);
  const { released } = parse(schemas.release, req.body);
  if (released && !pair.feedback) throw httpError(400, "The brother hasn't sent feedback yet.");
  await MockInterviewPair.updateOne({ _id: pair._id }, { $set: { releasedAt: released ? pair.releasedAt || new Date() : null } });
  send(res, await tracker(round));
});

const releaseRound = handle('Releasing feedback', async (req, res) => {
  const round = await loadRound(req);
  const result = await MockInterviewPair.updateMany({ roundId: round._id, feedback: { $ne: null }, releasedAt: null }, { $set: { releasedAt: new Date() } });
  send(res, { released: result.modifiedCount, tracker: await tracker(round) });
});

const mineFor = async (term, userId) => {
  const pairs = await MockInterviewPair.find({ termId: term._id, brotherId: userId }).lean();
  if (!pairs.length) return [];
  const [rounds, people] = await Promise.all([MockInterviewRound.find({ _id: { $in: pairs.map((p) => p.roundId) } }).lean(), peopleBy(pairs.map((p) => p.pledgeId))]);
  const byRound = new Map(rounds.map((r) => [String(r._id), r]));
  const who = personOf(people);
  const now = new Date();
  return pairs
    .filter((p) => byRound.has(String(p.roundId)))
    .map((p) => {
      const round = byRound.get(String(p.roundId));
      return { id: String(p._id), round: { title: round.title, dueAt: round.dueAt }, pledge: who(p.pledgeId), notes: p.notes || '', status: p.status, overdue: isOverdue(round, p, now) };
    })
    .sort((a, b) => (a.status === 'done') - (b.status === 'done') || new Date(a.round.dueAt || 0) - new Date(b.round.dueAt || 0));
};

const pledgeSide = async (term, pledgeId) => {
  const pairs = await MockInterviewPair.find({ termId: term._id, pledgeId }).lean();
  if (!pairs.length) return [];
  const [rounds, people] = await Promise.all([MockInterviewRound.find({ _id: { $in: pairs.map((p) => p.roundId) } }).lean(), peopleBy(pairs.map((p) => p.brotherId))]);
  const byRound = new Map(rounds.map((r) => [String(r._id), r]));
  return pairs
    .filter((p) => byRound.has(String(p.roundId)))
    .map((p) => {
      const round = byRound.get(String(p.roundId));
      const released = Boolean(p.releasedAt && p.feedback);
      return {
        id: String(p._id),
        round: { title: round.title, dueAt: round.dueAt },
        brother: { name: people.has(String(p.brotherId)) ? fullName(people.get(String(p.brotherId))) : 'Former member' },
        status: p.status,
        releasedAt: released ? p.releasedAt : null,
        feedback: released ? round.formQuestions.map((q) => ({ key: q.key, label: q.label, type: q.type, value: p.feedback.answers?.[q.key] ?? null })) : null,
      };
    });
};

const pendingCount = async (termId) => {
  const rounds = await MockInterviewRound.find({ termId }).lean();
  if (!rounds.length) return { open: 0, overdue: 0, toRelease: 0 };
  const pairs = await MockInterviewPair.find({ roundId: { $in: rounds.map((r) => r._id) } }).select('roundId status feedback releasedAt').lean();
  const byRound = new Map(rounds.map((r) => [String(r._id), r]));
  const now = new Date();
  return {
    open: pairs.filter((p) => p.status !== 'done').length,
    overdue: pairs.filter((p) => isOverdue(byRound.get(String(p.roundId)), p, now)).length,
    toRelease: pairs.filter((p) => p.feedback && !p.releasedAt).length,
  };
};

module.exports = {
  DEFAULT_QUESTIONS,
  listRounds,
  createRound,
  updateRound,
  deleteRound,
  getRound,
  addPair,
  matchPairs,
  addPairs,
  updatePair,
  deletePair,
  getPair,
  setStatus,
  submitFeedback,
  releasePair,
  releaseRound,
  mineFor,
  pledgeSide,
  pendingCount,
};
