const mongoose = require('mongoose');
const { handle } = require('../../controllers/alumniEditController');
const Rushee = require('../models/Rushee');
const RushBidcomReview = require('../models/RushBidcomReview');
const { httpError, parse, sectionSave, placement: placementSchema, confirmPlacement: confirmSchema, sinceQuery, anonCode } = require('../schemas');
const { namesFor } = require('../roster');
const { sortingOf, lastRank, bumpBoard } = require('../board');
const { sectionsOf, reviewSections, writable, currentStage, BIDCOM_STAGES } = require('../sections');
const { presentInvites, markers } = require('../invites');
const { intake } = require('../intake');
const { nightOf, groupLabel } = require('../meetingNight');
const { rankBetween } = require('../ranks');
const { voteLock } = require('../voteState');

const DUPLICATE_KEY = 11000;
const LEASE_MS = 15 * 1000;

const later = (now) => new Date(now.getTime() + LEASE_MS);

const codeOf = (req) => {
  const result = anonCode.safeParse(req.params.code);
  if (!result.success) throw httpError(404, 'Rushee not found.');
  return result.data;
};

const sectionOf = (req) => {
  const section = writable(req.season, req.params.section);
  if (section) return section;
  if (sectionsOf(req.season).some((s) => s.key === req.params.section)) throw httpError(400, 'Use the invite switch for this section.');
  throw httpError(404, 'Unknown summary section.');
};

const columnsOf = (season) => sortingOf(season).columns;

const reviewForRushee = async (season, rushee) => {
  const filter = { seasonId: season._id, rusheeId: rushee._id };
  const existing = await RushBidcomReview.findOne(filter).lean();
  if (existing) return existing;
  try {
    return await RushBidcomReview.findOneAndUpdate(
      filter,
      { $setOnInsert: { anonCode: rushee.anonCode, rev: 0, sections: {}, leases: {}, placementVotes: {} } },
      { upsert: true, new: true }
    ).lean();
  } catch (error) {
    if (error.code !== DUPLICATE_KEY) throw error;
    return RushBidcomReview.findOne(filter).lean();
  }
};

const reviewByCode = async (season, code) => {
  const existing = await RushBidcomReview.findOne({ seasonId: season._id, anonCode: code }).lean();
  if (existing) return existing;
  const rushee = await Rushee.findOne({ seasonId: season._id, anonCode: code }).select('_id anonCode').lean();
  if (!rushee) throw httpError(404, 'Rushee not found.');
  return reviewForRushee(season, rushee);
};

const reviewFor = (req) => reviewByCode(req.season, codeOf(req));

const invitesFor = async (season, rusheeId) => {
  const rushee = await Rushee.findOne({ _id: rusheeId, seasonId: season._id }).select('intakeId invites').lean();
  if (!rushee) return null;
  const published = await intake().Registration.findOne({ _id: rushee.intakeId }).select('invites').lean();
  return { rushee, published: published?.invites };
};

const presentDiscussed = (entry, person, date) => ({
  date: entry.date,
  tonight: entry.date === date,
  group: entry.group,
  groupLabel: groupLabel(entry.group),
  by: person(entry.by),
  at: entry.at,
});

const activeLease = (lease, now) => (lease?.userId && new Date(lease.until) > now ? lease : null);

const presentReview = async (review, season, userId) => {
  const now = new Date();
  const sections = reviewSections(season, review);
  const leases = sections.map((s) => activeLease(review.leases?.[s.key], now));
  const votes = Object.entries(review.placementVotes || {}).filter(([, column]) => column);
  const [invites, stage] = await Promise.all([invitesFor(season, review.rusheeId), currentStage(season, now)]);
  const discussed = review.discussed || [];
  const names = await namesFor([
    ...sections.map((s) => review.sections?.[s.key]?.updatedBy).filter(Boolean),
    ...leases.filter(Boolean).map((l) => l.userId),
    ...votes.map(([id]) => id),
    ...(review.placedBy ? [review.placedBy] : []),
    ...(invites ? markers([invites.rushee]) : []),
    ...discussed.map((d) => d.by).filter(Boolean),
  ]);
  const date = nightOf(season, now);
  const person = (id) => (id ? { id: String(id), name: names.get(String(id)) || 'A brother' } : null);
  const tally = Object.fromEntries(columnsOf(season).map((c) => [c.key, votes.filter(([, column]) => column === c.key).length]));
  return {
    code: review.anonCode,
    rev: review.rev || 0,
    now,
    stages: BIDCOM_STAGES,
    currentStage: stage,
    invites: invites ? presentInvites(season, invites.rushee, invites.published, names) : null,
    discussed: discussed.map((d) => presentDiscussed(d, person, date)),
    quickResults: (review.quickResults || []).map((r) => ({
      id: String(r.voteId),
      date: r.date,
      stage: r.stage,
      group: r.group,
      groupLabel: groupLabel(r.group),
      kind: r.kind,
      question: r.question,
      counts: r.counts || {},
      cast: r.cast || 0,
      outcome: r.outcome || null,
      text: r.text,
      at: r.at,
    })),
    sections: sections.map((s, index) => {
      const saved = review.sections?.[s.key] || {};
      const lease = leases[index];
      return {
        key: s.key,
        label: s.label,
        stage: s.stage,
        ...(s.invite && { invite: s.invite }),
        ...(s.retired && { retired: true }),
        value: saved.value || '',
        rev: saved.rev || 0,
        updatedBy: person(saved.updatedBy),
        updatedAt: saved.updatedAt || null,
        holder: lease ? { ...person(lease.userId), until: lease.until, mine: String(lease.userId) === String(userId) } : null,
      };
    }),
    placement: {
      votes: votes.map(([id, column]) => ({ ...person(id), column, mine: id === String(userId) })),
      tally,
      mine: review.placementVotes?.[String(userId)] || null,
      placedColumn: review.placedColumn || null,
      placedBy: person(review.placedBy),
      placedAt: review.placedAt || null,
    },
  };
};

