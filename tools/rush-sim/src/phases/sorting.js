const { must } = require('../http');
const { pool } = require('../tasks');
const { chance, between, average } = require('../fake');
const { committee } = require('./bidcom');

const FIXED = ['VOTED_ON', 'INELIGIBLE'];
const LEAVE_FOR_OWNER = 0.12;

const band = (score) => (score >= 3.6 ? 'IN_CLOUD' : score >= 2.8 ? 'MID_CLOUD' : 'OUT_CLOUD');

const placeCards = async (world, ctx) => {
  const members = await committee(world);
  const api = world.api(members[0]);
  const board = must(await api.get('/rush/sorting'), 'Loading the sorting board').data;
  const list = must(await api.get('/rush/bidcom/rushees'), 'Loading scores').data.rushees;
  const scores = new Map(list.map((r) => [r.code, average(Object.values(r.averages || {}))]));
  const moves = [];
  let left = 0;
  let unscored = 0;
  board.cards.forEach((card) => {
    if (FIXED.includes(card.column)) return;
    const score = scores.get(card.code);
    if (score === null || score === undefined) {
      unscored += 1;
      return;
    }
    if (chance(LEAVE_FOR_OWNER)) {
      left += 1;
      return;
    }
    const target = band(score);
    if (target !== card.column) moves.push({ code: card.code, column: target, version: card.version });
  });
  let moved = 0;
  let i = 0;
  await pool(moves, Math.min(8, members.length), async (move) => {
    const member = members[i % members.length];
    i += 1;
    const memberApi = world.api(member);
    let res = await memberApi.patch(`/rush/sorting/${move.code}`, { column: move.column, version: move.version });
    if (res.status === 409) {
      const fresh = await memberApi.get('/rush/sorting');
      const card = fresh.ok ? fresh.data.data.cards.find((c) => c.code === move.code) : null;
      if (card) res = await memberApi.patch(`/rush/sorting/${move.code}`, { column: move.column, version: card.version });
    }
    if (res.ok) moved += 1;
    ctx.progress(`${moved} cards moved`);
    await ctx.sleep(between(100, 500));
  }, ctx);
  const counts = { IN_CLOUD: 0, MID_CLOUD: 0, OUT_CLOUD: 0 };
  moves.forEach((m) => (counts[m.column] += 1));
  return `${moved} cards moved (In ${counts.IN_CLOUD}, Mid ${counts.MID_CLOUD}, Out ${counts.OUT_CLOUD}); ${left} left where they were for you, ${unscored} with no scores`;
};

module.exports = { placeCards, band };
