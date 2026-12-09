const { handle } = require('../../controllers/alumniEditController');
const { parsePledgeClass } = require('../../utils/pledgeClass');
const { httpError, parse, closeConvert, closeMatch, closePurge } = require('../schemas');
const { bidList, checkEmails, conversionOf, convertBids, countAll, matchEmails, purgeSeason, fullCounts } = require('../close');

const NOT_FINALIZED = 'Save the bid outcomes after the reveal before creating pledge accounts.';
const NOT_CONVERTED = 'Create the pledge accounts first. For a test season with no pledges, skip that step.';

const preview = handle('Loading season close', async (req, res) => {
  const season = req.season;
  res.status(200).json({
    error: false,
    data: {
      seasonId: String(season._id),
      name: season.name,
      status: season.status,
      finalized: Boolean(season.votingFinalizedAt),
      closedAt: season.closedAt || null,
      purgedAt: season.purgedAt || null,
      bids: await bidList(season),
      counts: await countAll(season),
      converted: conversionOf(season),
      ...(season.purgedAt && { deleted: fullCounts(season.purged) }),
    },
  });
});

const convert = handle('Creating pledge accounts', async (req, res) => {
  const season = req.season;
  const body = parse(closeConvert, req.body);
  if (season.purgedAt) throw httpError(409, 'This season is already closed.');
  if (!season.votingFinalizedAt) throw httpError(409, NOT_FINALIZED);
  const pledgeClass = parsePledgeClass(body.pledgeClass);
  if (!pledgeClass) throw httpError(400, 'Pledge class should look like Spring 2027.');
  const bids = await bidList(season);
  const checked = checkEmails(bids, body.emails);
  if (checked.error) throw httpError(400, checked.error);
  if (!checked.emails.size) throw httpError(400, 'Add at least one personal email.');
  const result = await convertBids(season, pledgeClass, checked.emails, bids);
  res.status(200).json({
    error: false,
    data: {
      pledgeClass: `${pledgeClass.term} ${pledgeClass.year}`,
      created: result.created,
      skipped: result.skipped,
      converted: conversionOf(result.season),
    },
  });
});

const match = handle('Matching emails to bids', async (req, res) => {
  const body = parse(closeMatch, req.body);
  if (req.season.purgedAt) throw httpError(409, 'This season is already closed.');
  res.status(200).json({ error: false, data: matchEmails(body.text, await bidList(req.season)) });
});

const purge = handle('Deleting rush data', async (req, res) => {
  const season = req.season;
  const body = parse(closePurge, req.body);
  if (body.confirm !== season.name) throw httpError(400, 'Type the season name exactly to confirm.');
  if (!season.convertedAt && !body.skipConvert) throw httpError(409, NOT_CONVERTED);
  const result = await purgeSeason(season);
  res.status(200).json({
    error: false,
    data: {
      removed: result.removed,
      deleted: result.deleted,
      totals: result.totals,
      season: result.season && {
        id: String(result.season._id),
        name: result.season.name,
        term: result.season.term,
        year: result.season.year,
        status: result.season.status,
        closedAt: result.season.closedAt,
        convertedAt: result.season.convertedAt,
        purgedAt: result.season.purgedAt,
        converted: conversionOf(result.season),
      },
    },
  });
});

module.exports = { preview, convert, match, purge };
