const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, as, setRushAudience, RushSeason } = require('./helpers');
const { logout } = require('../../src/controllers/authController');

let app;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(reset);

test('signing out cuts off the live rush screens right away, not when a cache runs out', async () => {
  await setRushAudience('everyone');
  await RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027, status: 'live' });
  const user = await makeUser('brother');
  const poll = () => as(app, user, '/api/rush').get('/vote/state');
  assert.equal((await poll()).status, 200);
  const res = { status: () => res, json: () => res };
  await logout({ user: { id: user.id } }, res);
  assert.equal((await poll()).status, 401);
});
