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
  const taken = await alice.post(`/bidcom/reviews/${code}/lease/openWhyAkpsi`);
  assert.equal(taken.status, 200);
  assert.equal(section(taken.body, 'openWhyAkpsi').holder.mine, true);

  const blocked = await bob.post(`/bidcom/reviews/${code}/lease/openWhyAkpsi`);
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.message, /^Alice .* is typing in Why AKPsi\.$/);
  assert.equal(section(blocked.body, 'openWhyAkpsi').holder.mine, false);
  assert.equal((await bob.put(`/bidcom/reviews/${code}/sections/openWhyAkpsi`, { value: 'Mine.', rev: 0 })).status, 409);
  assert.equal((await bob.post(`/bidcom/reviews/${code}/lease/openGroup`)).status, 200);

  const saved = await alice.put(`/bidcom/reviews/${code}/sections/openWhyAkpsi`, { value: 'Clear communicator.', rev: 0 });
  assert.equal(saved.status, 200, saved.body.message);
  assert.equal(section(saved.body, 'openWhyAkpsi').rev, 1);
  const stale = await alice.put(`/bidcom/reviews/${code}/sections/openWhyAkpsi`, { value: 'Overwrite.', rev: 0 });
  assert.equal(stale.status, 409);
  assert.equal(section(stale.body, 'openWhyAkpsi').value, 'Clear communicator.');

  const seen = (await bob.get(`/bidcom/reviews/${code}`)).body.data;
  assert.equal(section({ data: seen }, 'openWhyAkpsi').value, 'Clear communicator.');
  assert.match(section({ data: seen }, 'openWhyAkpsi').holder.name, /^Alice/);
  assert.match(section({ data: seen }, 'openWhyAkpsi').updatedBy.name, /^Alice/);

  assert.equal((await alice.put(`/bidcom/reviews/${code}/sections/openWhyAkpsi`, { value: 'x'.repeat(5001), rev: 1 })).status, 400);
  assert.equal((await alice.post(`/bidcom/reviews/${code}/lease/nope`)).status, 404);
  assert.equal((await alice.get('/bidcom/reviews/R-9999')).status, 404);
});

test('an expired lease lets someone else take over, and the old holder cannot save', async () => {
  await alice.post(`/bidcom/reviews/${code}/lease/openNeed`);
  await alice.put(`/bidcom/reviews/${code}/sections/openNeed`, { value: 'Draft.', rev: 0 });
  await RushBidcomReview.updateOne({ anonCode: code }, { $set: { 'leases.openNeed.until': new Date(Date.now() - 1000) } });
  const took = await bob.post(`/bidcom/reviews/${code}/lease/openNeed`);
  assert.equal(took.status, 200);
  assert.equal((await bob.put(`/bidcom/reviews/${code}/sections/openNeed`, { value: 'Draft, edited.', rev: 1 })).status, 200);
  const lost = await alice.put(`/bidcom/reviews/${code}/sections/openNeed`, { value: 'Mine.', rev: 1 });
  assert.equal(lost.status, 409);
  assert.match(lost.body.message, /^Bob .* is typing in What we need to see\.$/);
  await bob.delete(`/bidcom/reviews/${code}/lease/openNeed`);
  assert.equal(section((await alice.get(`/bidcom/reviews/${code}`)).body, 'openNeed').holder, null);
});

test('polling with since returns a cheap unchanged reply until something changes', async () => {
  const first = (await alice.get(`/bidcom/reviews/${code}`)).body.data;
  const same = (await alice.get(`/bidcom/reviews/${code}?since=${first.rev}`)).body.data;
  assert.deepEqual(Object.keys(same).sort(), ['now', 'rev', 'unchanged']);
  await bob.post(`/bidcom/reviews/${code}/lease/openNeed`);
  const changed = (await alice.get(`/bidcom/reviews/${code}?since=${first.rev}`)).body.data;
  assert.equal(changed.unchanged, undefined);
  assert.ok(changed.rev > first.rev);
  assert.equal((await alice.get(`/bidcom/reviews/${code}?since=abc`)).status, 400);
});

test('summary sections follow the season settings', async () => {
  await RushSeason.updateOne({ _id: season._id }, { $set: { bidcomSections: [{ key: 'overall', label: 'Overall', stage: 'open' }] } });
  const review = (await alice.get(`/bidcom/reviews/${code}`)).body.data;
  assert.deepEqual(review.sections.map((s) => s.key), ['overall']);
  assert.equal((await alice.post(`/bidcom/reviews/${code}/lease/openWhyAkpsi`)).status, 404);
  const status = async () => (await alice.get('/bidcom/rushees')).body.data.rushees[0].status;
  assert.equal(await status(), 'none');
  await alice.post(`/bidcom/reviews/${code}/lease/overall`);
  await alice.put(`/bidcom/reviews/${code}/sections/overall`, { value: 'Promising.', rev: 0 });
  assert.equal(await status(), 'inProgress');
});
