const { handle } = require('../controllers/alumniEditController');
const { User } = require('../models');
const { takeLease, dropLease, saveLeased, activeLease } = require('../utils/sheetLease');
const { summarize, SummaryError } = require('../utils/feedbackSummary');
const { FeedbackSession, FeedbackSessionSheet } = require('./models');
const { parse, httpError, KEY, ...schemas } = require('./schemas');
const { canManage, canScribeAll, isPledge } = require('./permissions');
const {
  oid,
  me,
  sameId,
  includesId,
  requireActiveTerm,
  fullName,
  activePledges,
  peopleBy,
  personOf,
  checkPledges,
  checkBrothers,
  loadOne,
  send,
} = require('./common');

const DUPLICATE_KEY = 11000;
const DEFAULT_SECTIONS = [
  { key: 'doneWell', label: 'Done well' },
  { key: 'toImprove', label: 'To improve' },
];
const KIND_LABEL = { resume: 'resume', interview: 'interview', presentation: 'presentation', coldCall: 'cold call', other: 'work' };
const NOT_SCRIBE = 'Only scribes on this session can see its notes.';

const keyFrom = (label, taken) => {
  const words = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const base = (words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w)).join('') || 'section').replace(/^[^a-z]+/, '') || 'section';
  let key = base.slice(0, 20);
  for (let n = 2; taken.has(key); n += 1) key = `${base.slice(0, 18)}${n}`;
  return key;
};

const keyed = (sections) => {
  const taken = new Set();
  return sections.map((s) => {
    const key = s.key && KEY.test(s.key) && !taken.has(s.key) ? s.key : keyFrom(s.label, taken);
    taken.add(key);
    return { key, label: s.label };
  });
};

const loadSession = async (req, { write = false } = {}) => {
  const term = await requireActiveTerm();
  const session = await loadOne(FeedbackSession, req.params.id, 'Session', term._id);
  const manager = canManage(req);
  if (!manager) {
    if (isPledge(req) || !(canScribeAll(req) || includesId(session.scribeIds, req.user.id))) throw httpError(403, NOT_SCRIBE);
    if (session.status === 'draft') throw httpError(403, "This session hasn't started yet.");
    if (write && session.status !== 'live') throw httpError(409, "This session is closed, so its notes can't change.");
  }
  return { session, manager };
};

const pledgeParam = (session, pledgeId) => {
  if (!includesId(session.pledgeIds, pledgeId)) throw httpError(404, "That pledge isn't in this session.");
  return oid(pledgeId);
};

const sheetFor = async (session, pledgeId) => {
  const filter = { sessionId: session._id, pledgeId };
  const existing = await FeedbackSessionSheet.findOne(filter).lean();
  if (existing) return existing;
  try {
    return await FeedbackSessionSheet.findOneAndUpdate(filter, { $setOnInsert: { rev: 0, sections: {}, leases: {} } }, { upsert: true, new: true }).lean();
  } catch (error) {
    if (error.code !== DUPLICATE_KEY) throw error;
    return FeedbackSessionSheet.findOne(filter).lean();
  }
};

const hasNotes = (session, sheet) => session.sections.some((s) => sheet?.sections?.[s.key]?.value?.trim());

const presentSheet = async (session, sheet, req, manager) => {
  const now = new Date();
  const leases = session.sections.map((s) => activeLease(sheet?.leases?.[s.key], now));
  const people = await peopleBy([
    ...session.sections.map((s) => sheet?.sections?.[s.key]?.updatedBy),
    ...leases.map((l) => l?.userId),
    sheet?.summary?.editedBy,
  ]);
  const who = personOf(people);
  return {
    pledgeId: String(sheet.pledgeId),
    rev: sheet.rev || 0,
    now,
    status: session.status,
    currentPledgeId: session.currentPledgeId ? String(session.currentPledgeId) : null,
    sections: session.sections.map((s, i) => {
      const saved = sheet.sections?.[s.key] || {};
      const lease = leases[i];
      return {
        key: s.key,
        label: s.label,
        value: saved.value || '',
        rev: saved.rev || 0,
        updatedBy: who(saved.updatedBy),
        updatedAt: saved.updatedAt || null,
        holder: lease ? { ...who(lease.userId), until: lease.until, mine: sameId(lease.userId, req.user.id) } : null,
      };
    }),
    summary: manager && sheet.summary ? { text: sheet.summary.text, source: sheet.summary.source, editedBy: who(sheet.summary.editedBy), updatedAt: sheet.summary.updatedAt } : null,
    releasedAt: manager ? sheet.releasedAt : undefined,
  };
};

