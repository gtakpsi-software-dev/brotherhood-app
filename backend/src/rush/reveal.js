const RushBallot = require('./models/RushBallot');
const Rushee = require('./models/Rushee');
const { withRegistrations } = require('./roster');
const { BROTHER_FIELDS } = require('./present');
const { COLUMNS, inCloudMotion } = require('./voting');

const person = (entry, id) =>
  entry
    ? { id: String(entry.rushee._id), firstName: entry.registration.firstName || '', lastName: entry.registration.lastName || '', hasPhoto: Boolean(entry.registration.photo?.fileId) }
    : { id: String(id), firstName: 'Unknown', lastName: 'rushee', hasPhoto: false };

const detailed = (entry, id) => ({
  ...person(entry, id),
  pronouns: entry?.registration.pronouns || '',
  major: entry?.registration.major || '',
  classYear: entry?.registration.classYear || '',
});

const outcomeOf = (ballot) => (ballot.status === 'closed' && ballot.result ? Boolean(ballot.result.passed) : null);

const countedBallots = async (season) => {
  const ballots = await RushBallot.find({ seasonId: season._id, kind: { $in: ['bid', 'inCloud'] } }).select('-votes').sort({ closedAt: 1, createdAt: 1 }).lean();
  const latest = new Map();
  ballots.filter((b) => b.kind === 'bid' && b.status === 'closed').forEach((b) => latest.set(String(b.subject.rusheeId), b));
  const bids = [...latest.values()].sort((a, b) => new Date(a.closedAt) - new Date(b.closedAt));
  const group = ballots.find((b) => b.kind === 'inCloud') || null;
  const inCloudNow = group ? [] : await Rushee.find({ seasonId: season._id, 'sort.column': COLUMNS.IN }).sort({ rushNumber: 1, _id: 1 }).select('_id').lean();
  const groupIds = group ? group.subject.rusheeIds || [] : inCloudNow.map((r) => r._id);
  return { bids, group, groupIds };
};

const STEP_KINDS = { BID: 'bid', IN_CLOUD: 'inCloud', PLEDGE_CLASS: 'pledgeClass' };

const stepCount = ({ bids }) => bids.length + 2;

const stepKind = (counted, index) => {
  if (index < counted.bids.length) return STEP_KINDS.BID;
  return index === counted.bids.length ? STEP_KINDS.IN_CLOUD : STEP_KINDS.PLEDGE_CLASS;
};

const cursorOf = (season, counted) => {
  const last = stepCount(counted) - 1;
  return { step: Math.min(Math.max(0, season.reveal?.step || 0), last), shown: Boolean(season.reveal?.shown), total: last + 1 };
};

const inCloudSettled = ({ group, groupIds }) => (group ? group.status === 'closed' && Boolean(group.result) : !groupIds.length);

const bidListOf = (bids, groupPassed, members) =>
  [...bids.filter((r) => r.passed).map((r) => ({ ...r.rushee, via: 'bid' })), ...(groupPassed ? members.map((m) => ({ ...m, via: 'inCloud' })) : [])].filter(
    (entry, i, all) => all.findIndex((other) => other.id === entry.id) === i
  );

const loadReveal = async (season) => {
  const counted = await countedBallots(season);
  const { bids, group, groupIds } = counted;
  const people = await withRegistrations(season, [...bids.map((b) => b.subject.rusheeId), ...groupIds], BROTHER_FIELDS);
  const who = (id) => person(people.get(String(id)), id);
  const results = bids.map((b) => ({ ballotId: String(b._id), rushee: who(b.subject.rusheeId), closedAt: b.closedAt, passed: outcomeOf(b) }));
  const groupPassed = group ? outcomeOf(group) : null;
  const members = groupIds.map(who);
  return {
    startedAt: season.revealStartedAt,
    finalizedAt: season.votingFinalizedAt || null,
    cursor: cursorOf(season, counted),
    results,
    inCloud: {
      ballotId: group ? String(group._id) : null,
      status: group ? group.status : 'none',
      passed: groupPassed,
      rushees: members,
    },
    bids: bidListOf(results, groupPassed, members),
  };
};

const presentStep = async (season) => {
  if (!season.revealStartedAt) return null;
  const counted = await countedBallots(season);
  const { bids, group, groupIds } = counted;
  const { step, shown, total } = cursorOf(season, counted);
  const kind = stepKind(counted, step);
  const base = { step, total, kind, shown };
  if (kind === STEP_KINDS.BID) {
    const ballot = bids[step];
    const people = await withRegistrations(season, [ballot.subject.rusheeId], BROTHER_FIELDS);
    return { ...base, rushee: detailed(people.get(String(ballot.subject.rusheeId)), ballot.subject.rusheeId), ...(shown && { passed: outcomeOf(ballot) }) };
  }
  if (kind === STEP_KINDS.IN_CLOUD) {
    const people = await withRegistrations(season, groupIds, BROTHER_FIELDS);
    return {
      ...base,
      ballotId: group ? String(group._id) : null,
      status: group ? group.status : 'none',
      motionText: group?.motionText || inCloudMotion(groupIds.length).motionText,
      rushees: groupIds.map((id) => person(people.get(String(id)), id)),
      ...(shown && group && { passed: outcomeOf(group) }),
    };
  }
  if (!shown) return { ...base, title: season.name };
  const people = await withRegistrations(season, [...bids.map((b) => b.subject.rusheeId), ...groupIds], BROTHER_FIELDS);
  const who = (id) => person(people.get(String(id)), id);
  const results = bids.map((b) => ({ rushee: who(b.subject.rusheeId), passed: outcomeOf(b) }));
  return { ...base, title: season.name, rushees: bidListOf(results, group ? outcomeOf(group) : null, groupIds.map(who)) };
};

module.exports = { STEP_KINDS, countedBallots, stepKind, cursorOf, inCloudSettled, loadReveal, presentStep };
