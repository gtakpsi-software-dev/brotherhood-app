const { must } = require('../http');
const { log } = require('../log');
const { between, chance, clamp, gaussian } = require('../fake');

const NO_SHOW = 0.03;
const ABSTAIN = 0.05;
const CHANGE = 0.06;

const sigmoid = (x) => 1 / (1 + Math.exp(-x));

const yesOdds = async (world, ballot) => {
  if (ballot.kind === 'bid' && ballot.subject?.rusheeId) return sigmoid(((await world.qualityOf(ballot.subject.rusheeId)) - 0.5) * 7);
  if (ballot.kind === 'inCloud') return 0.88;
  if (ballot.kind === 'midterm') return 0.55;
  return 0.6;
};

const pickChoice = async (world, ballot) => {
  if (chance(ABSTAIN)) return 'abstain';
  return chance(await yesOdds(world, ballot)) ? 'yes' : 'no';
};

const delayMs = (maxSec) => clamp(Math.exp(1.1 + gaussian() * 0.55), 1, maxSec) * 1000;

const castLater = async (world, ctx, api, ballot, tally) => {
  await ctx.sleep(delayMs(world.params.voteDelayMaxSec));
  const choice = await pickChoice(world, ballot);
  const res = await api.post('/rush/vote', { ballotId: ballot.id, choice });
  if (!res.ok) return;
  tally.cast += 1;
  if (ballot.allowChange && chance(CHANGE)) {
    await ctx.sleep(between(2000, 6000));
    const other = choice === 'yes' ? 'no' : 'yes';
    const changed = await api.post('/rush/vote', { ballotId: ballot.id, choice: other });
    if (changed.ok) tally.changed += 1;
  }
};

const voterLoop = async (world, ctx, brother, tally) => {
  const api = world.api(brother);
  const seen = new Set();
  let version;
  while (!ctx.stopped()) {
    const res = await api.get(`/rush/vote/state${version !== undefined ? `?since=${version}` : ''}`);
    const data = res.ok ? res.data.data : null;
    if (data && !data.unchanged) {
      version = data.version;
      const ballot = data.ballot;
      if (ballot?.status === 'open' && data.canVote && !data.myVote && !seen.has(ballot.id)) {
        seen.add(ballot.id);
        if (chance(NO_SHOW)) tally.skipped += 1;
        else castLater(world, ctx, api, ballot, tally).catch(() => {});
      }
    }
    await ctx.sleep(res.ok ? between(1700, 2300) : 5000);
  }
};

const setHeadcount = async (world) => {
  const admin = await world.admin();
  const voters = (await world.brothers()).length;
  const headcount = voters + 1;
  must(await world.api(admin).put('/rush/vote/headcount', { headcount }), 'Setting the headcount');
  return `headcount set to ${headcount} (${voters} sim brothers plus you)`;
};

const votersService = async (world, ctx) => {
  const brothers = await world.brothers();
  const tally = { cast: 0, changed: 0, skipped: 0 };
  log.info(`${brothers.length} sim brothers are polling /vote/state every 2 s. Open a ballot from your admin tab and they will vote.`);
  const report = setInterval(() => ctx.progress(`${brothers.length} polling · ${tally.cast} votes, ${tally.changed} changed, ${tally.skipped} sat out`), 1000);
  try {
    await Promise.all(brothers.map((b) => voterLoop(world, ctx, b, tally).catch((e) => (e.stopped ? null : log.warn(`${b.firstName}: ${e.message}`)))));
  } finally {
    clearInterval(report);
  }
};

const nextCard = (queue) => {
  const by = Object.fromEntries(queue.columns.map((c) => [c.key, c.cards]));
  return (by.MID_CLOUD || [])[0] || (by.OUT_CLOUD || [])[0] || null;
};

const autoRun = async (world, ctx) => {
  const admin = await world.admin();
  const api = world.api(admin);
  let ran = 0;
  while (!ctx.stopped()) {
    if (!world.toggles.autoRunVote) {
      log.info('Auto-run is off, so the sim stopped running ballots.');
      break;
    }
    const state = must(await api.get('/rush/vote/state'), 'Loading the vote').data;
    if (state.revealStarted) break;
    if (state.ballot) {
      await ctx.sleep(3000);
      continue;
    }
    const card = nextCard(must(await api.get('/rush/vote/queue'), 'Loading the queue').data);
    if (!card) break;
    const created = await api.post('/rush/vote/ballots', { kind: 'bid', rusheeId: card.id });
    if (!created.ok) {
      log.warn(`Couldn't start a vote on ${card.firstName} ${card.lastName}: ${created.message}`);
      await ctx.sleep(3000);
      continue;
    }
    const ballotId = created.data.data.ballot.id;
    must(await api.post(`/rush/vote/ballots/${ballotId}/open`), 'Opening the vote');
    ctx.progress(`voting on ${card.firstName} ${card.lastName}`);
    try {
      await ctx.sleep(world.params.autoRunVoteSec * 1000);
    } finally {
      const closed = await api.post(`/rush/vote/ballots/${ballotId}/close`);
      if (closed.ok) ran += 1;
    }
    await ctx.sleep(2000);
  }
  return `ran ${ran} bid votes; reveal and finalize are yours`;
};

module.exports = { votersService, setHeadcount, autoRun, pickChoice };
