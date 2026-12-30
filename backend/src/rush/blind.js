const { defaultBlindFields } = require('./defaults');
const { cleanerFor } = require('./neutral');

const blindOf = (season) => season?.blindFields ?? defaultBlindFields();

const hiddenOf = (season) => (season?.releases?.names ? [] : blindOf(season));

const canReveal = (req) => req.permissions.has('rush.bidcom.manage') && !req.season.releases?.names;

const revealFor = (req) => req.query.names === '1' && req.permissions.has('rush.bidcom.manage');

const presentBlind = (season, rushee, reg, { reveal = false } = {}) => {
  const hidden = new Set(reveal ? [] : hiddenOf(season));
  return {
    code: rushee.anonCode,
    ...(reveal && { id: rushee._id, rushNumber: rushee.rushNumber ?? null }),
    ...(!hidden.has('name') && { firstName: reg.firstName || '', lastName: reg.lastName || '' }),
    ...(!hidden.has('photo') && { hasPhoto: Boolean(reg.photo?.fileId) }),
    ...(!hidden.has('pronouns') && { pronouns: reg.pronouns || '' }),
    ...(!hidden.has('major') && { major: reg.major || '' }),
    ...(!hidden.has('classYear') && { classYear: reg.classYear || '' }),
  };
};

const blindCleaner = (season, rushee, reg, { reveal = false } = {}) =>
  cleanerFor(new Set(reveal ? [] : hiddenOf(season)), { code: rushee.anonCode, firstName: reg.firstName, lastName: reg.lastName });

module.exports = { blindOf, hiddenOf, canReveal, revealFor, presentBlind, blindCleaner };
