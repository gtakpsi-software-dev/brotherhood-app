const mongoose = require('mongoose');
const { User } = require('../../models');
const { handle } = require('../../controllers/alumniEditController');
const RushSeason = require('../models/RushSeason');
const Rushee = require('../models/Rushee');
const RushAudit = require('../models/RushAudit');
const RushBidcomReview = require('../models/RushBidcomReview');
const RushQuickVote = require('../models/RushQuickVote');
const RushBidcomPresence = require('../models/RushBidcomPresence');
const { httpError, parse, sinceQuery, anonCode, meetingDate, meeting: meetingSchema, discussed: discussedSchema, quickVote, quickCast } = require('../schemas');
const { namesFor } = require('../roster');
const { noteVersion, forgetLive } = require('../liveCache');
const { GROUPS, nightOf, meetingOf, peopleOf, groupOf, leads, scribes, groupLabel, same } = require('../meetingNight');
const { BIDCOM_STAGES, currentStage, stageLabel } = require('../sections');
const { INVITE_KINDS, kindsFor, motionFor, tallyQuick } = require('../quickVotes');
const { reviewByCode, reviewForRushee } = require('./reviewController');

const DUPLICATE_KEY = 11000;
const TTL_MS = 1000;
const PRESENCE_WRITE_MS = 10 * 1000;
const PRESENT_MS = 30 * 1000;
const NIGHTS_MAX = 12;
const LEAD_ONLY = 'Only a group lead can do this.';
const leadOnly = (n) => `Only ${groupLabel(n)}'s lead can start a vote. A chair can change the lead in Rooms.`;

const asId = (id) => new mongoose.Types.ObjectId(String(id));
const me = (req) => asId(req.user.id);

const codeOf = (req) => {
  const result = anonCode.safeParse(req.params.code);
  if (!result.success) throw httpError(404, 'Rushee not found.');
  return result.data;
};

const entries = new Map();
const seen = new Map();

const forgetRoom = (seasonId) => entries.delete(String(seasonId));

const bumpRoom = async (seasonId) => {
  const saved = await RushSeason.findOneAndUpdate({ _id: seasonId }, { $inc: { bidcomVersion: 1 } }, { new: true, projection: { bidcomVersion: 1 } }).lean();
  if (saved) noteVersion(seasonId, 'bidcomVersion', saved.bidcomVersion);
  forgetRoom(seasonId);
  return saved?.bidcomVersion ?? 0;
};

const presentMeeting = (meeting, names) =>
  meeting && {
    date: meeting.date,
    stage: meeting.stage,
    groups: (meeting.groups || []).map((g) => ({
      n: g.n,
      label: groupLabel(g.n),
      room: g.room || '',
      lead: g.leadId ? { id: String(g.leadId), name: names.get(String(g.leadId)) || 'A brother' } : null,
      scribe: g.scribeId ? { id: String(g.scribeId), name: names.get(String(g.scribeId)) || 'A brother' } : null,
      people: peopleOf(g).map((id) => ({
        id: String(id),
        name: names.get(String(id)) || 'A brother',
        lead: same(id, g.leadId),
        scribe: same(id, g.scribeId),
        standby: (g.standbyIds || []).some((s) => same(s, id)),
      })),
    })),
  };

const latestPerGroup = (votes) =>
  Object.fromEntries(GROUPS.map((n) => [n, votes.filter((v) => v.group === n).sort((a, b) => b.startedAt - a.startedAt)[0] || null]));

