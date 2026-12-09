const RushSeason = require('./models/RushSeason');

const TTL_MS = 1000;

let cached = null;

const liveSeason = () => RushSeason.findOne({ status: 'live' }).lean();

const cachedLiveSeason = async () => {
  if (cached && cached.expires > Date.now()) return cached.season;
  const season = await liveSeason();
  cached = { season, expires: Date.now() + TTL_MS };
  return season;
};

const forgetLive = () => {
  cached = null;
};

const noteVersion = (seasonId, field, value) => {
  if (cached?.season && String(cached.season._id) === String(seasonId)) {
    cached = { ...cached, season: { ...cached.season, [field]: Math.max(value, cached.season[field] || 0) } };
  }
};

const noteBoardVersion = (seasonId, boardVersion) => noteVersion(seasonId, 'boardVersion', boardVersion);

const patchLive = (seasonId, fields) => {
  if (cached?.season && String(cached.season._id) === String(seasonId)) cached = { ...cached, season: { ...cached.season, ...fields } };
};

module.exports = { liveSeason, cachedLiveSeason, forgetLive, noteVersion, noteBoardVersion, patchLive };
