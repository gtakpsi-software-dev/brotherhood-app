const { closedNightOf } = require('./nights');
const { sortingOf } = require('./board');

const INVITE_STAGES = ['pis', 'closedNight'];
const OUT_CLOUD = /\bout\b/i;

const same = (a, b) => (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);

const nightSnapshot = (night) =>
  night
    ? {
        name: night.name,
        startsAt: night.startsAt || null,
        endsAt: night.endsAt || null,
        location: night.location || '',
        details: night.details || '',
      }
    : null;

const desiredInvite = (stage, season, invited, now) => {
  if (!invited) return null;
  if (stage === 'pis') return { publishedAt: now };
  return { publishedAt: now, ...nightSnapshot(closedNightOf(season)) };
};

const inviteOutdated = (stage, current, desired) => {
  if (!current !== !desired) return true;
  if (!desired || stage === 'pis') return false;
  return (
    current.name !== desired.name ||
    (current.location || '') !== desired.location ||
    (current.details || '') !== desired.details ||
    !same(current.startsAt, desired.startsAt) ||
    !same(current.endsAt, desired.endsAt)
  );
};

const outColumn = (season) => {
  const columns = sortingOf(season).columns;
  return columns.find((c) => c.key === 'OUT_CLOUD') || columns.find((c) => OUT_CLOUD.test(c.label)) || null;
};

const markOf = (rushee, stage) => rushee?.invites?.[stage] || null;

const presentStage = (season, stage, rushee, published, names) => {
  const mark = markOf(rushee, stage);
  const invited = Boolean(mark?.invited);
  const current = published?.[stage] || null;
  return {
    invited,
    marked: Boolean(mark),
    reason: mark?.reason || '',
    by: mark?.by ? { id: String(mark.by), name: names.get(String(mark.by)) || 'A brother' } : null,
    at: mark?.at || null,
    published: Boolean(current),
    pending: inviteOutdated(stage, current, desiredInvite(stage, season, invited, null)),
  };
};

const presentInvites = (season, rushee, published, names) =>
  Object.fromEntries(INVITE_STAGES.map((stage) => [stage, presentStage(season, stage, rushee, published, names)]));

const markers = (rushees) =>
  rushees.flatMap((r) => INVITE_STAGES.map((stage) => markOf(r, stage)?.by).filter(Boolean));

module.exports = { INVITE_STAGES, nightSnapshot, desiredInvite, inviteOutdated, outColumn, presentInvites, markers };
