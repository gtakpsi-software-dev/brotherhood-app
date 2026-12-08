const { defaultRubric } = require('./defaults');
const { isRushNight } = require('./nights');

const MINUTE_MS = 60 * 1000;
const COMMENT_GRACE_MS = 6 * 60 * MINUTE_MS;
const CHECKIN_LEAD_MS = 30 * MINUTE_MS;

const time = (value) => (value ? new Date(value).getTime() : null);

const commentWindow = (night) => {
  const opens = time(night.commentOpensAt) ?? time(night.startsAt);
  const closes = time(night.commentClosesAt) ?? (night.endsAt ? time(night.endsAt) + COMMENT_GRACE_MS : null);
  return { opensAt: opens === null ? null : new Date(opens), closesAt: closes === null ? null : new Date(closes) };
};

const checkinWindow = (night) => ({
  opensAt: night.startsAt ? new Date(time(night.startsAt) - CHECKIN_LEAD_MS) : null,
  closesAt: night.endsAt ? new Date(night.endsAt) : null,
});

const contains = ({ opensAt, closesAt }, now) => Boolean(opensAt && closesAt) && opensAt <= now && now < closesAt;

const latestWhere = (season, test, now) =>
  (season?.nights || [])
    .filter((night) => isRushNight(night) && test(night, now))
    .sort((a, b) => time(b.startsAt) - time(a.startsAt))[0] || null;

const commentNight = (season, now = new Date()) => latestWhere(season, (n, at) => contains(commentWindow(n), at), now);

const checkinNight = (season, now = new Date()) => latestWhere(season, (n, at) => contains(checkinWindow(n), at), now);

const commentsOpen = (season, nightId, now = new Date()) => {
  const night = (season.nights || []).find((n) => n.id === nightId);
  return Boolean(night && isRushNight(night) && contains(commentWindow(night), now));
};

const rubricOf = (season) => (season?.rubric?.categories?.length ? season.rubric : defaultRubric());

const visibilityOf = (season) => season?.commentVisibility || 'own';

module.exports = { commentWindow, checkinWindow, commentNight, checkinNight, commentsOpen, rubricOf, visibilityOf, COMMENT_GRACE_MS, CHECKIN_LEAD_MS };
