const { loadSeason } = require('../utils/season');
const { seasonView } = require('../utils/view');

const createSeasonController = ({ config }) => {
  let cached = { at: 0, season: null };

  const getSeason = async (req, res) => {
    const now = Date.now();
    if (now - cached.at >= config.seasonCacheMs) cached = { at: now, season: seasonView(await loadSeason()) };
    res.set('Cache-Control', `public, max-age=${Math.floor(config.seasonCacheMs / 1000)}`);
    res.json({ season: cached.season, emailDomains: config.emailDomains, now: new Date(now).toISOString() });
  };

  return { getSeason };
};

module.exports = { createSeasonController };