const sessionCard = (session, sheets) => {
  const bySheet = new Map(sheets.map((s) => [String(s.pledgeId), s]));
  const rows = session.pledgeIds.map((id) => bySheet.get(String(id)));
  return {
    id: String(session._id),
    title: session.title,
    kind: session.kind,
    status: session.status,
    showNotes: Boolean(session.showNotes),
    createdAt: session.createdAt,
    counts: {
      pledges: session.pledgeIds.length,
      notes: rows.filter((s) => hasNotes(session, s)).length,
      summaries: rows.filter((s) => s?.summary?.text).length,
      released: rows.filter((s) => s?.releasedAt).length,
    },
  };
};

const listSessions = handle('Loading feedback sessions', async (req, res) => {
  const term = await requireActiveTerm();
  const sessions = await FeedbackSession.find({ termId: term._id }).sort({ createdAt: -1 }).lean();
  const sheets = sessions.length ? await FeedbackSessionSheet.find({ sessionId: { $in: sessions.map((s) => s._id) } }).select('sessionId pledgeId sections summary releasedAt').lean() : [];
  send(res, sessions.map((s) => sessionCard(s, sheets.filter((sh) => sameId(sh.sessionId, s._id)))));
});

const detail = async (req, session, manager) => {
  const sheets = await FeedbackSessionSheet.find({ sessionId: session._id }).select('pledgeId sections summary releasedAt').lean();
  const bySheet = new Map(sheets.map((s) => [String(s.pledgeId), s]));
  const people = await peopleBy([...session.pledgeIds, ...session.scribeIds]);
  const who = personOf(people);
  return {
    ...sessionCard(session, sheets),
    sections: session.sections,
    currentPledgeId: session.currentPledgeId ? String(session.currentPledgeId) : null,
    canManage: manager,
    scribes: session.scribeIds.map(who),
    pledges: session.pledgeIds
      .map((id) => {
        const sheet = bySheet.get(String(id));
        return {
          ...who(id),
          notes: hasNotes(session, sheet),
          ...(manager && { summary: Boolean(sheet?.summary?.text), released: Boolean(sheet?.releasedAt) }),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
};

const getSession = handle('Loading feedback session', async (req, res) => {
  const { session, manager } = await loadSession(req);
  send(res, await detail(req, session, manager));
});

const createSession = handle('Creating feedback session', async (req, res) => {
  const term = await requireActiveTerm();
  const value = parse(schemas.sessionCreate, req.body);
  const pledgeIds = value.pledgeIds ? await checkPledges(value.pledgeIds) : (await activePledges()).map((p) => p._id);
  const session = await FeedbackSession.create({
    termId: term._id,
    title: value.title,
    kind: value.kind,
    sections: keyed(value.sections || DEFAULT_SECTIONS),
    pledgeIds,
    scribeIds: await checkBrothers(value.scribeIds),
    status: value.status,
    showNotes: value.showNotes,
    createdBy: me(req),
  });
  send(res, await detail(req, session.toObject(), true), 201);
});

const updateSession = handle('Saving feedback session', async (req, res) => {
  const { session } = await loadSession(req);
  const value = parse(schemas.sessionUpdate, req.body);
  const set = {};
  ['title', 'kind', 'status', 'showNotes'].forEach((k) => value[k] !== undefined && (set[k] = value[k]));
  if (value.sections) set.sections = keyed(value.sections);
  if (value.pledgeIds) set.pledgeIds = await checkPledges(value.pledgeIds);
  if (value.scribeIds) set.scribeIds = await checkBrothers(value.scribeIds);
  if (set.pledgeIds && session.currentPledgeId && !includesId(set.pledgeIds, session.currentPledgeId)) set.currentPledgeId = null;
  const saved = await FeedbackSession.findByIdAndUpdate(session._id, { $set: set }, { new: true, runValidators: true }).lean();
  send(res, await detail(req, saved, true));
});

const deleteSession = handle('Deleting feedback session', async (req, res) => {
  const { session } = await loadSession(req);
  await FeedbackSessionSheet.deleteMany({ sessionId: session._id });
  await FeedbackSession.deleteOne({ _id: session._id });
  send(res, { id: String(session._id) });
});

const setCurrent = handle('Moving to the next pledge', async (req, res) => {
  const { session } = await loadSession(req);
  const { pledgeId } = parse(schemas.current, req.body);
  const next = pledgeId ? pledgeParam(session, pledgeId) : null;
  await FeedbackSession.updateOne({ _id: session._id }, { $set: { currentPledgeId: next } });
  send(res, { currentPledgeId: next ? String(next) : null });
});

const getSheet = handle('Loading notes', async (req, res) => {
  const { session, manager } = await loadSession(req);
  const pledgeId = pledgeParam(session, req.params.pledgeId);
  const since = req.query.since === undefined ? undefined : Number(req.query.since);
  const sheet = await sheetFor(session, pledgeId);
  if (Number.isInteger(since) && sheet.rev === since) {
    return send(res, {
      unchanged: true,
      rev: sheet.rev,
      now: new Date(),
      status: session.status,
      currentPledgeId: session.currentPledgeId ? String(session.currentPledgeId) : null,
    });
  }
  send(res, await presentSheet(session, sheet, req, manager));
});

const sectionOf = (session, key) => {
  if (!session.sections.some((s) => s.key === key)) throw httpError(404, 'Unknown section.');
  return key;
};

const holderMessage = async (sheet, key) => {
  const lease = activeLease(sheet.leases?.[key], new Date());
  if (!lease) return 'Your lock on this section ran out. Try again.';
  const people = await peopleBy([lease.userId]);
  return `${people.has(String(lease.userId)) ? fullName(people.get(String(lease.userId))) : 'Someone'} is typing in this section.`;
};

const conflict = async (res, req, session, manager, sheet, message) =>
  res.status(409).json({ error: true, message, data: await presentSheet(session, sheet, req, manager) });

const takeSection = handle('Taking section', async (req, res) => {
  const { session, manager } = await loadSession(req, { write: true });
  const key = sectionOf(session, req.params.key);
  const sheet = await sheetFor(session, pledgeParam(session, req.params.pledgeId));
  const taken = await takeLease(FeedbackSessionSheet, sheet._id, key, me(req));
  if (taken) return send(res, await presentSheet(session, taken, req, manager));
  const current = await FeedbackSessionSheet.findById(sheet._id).lean();
  return conflict(res, req, session, manager, current, await holderMessage(current, key));
});

const dropSection = handle('Leaving section', async (req, res) => {
  const { session, manager } = await loadSession(req);
  const key = sectionOf(session, req.params.key);
  const sheet = await sheetFor(session, pledgeParam(session, req.params.pledgeId));
  const dropped = await dropLease(FeedbackSessionSheet, sheet._id, key, me(req));
  send(res, await presentSheet(session, dropped || sheet, req, manager));
});

const saveSection = handle('Saving notes', async (req, res) => {
  const body = parse(schemas.sectionSave, req.body);
  const { session, manager } = await loadSession(req, { write: true });
  const key = sectionOf(session, req.params.key);
  const sheet = await sheetFor(session, pledgeParam(session, req.params.pledgeId));
  const updated = await saveLeased(FeedbackSessionSheet, sheet._id, { field: 'sections', key, userId: me(req), value: body.value, rev: body.rev });
  if (updated) return send(res, await presentSheet(session, updated, req, manager));
  const current = await FeedbackSessionSheet.findById(sheet._id).lean();
  const held = activeLease(current.leases?.[key], new Date());
  const message = held && sameId(held.userId, req.user.id) ? 'Someone else changed this section first. Your text is kept below.' : await holderMessage(current, key);
  return conflict(res, req, session, manager, current, message);
});

const writeSummary = async (session, pledgeId, text, source, userId) =>
  FeedbackSessionSheet.findOneAndUpdate(
    { sessionId: session._id, pledgeId },
    { $set: { summary: { text, source, editedBy: userId, updatedAt: new Date() } }, $inc: { rev: 1 } },
    { new: true }
  ).lean();

const saveSummary = handle('Saving summary', async (req, res) => {
  const { session } = await loadSession(req);
  const pledgeId = pledgeParam(session, req.params.pledgeId);
  const { text } = parse(schemas.summary, req.body);
  await sheetFor(session, pledgeId);
  const saved = await writeSummary(session, pledgeId, text, 'manual', me(req));
  send(res, await presentSheet(session, saved, req, true));
});

const contextFor = (kind) => {
  const what = KIND_LABEL[kind] || KIND_LABEL.other;
  return {
    subject: `notes that scribes typed while fraternity brothers discussed one pledge's ${what} out loud, in a professional business fraternity`,
    intro: (count) => `Scribed notes on this pledge's ${what}, in ${count} parts, in random order.`,
  };
};

const bulleted = (title, items) => (items.length ? `${title}\n${items.map((i) => `- ${i}`).join('\n')}` : '');

const summaryText = (summary) => [bulleted('Done well', summary.strengths), bulleted('To work on', summary.improve), summary.overall].filter(Boolean).join('\n\n');

const memberNames = async () => {
  const users = await User.find({}).select('firstName lastName altName').lean();
  return users.flatMap((u) => [
    fullName(u),
    ...String(u.altName || '')
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean)
      .map((a) => `${a} ${u.lastName}`),
  ]);
};

const draftSummary = handle('Drafting summary', async (req, res) => {
  const { session } = await loadSession(req);
  const pledgeId = pledgeParam(session, req.params.pledgeId);
  const sheet = await sheetFor(session, pledgeId);
  const notes = session.sections.map((s) => (sheet.sections?.[s.key]?.value?.trim() ? `${s.label}:\n${sheet.sections[s.key].value.trim()}` : null)).filter(Boolean);
  if (!notes.length) throw httpError(400, 'There are no notes for this pledge yet.');
  let summary;
  try {
    summary = await summarize(notes, { names: await memberNames(), context: contextFor(session.kind) });
  } catch (error) {
    if (error instanceof SummaryError) throw httpError(502, error.reason);
    throw error;
  }
  const saved = await writeSummary(session, pledgeId, summaryText(summary).slice(0, 4000), 'ai', me(req));
  send(res, await presentSheet(session, saved, req, true));
});

const releasable = (session, sheet) => Boolean(sheet?.summary?.text?.trim() || (session.showNotes && hasNotes(session, sheet)));

const releaseSheet = handle('Releasing feedback', async (req, res) => {
  const { session } = await loadSession(req);
  const pledgeId = pledgeParam(session, req.params.pledgeId);
  const { released } = parse(schemas.release, req.body);
  const sheet = await sheetFor(session, pledgeId);
  if (released && !releasable(session, sheet)) throw httpError(400, 'Write a summary before releasing this feedback.');
  const saved = await FeedbackSessionSheet.findByIdAndUpdate(sheet._id, { $set: { releasedAt: released ? sheet.releasedAt || new Date() : null }, $inc: { rev: 1 } }, { new: true }).lean();
  send(res, await presentSheet(session, saved, req, true));
});

const releaseAll = handle('Releasing feedback', async (req, res) => {
  const { session } = await loadSession(req);
  const sheets = await FeedbackSessionSheet.find({ sessionId: session._id, pledgeId: { $in: session.pledgeIds } }).lean();
  const ready = sheets.filter((s) => !s.releasedAt && releasable(session, s));
  if (ready.length) await FeedbackSessionSheet.updateMany({ _id: { $in: ready.map((s) => s._id) } }, { $set: { releasedAt: new Date() }, $inc: { rev: 1 } });
  const released = sheets.filter((s) => s.releasedAt).length + ready.length;
  send(res, { released, skipped: session.pledgeIds.length - released });
});

const releasedFor = async (term, pledgeId) => {
  const sheets = await FeedbackSessionSheet.find({ pledgeId, releasedAt: { $ne: null } }).lean();
  if (!sheets.length) return [];
  const sessions = await FeedbackSession.find({ _id: { $in: sheets.map((s) => s.sessionId) }, termId: term._id }).lean();
  const byId = new Map(sessions.map((s) => [String(s._id), s]));
  return sheets
    .filter((sheet) => byId.has(String(sheet.sessionId)))
    .map((sheet) => {
      const session = byId.get(String(sheet.sessionId));
      return {
        id: String(session._id),
        title: session.title,
        kind: session.kind,
        releasedAt: sheet.releasedAt,
        summary: sheet.summary?.text || '',
        notes: session.showNotes
          ? session.sections.map((s) => ({ label: s.label, value: sheet.sections?.[s.key]?.value || '' })).filter((s) => s.value.trim())
          : null,
      };
    })
    .sort((a, b) => new Date(b.releasedAt) - new Date(a.releasedAt));
};

const scribingFor = async (req, term) => {
  const filter = { termId: term._id, status: { $in: ['live', 'closed'] } };
  if (!canScribeAll(req)) filter.scribeIds = oid(req.user.id);
  const sessions = await FeedbackSession.find(filter).sort({ status: -1, createdAt: -1 }).lean();
  return sessions.map((s) => ({ id: String(s._id), title: s.title, kind: s.kind, status: s.status, pledges: s.pledgeIds.length }));
};

module.exports = {
  DEFAULT_SECTIONS,
  listSessions,
  getSession,
  createSession,
  updateSession,
  deleteSession,
  setCurrent,
  getSheet,
  takeSection,
  dropSection,
  saveSection,
  saveSummary,
  draftSummary,
  releaseSheet,
  releaseAll,
  releasedFor,
  scribingFor,
};
