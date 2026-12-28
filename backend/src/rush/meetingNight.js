const ROLLOVER_MS = 6 * 60 * 60 * 1000;
const GROUPS = [1, 2];

const dateIn = (timezone, at) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: timezone || 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

const nightOf = (season, now = new Date()) => dateIn(season?.timezone, new Date(now.getTime() - ROLLOVER_MS));

const meetingOf = (season, date = nightOf(season)) => (season?.bidcomNights || []).find((n) => n.date === date) || null;

const same = (a, b) => String(a) === String(b);

const peopleOf = (group) => [...(group.leadId ? [group.leadId] : []), ...(group.memberIds || []), ...(group.standbyIds || [])].filter(
  (id, index, all) => all.findIndex((other) => same(other, id)) === index
);

const groupOf = (meeting, userId) => meeting?.groups?.find((g) => peopleOf(g).some((id) => same(id, userId))) || null;

const leads = (group, userId) => Boolean(group?.leadId) && same(group.leadId, userId);

const latestMeeting = (season) => {
  const date = nightOf(season);
  return (season?.bidcomNights || []).filter((n) => n.date <= date).reduce((last, n) => (!last || n.date > last.date ? n : last), null);
};

const scribes = (group, userId) => Boolean(group?.scribeId) && same(group.scribeId, userId);

const writesNotes = (season, userId) => Boolean(latestMeeting(season)?.groups?.some((g) => leads(g, userId) || scribes(g, userId)));

const standbyTonight = (season, userId) => Boolean(meetingOf(season)?.groups?.some((g) => (g.standbyIds || []).some((id) => same(id, userId))));

const groupLabel = (n) => `Bid Comm ${n}`;

module.exports = { GROUPS, nightOf, meetingOf, peopleOf, groupOf, leads, scribes, writesNotes, standbyTonight, groupLabel, same };