const buildRoom = async (season) => {
  const date = nightOf(season);
  const meeting = meetingOf(season, date);
  const [reviews, votes, stage] = await Promise.all([
    RushBidcomReview.find({ seasonId: season._id, 'discussed.date': date }).select('anonCode discussed').lean(),
    RushQuickVote.find({ seasonId: season._id, date }).sort({ startedAt: -1 }).limit(20).lean(),
    currentStage(season),
  ]);
  const latest = latestPerGroup(votes);
  const moves = Object.values(latest).filter((v) => v?.status === 'closed' && v.kind === 'move');
  const cards = moves.length ? await Rushee.find({ _id: { $in: moves.map((v) => v.rusheeId) } }).select('sort.column sort.version').lean() : [];
  const discussed = reviews.map((r) => ({ code: r.anonCode, ...r.discussed.find((d) => d.date === date) }));
  const names = await namesFor([...(meeting?.groups || []).flatMap(peopleOf), ...discussed.map((d) => d.by).filter(Boolean)]);
  return {
    version: season.bidcomVersion || 0,
    date,
    stage,
    meeting: presentMeeting(meeting, names),
    discussed: discussed.map((d) => ({
      code: d.code,
      group: d.group,
      groupLabel: groupLabel(d.group),
      by: d.by ? { id: String(d.by), name: names.get(String(d.by)) || 'A brother' } : null,
      at: d.at,
    })),
    votes: latest,
    cards: new Map(cards.map((c) => [String(c._id), { column: c.sort?.column || null, version: c.sort?.version || 0 }])),
  };
};

const sharedRoom = (season) => {
  const key = String(season._id);
  const version = season.bidcomVersion || 0;
  const entry = entries.get(key);
  if (entry && entry.version === version && (entry.building || entry.expires > Date.now())) return entry.promise;
  const fresh = { version, building: true, expires: 0 };
  fresh.promise = buildRoom(season).then((state) => {
    Object.assign(fresh, { building: false, expires: Date.now() + TTL_MS });
    return state;
  });
  fresh.promise.catch(() => entries.get(key) === fresh && entries.delete(key));
  entries.set(key, fresh);
  return fresh.promise;
};

const presentVote = (vote, userId, { canVote, canEnd }, cards) => {
  const open = vote.status === 'open';
  const mine = open ? vote.ballots.find((b) => same(b.voterId, userId)) : null;
  return {
    id: String(vote._id),
    group: vote.group,
    groupLabel: groupLabel(vote.group),
    code: vote.anonCode,
    stage: vote.stage,
    kind: vote.kind,
    question: vote.question,
    choices: vote.choices.map((c) => ({ key: c.key, label: c.label })),
    status: vote.status,
    startedAt: vote.startedAt,
    closedAt: vote.closedAt || null,
    closedReason: vote.closedReason || null,
    votesIn: open ? vote.ballots.length : vote.result?.cast ?? 0,
    eligible: open ? vote.eligibleIds.length : vote.eligibleCount ?? 0,
    myVote: mine?.choice || null,
    canVote: canVote && open,
    canEnd: canEnd && open,
    ...(!open && vote.result && { result: { ...vote.result } }),
    ...(!open && vote.kind === 'move' && cards.get(String(vote.rusheeId)) && { card: cards.get(String(vote.rusheeId)) }),
  };
};

const viewer = (req, meeting) => {
  const group = groupOf(meeting, req.user.id);
  const manage = req.permissions.has('rush.bidcom.manage');
  return { group, manage, lead: leads(group, req.user.id) };
};

const projectRoom = (shared, req) => {
  const meeting = meetingOf(req.season, shared.date);
  const { group, manage, lead } = viewer(req, meeting);
  const visible = group ? [group.n] : manage ? GROUPS : [];
  return {
    version: shared.version,
    now: new Date(),
    date: shared.date,
    stage: shared.stage,
    stages: BIDCOM_STAGES,
    meeting: shared.meeting,
    myGroup: group?.n ?? null,
    isLead: lead,
    isScribe: scribes(group, req.user.id),
    canWrite: req.permissions.has('rush.bidcom.write'),
    canManage: manage,
    canStart: Boolean(meeting) && lead,
    canMark: Boolean(meeting) && (lead || manage),
    kinds: meeting ? kindsFor(meeting.stage) : [],
    discussed: shared.discussed,
    votes: visible
      .map((n) => shared.votes[n])
      .filter(Boolean)
      .map((v) => presentVote(v, req.user.id, { canVote: group?.n === v.group, canEnd: manage || (lead && group.n === v.group) }, shared.cards)),
  };
};

