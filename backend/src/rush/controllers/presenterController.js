const { handle } = require('../../controllers/alumniEditController');
const RushSeason = require('../models/RushSeason');
const RushBidcomReview = require('../models/RushBidcomReview');
const { latestNotes } = require('../sections');

const summary = handle('Loading the presenter view', async (req, res) => {
  const season = await RushSeason.findById(req.season._id).select('floorRusheeId bidcomSections releases').lean();
  const hidden = !season.releases?.bidcom;
  const review = season.floorRusheeId && !hidden ? await RushBidcomReview.findOne({ seasonId: season._id, rusheeId: season.floorRusheeId }).select('sections').lean() : null;
  const notes = review ? latestNotes(season, review) : { stage: null, sections: [] };
  res.status(200).json({ error: false, data: { floorId: season.floorRusheeId ? String(season.floorRusheeId) : null, hidden, ...notes } });
});

module.exports = { summary };
