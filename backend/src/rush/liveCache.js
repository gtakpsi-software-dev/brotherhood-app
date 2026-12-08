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

const noteBoardVersion = (seasonId, boardVersion) => {
  if (cached?.season && String(cached.season._id) === String(seasonId)) {
    cached = { ...cached, season: { ...cached.season, boardVersion: Math.max(boardVersion, cached.season.boardVersion || 0) } };
  }
};

module.exports = { liveSeason, cachedLiveSeason, forgetLive, noteBoardVersion };