const notePresence = async (season, date, req) => {
  const key = `${season._id}:${date}:${req.user.id}`;
  const last = seen.get(key) || 0;
  if (Date.now() - last < PRESENCE_WRITE_MS) return;
  seen.set(key, Date.now());
  await RushBidcomPresence.updateOne(
    { seasonId: season._id, date, userId: me(req) },
    { $set: { seenAt: new Date() } },
    { upsert: true }
  ).catch((error) => {
    if (error.code !== DUPLICATE_KEY) throw error;
  });
};

const sendRoom = async (req, res, status = 200) => {
  const season = await RushSeason.findById(req.season._id).lean();
  const shared = await sharedRoom(season);
  res.status(status).json({ error: false, data: projectRoom(shared, { ...req, season }) });
};

const room = handle('Loading the room', async (req, res) => {
  const { since } = parse(sinceQuery, req.query);
  const season = req.season;
  const date = nightOf(season);
  if (meetingOf(season, date)) await notePresence(season, date, req);
  const version = season.bidcomVersion || 0;
  if (since !== undefined && since === version) {
    return res.status(200).json({ error: false, data: { unchanged: true, version, now: new Date() } });
  }
  const shared = await sharedRoom(season);
  return res.status(200).json({ error: false, data: projectRoom(shared, req) });
});

const tonight = (season) => {
  const date = nightOf(season);
  const meeting = meetingOf(season, date);
  if (!meeting) throw httpError(409, "Set up tonight's bid committee groups first.");
  return { date, meeting };
};

const actingGroup = (req, meeting, requested) => {
  const { group, manage, lead } = viewer(req, meeting);
  if (manage) {
    const n = requested ?? group?.n;
    if (!n) throw httpError(400, 'Pick a group.');
    if (!meeting.groups.some((g) => g.n === n)) throw httpError(409, `${groupLabel(n)} isn't set up tonight.`);
    return n;
  }
  if (!lead) throw httpError(403, LEAD_ONLY);
  if (requested && requested !== group.n) throw httpError(403, "You can't act for the other group.");
  return group.n;
};

const otherGroupVoting = (season, date, rusheeId, n) =>
  RushQuickVote.findOne({ seasonId: season._id, date, rusheeId, status: 'open', group: { $ne: n } }).select('group').lean();

const markDiscussed = handle('Marking discussed', async (req, res) => {
  const body = parse(discussedSchema, req.body);
  const code = codeOf(req);
  const season = req.season;
  const { date, meeting } = tonight(season);
  const n = actingGroup(req, meeting, body.group);
  const review = await reviewByCode(season, code);
  const busy = await otherGroupVoting(season, date, review.rusheeId, n);
  if (busy) throw httpError(409, `${groupLabel(busy.group)} is voting on ${code} right now.`);
  const saved = await RushBidcomReview.findOneAndUpdate(
    { _id: review._id, 'discussed.date': { $ne: date } },
    { $push: { discussed: { date, group: n, by: me(req), at: new Date() } }, $inc: { rev: 1 } },
    { new: true }
  ).lean();
  if (!saved) {
    const current = await RushBidcomReview.findById(review._id).select('discussed').lean();
    const entry = current.discussed.find((d) => d.date === date);
    if (entry && entry.group !== n) throw httpError(409, `${groupLabel(entry.group)} already discussed ${code} tonight.`);
  }
  await bumpRoom(season._id);
  await sendRoom(req, res);
});

const undoDiscussed = handle('Undoing discussed', async (req, res) => {
  const code = codeOf(req);
  const season = req.season;
  const { date, meeting } = tonight(season);
  const review = await reviewByCode(season, code);
  const entry = (review.discussed || []).find((d) => d.date === date);
  if (!entry) throw httpError(404, `${code} isn't marked discussed tonight.`);
  const { group, manage, lead } = viewer(req, meeting);
  if (!manage && !(lead && group.n === entry.group)) {
    throw httpError(403, lead ? `Only ${groupLabel(entry.group)}'s lead can undo this.` : LEAD_ONLY);
  }
  await RushBidcomReview.updateOne({ _id: review._id }, { $pull: { discussed: { date } }, $inc: { rev: 1 } });
  await bumpRoom(season._id);
  await sendRoom(req, res);
});

