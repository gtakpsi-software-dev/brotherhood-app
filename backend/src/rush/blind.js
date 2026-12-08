const { defaultBlindFields } = require('./defaults');

const blindOf = (season) => season?.blindFields ?? defaultBlindFields();

const revealFor = (req) => req.query.names === '1' && req.permissions.has('rush.bidcom.manage');

const presentBlind = (season, rushee, reg, { reveal = false } = {}) => {
  const hidden = new Set(reveal ? [] : blindOf(season));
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

module.exports = { blindOf, revealFor, presentBlind };
