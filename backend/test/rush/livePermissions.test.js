const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, RushComment } = require('./helpers');

let app;
let season;
let reg;
let rusheeId;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  season = await liveSeason();
  reg = await register(season._id);
  rusheeId = (await as(app, await makeUser('admin')).get('/rushees')).body.data[0].id;
});

const calls = () => ({
  live: (c) => c.get('/live'),
  roster: (c) => c.get('/rushees'),
  rushee: (c) => c.get(`/rushees/${rusheeId}`),
  photo: (c) => c.get(`/rushees/${rusheeId}/photo`),
  myComments: (c) => c.get('/me/comments'),
  comment: (c) => c.post(`/rushees/${rusheeId}/comments`, { text: 'Solid.', ratings: {} }),
  token: (c) => c.get(`/checkin/token/${reg.checkinToken}`),
  search: (c) => c.get('/checkin/search?q=sample'),
  tonight: (c) => c.get('/checkin/tonight'),
  checkin: (c) => c.post('/checkin', { rusheeId }),
});

const statuses = async (client) => {
  const out = {};
  for (const [name, call] of Object.entries(calls())) {
    out[name] = (await call(client)).status;
    if (name === 'comment' && out[name] === 201) await RushComment.deleteMany({});
  }
  return out;
};

const all = (status) => Object.fromEntries(Object.keys(calls()).map((name) => [name, status]));

test('everything is 404 for brothers and pledges while rush is admins-only', async () => {
  assert.deepEqual(await statuses(as(app, await makeUser('brother'))), all(404));
  assert.deepEqual(await statuses(as(app, await makeUser('pledge'))), all(404));
});

test('pledges get 403 everywhere once rush is on, even on the bid committee', async () => {
  await setRushAudience('everyone');
  const pledge = await makeUser('pledge');
  await season.updateOne({ $set: { bidCommittee: [pledge.id] } });
  assert.deepEqual(await statuses(as(app, pledge)), all(403));
});

test('every brother and admin can view, comment and check in', async () => {
  await setRushAudience('everyone');
  const expected = {
    live: 200, roster: 200, rushee: 200, photo: 404, myComments: 200, comment: 201,
    token: 200, search: 200, tonight: 200, checkin: 201,
  };
  assert.deepEqual(await statuses(as(app, await makeUser('brother'))), expected);
  assert.deepEqual(await statuses(as(app, await makeUser('admin'))), { ...expected, checkin: 200 });
});

test('a brother on leave can still comment', async () => {
  await setRushAudience('everyone');
  const onLeave = as(app, await makeUser('brother', { directory: { status: 'LoA' } }));
  assert.equal((await onLeave.post(`/rushees/${rusheeId}/comments`, { text: 'Back for rush.', ratings: {} })).status, 201);
});