const presentSince = async (season, date, ids) => {
  const rows = await RushBidcomPresence.find({ seasonId: season._id, date, userId: { $in: ids }, seenAt: { $gte: new Date(Date.now() - PRESENT_MS) } })
    .select('userId')
    .lean();
  return rows.map((r) => r.userId);
};

const startVote = handle('Starting the vote', async (req, res) => {
  const body = parse(quickVote, req.body);
  const season = req.season;
  const { date, meeting } = tonight(season);
  const { group, lead } = viewer(req, meeting);
  const n = body.group ?? group?.n ?? meeting.groups[0].n;
  if (!lead || n !== group.n) throw httpError(403, leadOnly(n));
  const rushee = await Rushee.findOne({ seasonId: season._id, anonCode: body.code }).select('_id anonCode').lean();
  if (!rushee) throw httpError(404, 'Rushee not found.');
  const review = await RushBidcomReview.findOne({ seasonId: season._id, rusheeId: rushee._id }).select('discussed').lean();
  const done = (review?.discussed || []).find((d) => d.date === date);
  if (done && done.group !== n) throw httpError(409, `${groupLabel(done.group)} already discussed ${rushee.anonCode} tonight.`);
  const busy = await otherGroupVoting(season, date, rushee._id, n);
  if (busy) throw httpError(409, `${groupLabel(busy.group)} is voting on ${rushee.anonCode} right now.`);
  const { question, choices } = motionFor(season, body, meeting.stage, stageLabel(meeting.stage));
  const people = peopleOf(group);
  const here = await presentSince(season, date, people);
  const starter = people.find((id) => same(id, req.user.id));
  const eligible = here.length ? [...here, ...(starter && !here.some((id) => same(id, starter)) ? [starter] : [])] : people;
  try {
    await RushQuickVote.create({
      seasonId: season._id,
      rusheeId: rushee._id,
      anonCode: rushee.anonCode,
      date,
      stage: meeting.stage,
      group: n,
      kind: body.kind,
      question,
      choices,
      eligibleIds: eligible.map(asId),
      startedBy: me(req),
    });
  } catch (error) {
    if (error.code === DUPLICATE_KEY) throw httpError(409, `${groupLabel(n)} already has a vote open. End it first.`);
    throw error;
  }
  await bumpRoom(season._id);
  await sendRoom(req, res, 201);
});

const prefillInvite = async (season, vote, result, by) => {
  const stage = INVITE_KINDS[vote.kind];
  if (!stage || !result.cast) return null;
  const rushee = await Rushee.findOne({ _id: vote.rusheeId, seasonId: season._id }).select('invites').lean();
  if (!rushee) return null;
  const previous = rushee.invites?.[stage];
  await Rushee.updateOne(
    { _id: rushee._id },
    { $set: { [`invites.${stage}`]: { invited: result.passed, reason: previous?.reason || '', by, at: new Date() } } }
  );
  if (Boolean(previous?.invited) !== result.passed) {
    await RushAudit.create({ seasonId: season._id, actorId: by, action: 'invite.vote', stage, rusheeIds: [rushee._id], at: new Date() });
  }
  return { stage, invited: result.passed };
};

const closeVote = async (season, vote, by, reason) => {
  const closed = await RushQuickVote.findOneAndUpdate(
    { _id: vote._id, status: 'open' },
    { $set: { status: 'closed', closedAt: new Date(), closedBy: by, closedReason: reason } },
    { new: true }
  ).lean();
  if (!closed) return null;
  const result = tallyQuick(closed);
  const prefilled = await prefillInvite(season, closed, result, by || closed.startedBy);
  await RushQuickVote.updateOne(
    { _id: closed._id },
    { $set: { result: { ...result, ...(prefilled && { prefilled }) }, ballots: [], eligibleIds: [], eligibleCount: closed.eligibleIds.length } }
  );
  const review = await reviewForRushee(season, { _id: closed.rusheeId, anonCode: closed.anonCode });
  await RushBidcomReview.updateOne(
    { _id: review._id },
    {
      $push: {
        quickResults: {
          voteId: closed._id,
          date: closed.date,
          stage: closed.stage,
          group: closed.group,
          kind: closed.kind,
          question: closed.question,
          counts: result.counts,
          cast: result.cast,
          outcome: result.outcome,
          text: result.text,
          at: closed.closedAt,
        },
      },
      $inc: { rev: 1 },
    }
  );
  return closed;
};

