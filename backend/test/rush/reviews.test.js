const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, RushSeason, RushBidcomReview,
} = require('./helpers');

let app;
let season;
let admin;
let alice;
let bob;
let code;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  const a = await makeUser('brother', { firstName: 'Alice' });
  const b = await makeUser('brother', { firstName: 'Bob' });
  season = await liveSeason({ bidCommittee: [a.id, b.id] });
  await register(season._id);
  admin = as(app, await makeUser('admin'));
  alice = as(app, a);
  bob = as(app, b);
  code = (await alice.get('/bidcom/rushees')).body.data.rushees[0].code;
});

const section = (body, key) => body.data.sections.find((s) => s.key === key);

test('one lease per section: holder saves, others wait, stale revs are refused', async () => {
  const taken = await alice.post(`/bidcom/reviews/${code}/lease/strengths`);
  assert.equal(taken.status, 200);
  assert.equal(section(taken.body, 'strengths').holder.mine, true);

  const blocked = await bob.post(`/bidcom/reviews/${code}/lease/strengths`);
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.message, /^Alice .* is typing in Strengths\.$/);
  assert.equal(section(blocked.body, 'strengths').holder.mine, false);
  assert.equal((await bob.put(`/bidcom/reviews/${code}/sections/strengths`, { value: 'Mine.', rev: 0 })).status, 409);
  assert.equal((await bob.post(`/bidcom/reviews/${code}/lease/concerns`)).status, 200);

  const saved = await alice.put(`/bidcom/reviews/${code}/sections/strengths`, { value: 'Clear communicator.', rev: 0 });
  assert.equal(saved.status, 200, saved.body.message);
  assert.equal(section(saved.body, 'strengths').rev, 1);
  const stale = await alice.put(`/bidcom/reviews/${code}/sections/strengths`, { value: 'Overwrite.', rev: 0 });
  assert.equal(stale.status, 409);
  assert.equal(section(stale.body, 'strengths').value, 'Clear communicator.');

  const seen = (await bob.get(`/bidcom/reviews/${code}`)).body.data;
  assert.equal(section({ data: seen }, 'strengths').value, 'Clear communicator.');
  assert.match(section({ data: seen }, 'strengths').holder.name, /^Alice/);
  assert.match(section({ data: seen }, 'strengths').updatedBy.name, /^Alice/);

  assert.equal((await alice.put(`/bidcom/reviews/${code}/sections/strengths`, { value: 'x'.repeat(5001), rev: 1 })).status, 400);
  assert.equal((await alice.post(`/bidcom/reviews/${code}/lease/nope`)).status, 404);
  assert.equal((await alice.get('/bidcom/reviews/R-9999')).status, 404);
});

test('an expired lease lets someone else take over, and the old holder cannot save', async () => {
  await alice.post(`/bidcom/reviews/${code}/lease/summary`);
  await alice.put(`/bidcom/reviews/${code}/sections/summary`, { value: 'Draft.', rev: 0 });
  await RushBidcomReview.updateOne({ anonCode: code }, { $set: { 'leases.summary.until': new Date(Date.now() - 1000) } });
  const took = await bob.post(`/bidcom/reviews/${code}/lease/summary`);
  assert.equal(took.status, 200);
  assert.equal((await bob.put(`/bidcom/reviews/${code}/sections/summary`, { value: 'Draft, edited.', rev: 1 })).status, 200);
  const lost = await alice.put(`/bidcom/reviews/${code}/sections/summary`, { value: 'Mine.', rev: 1 });
  assert.equal(lost.status, 409);
  assert.match(lost.body.message, /^Bob .* is typing in Summary\.$/);
  await bob.delete(`/bidcom/reviews/${code}/lease/summary`);
  assert.equal(section((await alice.get(`/bidcom/reviews/${code}`)).body, 'summary').holder, null);
});

test('polling with since returns a cheap unchanged reply until something changes', async () => {
  const first = (await alice.get(`/bidcom/reviews/${code}`)).body.data;
  const same = (await alice.get(`/bidcom/reviews/${code}?since=${first.rev}`)).body.data;
  assert.deepEqual(Object.keys(same).sort(), ['now', 'rev', 'unchanged']);
  await bob.put(`/bidcom/reviews/${code}/placement`, { column: 'IN_CLOUD' });
  const changed = (await alice.get(`/bidcom/reviews/${code}?since=${first.rev}`)).body.data;
  assert.equal(changed.unchanged, undefined);
  assert.equal(changed.placement.tally.IN_CLOUD, 1);
  assert.equal((await alice.get(`/bidcom/reviews/${code}?since=abc`)).status, 400);
});

test('placement votes tally, and an admin confirm moves the board card', async () => {
  assert.equal((await alice.put(`/bidcom/reviews/${code}/placement`, { column: 'IN_CLOUD' })).status, 200);
  await bob.put(`/bidcom/reviews/${code}/placement`, { column: 'MID_CLOUD' });
  assert.equal((await bob.put(`/bidcom/reviews/${code}/placement`, { column: 'SPACE' })).status, 400);
  const review = (await alice.get(`/bidcom/reviews/${code}`)).body.data;
  assert.equal(review.placement.tally.IN_CLOUD, 1);
  assert.equal(review.placement.tally.MID_CLOUD, 1);
  assert.equal(review.placement.mine, 'IN_CLOUD');

  assert.equal((await alice.post(`/bidcom/reviews/${code}/placement/confirm`, { column: 'MID_CLOUD' })).status, 403);
  const before = (await alice.get('/sorting')).body.data;
  assert.equal(before.cards[0].column, 'UNSORTED');
  const confirmed = await admin.post(`/bidcom/reviews/${code}/placement/confirm`, { column: 'MID_CLOUD' });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.data.placement.placedColumn, 'MID_CLOUD');

  const board = (await alice.get(`/sorting?since=${before.version}`)).body.data;
  assert.ok(board.version > before.version);
  assert.equal(board.cards[0].column, 'MID_CLOUD');
  assert.ok(board.cards[0].movedBy);
  const row = (await alice.get('/bidcom/rushees')).body.data.rushees[0];
  assert.equal(row.status, 'placed');
  assert.equal(row.column, 'MID_CLOUD');

  await alice.put(`/bidcom/reviews/${code}/placement`, { column: null });
  assert.equal((await alice.get(`/bidcom/reviews/${code}`)).body.data.placement.mine, null);
});

test('summary sections follow the season settings', async () => {
  await RushSeason.updateOne({ _id: season._id }, { $set: { bidcomSections: [{ key: 'overall', label: 'Overall' }] } });
  const review = (await alice.get(`/bidcom/reviews/${code}`)).body.data;
  assert.deepEqual(review.sections.map((s) => s.key), ['overall']);
  assert.equal((await alice.post(`/bidcom/reviews/${code}/lease/strengths`)).status, 404);
  const status = async () => (await alice.get('/bidcom/rushees')).body.data.rushees[0].status;
  assert.equal(await status(), 'none');
  await alice.post(`/bidcom/reviews/${code}/lease/overall`);
  await alice.put(`/bidcom/reviews/${code}/sections/overall`, { value: 'Promising.', rev: 0 });
  assert.equal(await status(), 'inProgress');
});