const send = async (res, status, review, req, extra = {}) =>
  res.status(status).json({ ...extra, error: status >= 400, data: await presentReview(review, req.season, req.user.id) });

const getReview = handle('Loading review', async (req, res) => {
  const { since } = parse(sinceQuery, req.query);
  if (since !== undefined) {
    const current = await RushBidcomReview.findOne({ seasonId: req.season._id, anonCode: codeOf(req) }).select('rev').lean();
    if (current && current.rev === since) {
      return res.status(200).json({ error: false, data: { unchanged: true, rev: current.rev, now: new Date() } });
    }
  }
  return send(res, 200, await reviewFor(req), req);
});

const me = (req) => new mongoose.Types.ObjectId(req.user.id);

const holderMessage = async (review, key, section) => {
  const lease = activeLease(review.leases?.[key], new Date());
  if (!lease) return `Your lock on ${section.label} ran out. Try again.`;
  const names = await namesFor([lease.userId]);
  return `${names.get(String(lease.userId)) || 'Someone'} is typing in ${section.label}.`;
};

const takeLease = handle('Taking section', async (req, res) => {
  const section = sectionOf(req);
  const review = await reviewFor(req);
  const now = new Date();
  const path = `leases.${section.key}`;
  const taken = await RushBidcomReview.findOneAndUpdate(
    { _id: review._id, $or: [{ [path]: null }, { [`${path}.until`]: { $lte: now } }, { [`${path}.userId`]: me(req) }] },
    { $set: { [path]: { userId: me(req), until: later(now) } }, $inc: { rev: 1 } },
    { new: true }
  ).lean();
  if (taken) return send(res, 200, taken, req);
  const current = await RushBidcomReview.findById(review._id).lean();
  return send(res, 409, current, req, { message: await holderMessage(current, section.key, section) });
});

const dropLease = handle('Leaving section', async (req, res) => {
  const section = sectionOf(req);
  const review = await reviewFor(req);
  const path = `leases.${section.key}`;
  const dropped = await RushBidcomReview.findOneAndUpdate(
    { _id: review._id, [`${path}.userId`]: me(req) },
    { $set: { [path]: null }, $inc: { rev: 1 } },
    { new: true }
  ).lean();
  return send(res, 200, dropped || review, req);
});

const saveSection = handle('Saving section', async (req, res) => {
  const body = parse(sectionSave, req.body);
  const section = sectionOf(req);
  const review = await reviewFor(req);
  const now = new Date();
  const lease = `leases.${section.key}`;
  const saved = `sections.${section.key}`;
  const filter = { _id: review._id, [`${lease}.userId`]: me(req), [`${lease}.until`]: { $gt: now } };
  if (body.rev === 0) filter.$or = [{ [saved]: null }, { [`${saved}.rev`]: 0 }];
  else filter[`${saved}.rev`] = body.rev;
  const updated = await RushBidcomReview.findOneAndUpdate(
    filter,
    {
      $set: { [saved]: { value: body.value, updatedBy: me(req), updatedAt: now, rev: body.rev + 1 }, [`${lease}.until`]: later(now) },
      $inc: { rev: 1 },
    },
    { new: true }
  ).lean();
  if (updated) return send(res, 200, updated, req);
  const current = await RushBidcomReview.findById(review._id).lean();
  const held = activeLease(current.leases?.[section.key], now);
  const message =
    held && String(held.userId) === req.user.id
      ? `Someone else changed ${section.label} first. Your text is kept below.`
      : await holderMessage(current, section.key, section);
  return send(res, 409, current, req, { message });
});

const knownColumn = (season, column) => {
  if (!columnsOf(season).some((c) => c.key === column)) throw httpError(400, 'Unknown board column.');
  return column;
};

const votePlacement = handle('Saving placement', async (req, res) => {
  const { column } = parse(placementSchema, req.body);
  const review = await reviewFor(req);
  const path = `placementVotes.${req.user.id}`;
  const update = column === null ? { $unset: { [path]: 1 } } : { $set: { [path]: knownColumn(req.season, column) } };
  const saved = await RushBidcomReview.findByIdAndUpdate(review._id, { ...update, $inc: { rev: 1 } }, { new: true }).lean();
  return send(res, 200, saved, req);
});

const confirmPlacement = handle('Confirming placement', async (req, res) => {
  const column = knownColumn(req.season, parse(confirmSchema, req.body).column);
  const review = await reviewFor(req);
  const locked = await voteLock(req.season._id, review.rusheeId);
  if (locked) throw httpError(409, locked);
  const now = new Date();
  const rank = rankBetween(await lastRank(req.season, column), null);
  await Rushee.updateOne(
    { _id: review.rusheeId, seasonId: req.season._id },
    {
      $set: { 'sort.column': column, 'sort.rank': rank, 'sort.updatedBy': me(req), 'sort.updatedAt': now, 'sort.movedBy': me(req), 'sort.movedAt': now },
      $inc: { 'sort.version': 1 },
    }
  );
  await bumpBoard(req.season._id);
  const saved = await RushBidcomReview.findByIdAndUpdate(
    review._id,
    { $set: { placedColumn: column, placedBy: me(req), placedAt: now }, $inc: { rev: 1 } },
    { new: true }
  ).lean();
  return send(res, 200, saved, req);
});

module.exports = { getReview, takeLease, dropLease, saveSection, votePlacement, confirmPlacement, reviewForRushee, reviewByCode, presentReview, LEASE_MS };