const voteFor = async (req) => {
  if (!mongoose.isObjectIdOrHexString(req.params.voteId)) throw httpError(404, 'Vote not found.');
  const vote = await RushQuickVote.findOne({ _id: req.params.voteId, seasonId: req.season._id }).lean();
  if (!vote) throw httpError(404, 'Vote not found.');
  return vote;
};

const castVote = handle('Saving your vote', async (req, res) => {
  const { choice } = parse(quickCast, req.body);
  const season = req.season;
  const vote = await voteFor(req);
  if (vote.status !== 'open') throw httpError(409, 'This vote has ended.');
  const group = groupOf(meetingOf(season, vote.date), req.user.id);
  if (vote.date !== nightOf(season) || group?.n !== vote.group) throw httpError(403, `Only ${groupLabel(vote.group)} votes on this.`);
  if (!vote.choices.some((c) => c.key === choice)) throw httpError(400, 'Pick one of the choices.');
  const saved = await RushQuickVote.findOneAndUpdate(
    { _id: vote._id, status: 'open', 'ballots.voterId': { $ne: me(req) } },
    { $push: { ballots: { voterId: me(req), choice } }, $addToSet: { eligibleIds: me(req) } },
    { new: true }
  ).lean();
  if (!saved) {
    const fresh = await RushQuickVote.findById(vote._id).select('status').lean();
    throw httpError(409, fresh?.status === 'open' ? 'You already voted.' : 'This vote has ended.');
  }
  if (saved.eligibleIds.every((id) => saved.ballots.some((b) => same(b.voterId, id)))) await closeVote(season, saved, null, 'allVoted');
  await bumpRoom(season._id);
  await sendRoom(req, res);
});

const endVote = handle('Ending the vote', async (req, res) => {
  const season = req.season;
  const vote = await voteFor(req);
  const { group, manage, lead } = viewer(req, meetingOf(season, vote.date));
  if (!manage && !(lead && group.n === vote.group)) throw httpError(403, LEAD_ONLY);
  if (vote.status !== 'open' || !(await closeVote(season, vote, me(req), 'ended'))) throw httpError(409, 'This vote has already ended.');
  await bumpRoom(season._id);
  await sendRoom(req, res);
});

const presentNight = (night, names) => ({
  ...presentMeeting(night, names),
  updatedAt: night.updatedAt || null,
  updatedBy: night.updatedBy ? names.get(String(night.updatedBy)) || 'A brother' : null,
});

const nightsPayload = async (req, season) => {
  const nights = [...(season.bidcomNights || [])].sort((a, b) => a.date.localeCompare(b.date));
  const manage = req.permissions.has('rush.bidcom.manage');
  const committee = (season.bidCommittee || []).map(String);
  const people = manage
    ? await User.find({ isActive: true, role: { $in: ['brother', 'admin'] } }).select('firstName lastName role').sort({ firstName: 1, lastName: 1 }).lean()
    : [];
  const names = await namesFor([...committee, ...nights.flatMap((n) => n.groups.flatMap(peopleOf)), ...nights.map((n) => n.updatedBy).filter(Boolean)]);
  return {
    tonight: nightOf(season),
    stage: await currentStage(season),
    stages: BIDCOM_STAGES,
    canManage: manage,
    committee: committee.map((id) => ({ id, name: names.get(id) || 'Former member' })),
    people: people.map((p) => ({ id: String(p._id), name: `${p.firstName} ${p.lastName}`, admin: p.role === 'admin', committee: committee.includes(String(p._id)) })),
    nights: nights.map((n) => presentNight(n, names)),
  };
};

