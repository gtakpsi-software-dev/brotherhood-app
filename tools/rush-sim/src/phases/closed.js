const { must } = require('../http');
const { log } = require('../log');
const { chance, sample } = require('../fake');
const { runNight, retime } = require('./nights');

const WALK_INS = 3;

const runClosed = async (world, ctx) => {
  const admin = await world.admin();
  const nightId = await retime(world, 'closed');
  const season = await world.season();
  if (season.invitesPublishedAt?.closedNight && world.toggles.simPublishesInvites) {
    const res = must(await world.api(admin).post('/rush/bidcom/invites/closedNight/publish'), 'Republishing closed night invites');
    log.info(`Closed night moved, so its invites were republished (${res.data.updated} updated).`);
  }
  const attendance = (roster) => {
    const invited = roster.filter((r) => r.invites?.closedNight);
    if (!invited.length) log.warn('Nobody has a published closed night invite, so every arrival will show the "not invited" warning.');
    const coming = invited.filter((r) => !r.sim || chance(0.9));
    const walkIns = sample(roster.filter((r) => r.sim && !r.invites?.closedNight), WALK_INS);
    return [...coming, ...walkIns];
  };
  return runNight(world, ctx, 'closed', { attendance, retimed: nightId });
};

module.exports = { runClosed };
