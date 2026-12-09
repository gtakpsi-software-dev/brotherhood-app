const { must } = require('../http');
const { log } = require('../log');
const { measure, warningsFor } = require('../stats');
const { between, chance } = require('../fake');
const { wave } = require('./registration');
const { pickChoice } = require('./vote');
const { committee } = require('./bidcom');

const measured = async (world, name, label, fn) => {
  const { result, failure, snapshot } = await measure(label, fn);
  const warnings = warningsFor(snapshot);
  world.notes.bursts = { ...(world.notes.bursts || {}), [name]: { label, summary: failure ? failure.message : result, snapshot, warnings, at: Date.now() } };
  warnings.forEach((w) => log.warn(`${label}: ${w}`));
  if (!warnings.length && snapshot.totals.count) log.ok(`${label}: p95 under 1 s and no 5xx.`);
  if (failure) throw failure;
  return result;
};

const voteBurst = (world, ctx) =>
  measured(world, 'vote', 'All brothers vote within 10 s', async () => {
    const admin = await world.admin();
    const api = world.api(admin);
    const state = must(await api.get('/rush/vote/state'), 'Loading the vote').data;
    let ballot = state.ballot;
    let created = false;
    if (ballot && ballot.status !== 'open') throw new Error('A motion is in discussion. Open or skip it first.');
    if (!ballot) {
      const made = must(await api.post('/rush/vote/ballots', { kind: 'custom', motionText: 'Load test: everyone vote now', discussionMinutes: 0 }), 'Creating a load-test ballot').data;
      ballot = made.ballot;
      must(await api.post(`/rush/vote/ballots/${ballot.id}/open`), 'Opening the load-test ballot');
      created = true;
    }
    const brothers = await world.brothers();
    let cast = 0;
    await Promise.all(
      brothers.map(async (b) => {
        await ctx.sleep(Math.random() * 10000);
        const client = world.api(b);
        await client.get('/rush/vote/state');
        const res = await client.post('/rush/vote', { ballotId: ballot.id, choice: await pickChoice(world, ballot) });
        if (res.ok) cast += 1;
      })
    );
    if (created) {
      await ctx.sleep(1500);
      must(await api.post(`/rush/vote/ballots/${ballot.id}/close`), 'Closing the load-test ballot');
    }
    return `${cast} of ${brothers.length} votes in${created ? ' on a custom load-test ballot (closed; not part of the reveal)' : ' on your open ballot'}`;
  });

const registerBurst = (world, ctx) =>
  measured(world, 'register', `${world.params.rushees} rushees register within 2 min`, () => wave(world, ctx, { count: world.params.rushees, windowSec: 120 }));

const homeBurst = (world, ctx) =>
  measured(world, 'home', 'Everyone opens the rush home at once', async () => {
    const roster = (await world.roster({ withRows: false })).filter((r) => r.sim);
    const brothers = await world.brothers();
    const tokens = await Promise.all(roster.map(async (r) => ({ r, token: await world.rusheeToken(r.email).catch(() => null) })));
    let ok = 0;
    let total = 0;
    const hit = async (res) => {
      total += 1;
      if ((await res).ok) ok += 1;
    };
    await Promise.all([
      ...tokens.filter((t) => t.token).map(async ({ r, token }) => {
        await ctx.sleep(Math.random() * 1000);
        const api = world.rushAs(r.email, token);
        await Promise.all([hit(api.get('/season')), hit(api.get('/me')), hit(api.get('/me/photo'))]);
      }),
      ...brothers.map(async (b) => {
        await ctx.sleep(Math.random() * 1000);
        const api = world.api(b);
        await Promise.all([hit(api.get('/rush/live')), hit(api.get('/rush/rushees')), hit(api.get('/rush/me'))]);
      }),
    ]);
    return `${ok} of ${total} requests ok from ${tokens.length} rushees and ${brothers.length} brothers`;
  });

const bidcomPollBurst = (world, ctx, { minutes = 5 } = {}) =>
  measured(world, 'bidcomPoll', `Bid committee polls for ${minutes} min`, async () => {
    const members = await committee(world);
    const until = Date.now() + minutes * 60 * 1000;
    let polls = 0;
    await Promise.all(
      members.map(async (m) => {
        const api = world.api(m);
        let version;
        await ctx.sleep(Math.random() * 1500);
        while (Date.now() < until && !ctx.stopped()) {
          const res = await api.get(`/rush/bidcom/room${version !== undefined ? `?since=${version}` : ''}`);
          polls += 1;
          if (res.ok && !res.data.data.unchanged) version = res.data.data.version;
          if (chance(0.03)) await api.get('/rush/bidcom/rushees');
          ctx.progress(`${polls} polls`);
          await ctx.sleep(between(1300, 1700));
        }
      })
    );
    return `${polls} room polls from ${members.length} members`;
  });

module.exports = { voteBurst, registerBurst, homeBurst, bidcomPollBurst };
