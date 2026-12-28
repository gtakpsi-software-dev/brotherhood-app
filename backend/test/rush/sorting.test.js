const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, forgetLive } = require('./helpers');
const { nightOf } = require('../../src/rush/meetingNight');

let app;
let season;
let admin;
let member;
let brother;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  const memberUser = await makeUser('brother');
  season = await liveSeason({
    bidCommittee: [memberUser.id],
    bidcomNights: [{ date: nightOf(), stage: 'open', groups: [{ n: 1, leadId: memberUser.id, memberIds: [memberUser.id] }] }],
    sorting: { columns: undefined, tags: [{ key: 'legacy', label: 'Legacy', color: 'gold' }], brothersCanView: false },
  });
  for (let i = 0; i < 3; i += 1) await register(season._id);
  admin = as(app, await makeUser('admin'));
  member = as(app, memberUser);
  brother = as(app, await makeUser('brother'));
});

const boardOf = async (client = member) => (await client.get('/sorting')).body.data;
const column = (board, key) => board.cards.filter((c) => c.column === key).map((c) => c.code);

test('cards start unsorted, move between columns and reorder before another card', async () => {
  const board = await boardOf();
  assert.deepEqual(board.columns.map((c) => c.key), ['UNSORTED', 'IN_CLOUD', 'MID_CLOUD', 'OUT_CLOUD', 'VOTED_ON', 'INELIGIBLE']);
  assert.equal(board.canEdit, true);
  const [a, b, c] = column(board, 'UNSORTED');
  assert.ok(a && b && c);

  const moved = await member.patch(`/sorting/${a}`, { column: 'IN_CLOUD', version: 0 });
  assert.equal(moved.status, 200, moved.body.message);
  assert.equal(moved.body.data.card.version, 1);
  await member.patch(`/sorting/${b}`, { column: 'IN_CLOUD', beforeId: a, version: 0 });
  await member.patch(`/sorting/${c}`, { column: 'IN_CLOUD', beforeId: a, version: 0 });
  let now = await boardOf();
  assert.deepEqual(column(now, 'IN_CLOUD'), [b, c, a]);

  await member.patch(`/sorting/${b}`, { beforeId: null, version: 1 });
  now = await boardOf();
  assert.deepEqual(column(now, 'IN_CLOUD'), [c, a, b]);
  assert.match(now.cards.find((x) => x.code === b).movedBy.name, /^Test Person/);

  assert.equal((await member.patch(`/sorting/${a}`, { column: 'MID_CLOUD', beforeId: c, version: 1 })).status, 400);
  assert.equal((await member.patch(`/sorting/${a}`, { column: 'LIMBO', version: 1 })).status, 400);
  assert.equal((await member.patch(`/sorting/${a}`, { version: 1 })).status, 400);
  assert.equal((await member.patch('/sorting/R-9999', { column: 'IN_CLOUD', version: 0 })).status, 404);
});

test('two moves with the same version: exactly one wins', async () => {
  const [a] = column(await boardOf(), 'UNSORTED');
  const results = await Promise.all([
    member.patch(`/sorting/${a}`, { column: 'IN_CLOUD', version: 0 }),
    admin.patch(`/sorting/${a}`, { column: 'OUT_CLOUD', version: 0 }),
    member.patch(`/sorting/${a}`, { column: 'MID_CLOUD', version: 0 }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409]);
  const card = (await boardOf()).cards.find((x) => x.code === a);
  assert.equal(card.version, 1);
});

test('polling with since is cheap until the board changes', async () => {
  const first = await boardOf();
  const same = (await member.get(`/sorting?since=${first.version}`)).body.data;
  assert.equal(same.unchanged, true);
  assert.equal(same.cards, undefined);
  await member.patch(`/sorting/${first.cards[0].code}`, { tags: ['legacy'], notes: 'Knows three brothers.', version: 0 });
  const changed = (await member.get(`/sorting?since=${first.version}`)).body.data;
  assert.equal(changed.unchanged, undefined);
  const card = changed.cards.find((x) => x.code === first.cards[0].code);
  assert.deepEqual(card.tags, ['legacy']);
  assert.equal(card.notes, 'Knows three brothers.');
  assert.equal(card.movedBy, null);
});

test('tags must exist and notes are capped', async () => {
  const { code, version } = (await boardOf()).cards[0];
  assert.equal((await member.patch(`/sorting/${code}`, { tags: ['vip'], version })).status, 400);
  assert.equal((await member.patch(`/sorting/${code}`, { notes: 'x'.repeat(2001), version })).status, 400);
  assert.equal((await member.patch(`/sorting/${code}`, { version, extra: 1 })).status, 400);
});

test('brothers see a read-only board only when the setting is on', async () => {
  assert.equal((await brother.get('/sorting')).status, 403);
  await admin.put(`/seasons/${season._id}`, { sorting: { brothersCanView: true } });
  const board = await boardOf(brother);
  assert.equal(board.canEdit, false);
  assert.equal('notes' in board.cards[0], false);
  assert.equal((await brother.patch(`/sorting/${board.cards[0].code}`, { column: 'IN_CLOUD', version: 0 })).status, 403);
  assert.equal((await brother.get('/live')).body.data.permissions.includes('rush.sorting.view'), true);
  forgetLive();
});