const listNights = handle('Loading bid committee nights', async (req, res) => {
  res.status(200).json({ error: false, data: await nightsPayload(req, req.season) });
});

const dateOf = (req) => {
  const result = meetingDate.safeParse(req.params.date);
  if (!result.success) throw httpError(404, 'Night not found.');
  return result.data;
};

const cleanGroups = async (season, groups) => {
  const committee = new Set((season.bidCommittee || []).map(String));
  const everyone = groups.flatMap((g) => [g.leadId, ...g.memberIds, ...g.standbyIds].filter(Boolean)).map(String);
  const users = await User.find({ _id: { $in: [...new Set(everyone)] }, isActive: true, role: { $in: ['brother', 'admin'] } }).select('role').lean();
  const roles = new Map(users.map((u) => [String(u._id), u.role]));
  const placed = new Set();
  return groups.map((g, index) => {
    const n = index + 1;
    const label = groupLabel(n);
    const memberIds = [...new Set(g.memberIds.map(String))];
    const standbyIds = [...new Set(g.standbyIds.map(String))].filter((id) => !memberIds.includes(id));
    memberIds.forEach((id) => {
      if (!committee.has(id) && roles.get(id) !== 'admin') throw httpError(400, `${label} members must be on this season's bid committee. Add others as standby.`);
    });
    [...memberIds, ...standbyIds].forEach((id) => {
      if (!roles.has(id)) throw httpError(400, `Everyone in ${label} must be an active brother or admin.`);
      if (placed.has(id)) throw httpError(400, 'Someone is in both groups.');
      placed.add(id);
    });
    const people = [...memberIds, ...standbyIds];
    if (n === 1 && !people.length) throw httpError(400, 'Add people to Bid Comm 1.');
    if (people.length && !g.leadId) throw httpError(400, `Pick a lead for ${label}.`);
    if (g.leadId && !people.includes(String(g.leadId))) throw httpError(400, `${label}'s lead has to be in ${label}.`);
    if (g.scribeId && !people.includes(String(g.scribeId))) throw httpError(400, `${label}'s scribe has to be in ${label}.`);
    const scribeId = g.scribeId && !same(g.scribeId, g.leadId) ? asId(g.scribeId) : null;
    return { n, room: g.room, leadId: g.leadId ? asId(g.leadId) : null, scribeId, memberIds: memberIds.map(asId), standbyIds: standbyIds.map(asId) };
  }).filter((g) => g.memberIds.length || g.standbyIds.length);
};

const saveNight = handle('Saving the night', async (req, res) => {
  const date = dateOf(req);
  const body = parse(meetingSchema, req.body);
  const season = await RushSeason.findById(req.season._id).lean();
  const groups = await cleanGroups(season, body.groups);
  const night = { date, stage: body.stage, groups, updatedBy: me(req), updatedAt: new Date() };
  const others = (season.bidcomNights || []).filter((n) => n.date !== date);
  if (others.length >= NIGHTS_MAX) throw httpError(409, `At most ${NIGHTS_MAX} bid committee nights.`);
  const saved = await RushSeason.findByIdAndUpdate(season._id, { $set: { bidcomNights: [...others, night].sort((a, b) => a.date.localeCompare(b.date)) } }, { new: true }).lean();
  forgetLive();
  await bumpRoom(season._id);
  res.status(200).json({ error: false, data: await nightsPayload(req, saved) });
});

const removeNight = handle('Removing the night', async (req, res) => {
  const date = dateOf(req);
  if (await RushQuickVote.exists({ seasonId: req.season._id, date, status: 'open' })) throw httpError(409, 'End the open votes for that night first.');
  const saved = await RushSeason.findByIdAndUpdate(req.season._id, { $pull: { bidcomNights: { date } } }, { new: true }).lean();
  forgetLive();
  await bumpRoom(req.season._id);
  res.status(200).json({ error: false, data: await nightsPayload(req, saved) });
});

module.exports = { room, markDiscussed, undoDiscussed, startVote, castVote, endVote, listNights, saveNight, removeNight, forgetRoom };
