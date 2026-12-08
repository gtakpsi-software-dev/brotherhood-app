const NIGHT_KINDS = ['open', 'closed', 'event'];
const CLOSED_NAME = /\bclosed\b/i;

const nightKind = (night) => {
  if (NIGHT_KINDS.includes(night?.kind)) return night.kind;
  if (typeof night?.isOpenNight === 'boolean') return night.isOpenNight ? 'open' : 'closed';
  return CLOSED_NAME.test(night?.name || '') ? 'closed' : 'open';
};

const isOpenNight = (night) => nightKind(night) === 'open';

const isRushNight = (night) => nightKind(night) !== 'event';

const rushNights = (season) => (season?.nights || []).filter(isRushNight);

const publicNights = (season) => (season?.nights || []).filter((n) => nightKind(n) !== 'closed');

const time = (value) => (value ? new Date(value).getTime() : Infinity);

const closedNightOf = (season) =>
  (season?.nights || []).filter((n) => nightKind(n) === 'closed').sort((a, b) => time(a.startsAt) - time(b.startsAt))[0] || null;

module.exports = { NIGHT_KINDS, nightKind, isOpenNight, isRushNight, rushNights, publicNights, closedNightOf };
