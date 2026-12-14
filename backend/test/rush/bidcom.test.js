const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, savePhoto, RushSeason, RushComment, Rushee,
} = require('./helpers');

let app;
let season;
let admin;
let member;
let memberUser;
let brother;
let code;
let rusheeId;

const BLIND_KEYS = ['id', 'rushNumber', 'firstName', 'lastName', 'hasPhoto', 'major', 'classYear'];

const assertBlind = (row) => {
  BLIND_KEYS.forEach((key) => assert.equal(key in row, false, `${key} should be absent`));
  assert.match(row.code, /^R-\d{2,}$/);
};

const assertNoName = (body) => {
  const text = JSON.stringify(body);
  assert.equal(text.includes('Burdell'), false);
  assert.equal(text.includes(rusheeId), false);
};

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  memberUser = await makeUser('brother');
  season = await liveSeason({ bidCommittee: [memberUser.id] });
  const fileId = await savePhoto();
  await register(season._id, { firstName: 'George', lastName: 'Burdell', major: 'Industrial Design', classYear: 'Second', photo: { fileId, contentType: 'image/png' } });
  admin = as(app, await makeUser('admin'));
  member = as(app, memberUser);
  brother = as(app, await makeUser('brother'));
  rusheeId = (await brother.get('/rushees')).body.data[0].id;
  code = (await member.get('/bidcom/rushees')).body.data.rushees[0].code;
});

const routes = () => [
  (c) => c.get('/bidcom/rushees'),
  (c) => c.get(`/bidcom/rushees/${code}`),
  (c) => c.get(`/bidcom/reviews/${code}`),
  (c) => c.get('/bidcom/invites'),
  (c) => c.get('/sorting'),
  async (c) => c.patch(`/sorting/${code}`, { tags: [], version: (await c.get('/sorting')).body.data?.cards?.[0]?.version ?? 0 }),
];

const statuses = async (client) => {
  const out = [];
  for (const call of routes()) out.push((await call(client)).status);
  return out;
};

test('bid committee routes: members and admins in, other brothers and pledges out, 404 while rush is off', async () => {
  assert.deepEqual(await statuses(brother), [403, 403, 403, 403, 403, 403]);
  assert.deepEqual(await statuses(member), [200, 200, 200, 200, 200, 200]);
  assert.deepEqual(await statuses(admin), [200, 200, 200, 200, 200, 200]);

  const pledgeUser = await makeUser('pledge');
  await RushSeason.updateOne({ _id: season._id }, { $push: { bidCommittee: pledgeUser.id } });
  assert.deepEqual(await statuses(as(app, pledgeUser)), [403, 403, 403, 403, 403, 403]);

  await setRushAudience('admins');
  assert.deepEqual(await statuses(member), [404, 404, 404, 404, 404, 404]);
});

test('bid committee is per season: a member of another season gets nothing', async () => {
  await RushSeason.updateOne({ _id: season._id }, { $set: { bidCommittee: [] } });
  assert.equal((await member.get('/bidcom/rushees')).status, 403);
  assert.deepEqual((await member.get('/me')).body.data.permissions['rush.bidcom'], undefined);
});

const seedComments = async () => {
  const author = await makeUser('brother');
  await RushComment.create([
    { seasonId: season._id, rusheeId, authorId: author.id, nightId: 'night1', text: 'Strong in groups.', ratings: { whyAkpsi: 4, oneOnOne: 2 } },
    { seasonId: season._id, rusheeId, authorId: memberUser.id, nightId: 'night1', text: 'Quiet at first.', ratings: { whyAkpsi: 3, oneOnOne: null } },
    { seasonId: season._id, rusheeId, authorId: author.id, nightId: 'night2', text: 'Asked great questions.', ratings: { whyAkpsi: 5 } },
  ]);
  return author;
};

test('bid committee only sees comments from released nights; admins see everything', async () => {
  await seedComments();
  let list = (await member.get('/bidcom/rushees')).body.data;
  assert.deepEqual(list.rushees[0].counts, {});
  assert.equal((await member.get(`/bidcom/rushees/${code}`)).body.data.comments.length, 0);
  const all = (await admin.get(`/bidcom/rushees/${code}`)).body.data;
  assert.equal(all.comments.length, 3);

  assert.equal((await member.post(`/seasons/${season._id}/nights/night1/release`)).status, 403);
  const released = await admin.post(`/seasons/${season._id}/nights/night1/release`);
  assert.equal(released.status, 200);
  assert.ok(released.body.data.nights[0].releasedToBidcomAt);

  list = (await member.get('/bidcom/rushees')).body.data;
  assert.deepEqual(list.rushees[0].counts, { night1: 2 });
  assert.deepEqual(list.rushees[0].averages, { whyAkpsi: 3.5, oneOnOne: 2, group: null, professionalism: null });
  const detail = (await member.get(`/bidcom/rushees/${code}`)).body.data;
  assert.deepEqual(detail.comments.map((c) => c.nightId), ['night1', 'night1']);
  assert.match(detail.comments[0].author.name, /^Test Person/);
  assert.deepEqual(detail.nights.map((n) => [n.id, n.released, n.visible]), [['night1', true, true], ['night2', false, false]]);

  await admin.post(`/seasons/${season._id}/nights/night1/unrelease`);
  assert.equal((await member.get(`/bidcom/rushees/${code}`)).body.data.comments.length, 0);
  assert.equal((await admin.post(`/seasons/${season._id}/nights/nope/release`)).status, 404);
});

test('blind fields are absent from every bid committee and sorting response for non-admins', async () => {
  await seedComments();
  await admin.post(`/seasons/${season._id}/nights/night1/release`);
  const list = await member.get('/bidcom/rushees?names=1');
  assertBlind(list.body.data.rushees[0]);
  assertNoName(list.body);
  const detail = await member.get(`/bidcom/rushees/${code}?names=1`);
  assertBlind(detail.body.data.rushee);
  assertNoName(detail.body);
  assertNoName((await member.get(`/bidcom/reviews/${code}`)).body);
  const board = await member.get('/sorting?names=1');
  assertBlind(board.body.data.cards[0]);
  assertNoName(board.body);
  assert.equal((await member.get(`/bidcom/rushees/${code}/photo?names=1`)).status, 404);

  await admin.put(`/seasons/${season._id}`, { sorting: { brothersCanView: true } });
  const brotherBoard = await brother.get('/sorting');
  assert.equal(brotherBoard.status, 200);
  assertBlind(brotherBoard.body.data.cards[0]);
  assert.equal('notes' in brotherBoard.body.data.cards[0], false);
  assert.equal(brotherBoard.body.data.canEdit, false);
  assertNoName(brotherBoard.body);

  const adminBlind = (await admin.get('/bidcom/rushees')).body.data.rushees[0];
  assertBlind(adminBlind);
  const named = (await admin.get('/bidcom/rushees?names=1')).body.data;
  assert.equal(named.revealed, true);
  assert.equal(named.rushees[0].lastName, 'Burdell');
  assert.equal(named.rushees[0].id, rusheeId);
  assert.equal((await admin.get('/sorting?names=1')).body.data.cards[0].firstName, 'George');
  assert.equal((await admin.get(`/bidcom/rushees/${code}/photo?names=1`)).status, 200);

  await admin.put(`/seasons/${season._id}`, { blindFields: ['name'] });
  const partial = (await member.get('/bidcom/rushees')).body.data.rushees[0];
  assert.equal(partial.major, 'Industrial Design');
  assert.equal(partial.hasPhoto, true);
  ['firstName', 'lastName', 'id', 'rushNumber'].forEach((key) => assert.equal(key in partial, false));
  assert.equal((await member.get(`/bidcom/rushees/${code}/photo`)).status, 200);
  assert.equal((await admin.put(`/seasons/${season._id}`, { blindFields: ['ssn'] })).status, 400);
});

test('anon codes are stable, unique and not the rush numbers', async () => {
  for (let i = 0; i < 29; i += 1) await register(season._id);
  await admin.get('/rushees');
  const first = (await member.get('/bidcom/rushees')).body.data.rushees.map((r) => r.code);
  const again = (await member.get('/bidcom/rushees')).body.data.rushees.map((r) => r.code);
  assert.equal(first.length, 30);
  assert.equal(new Set(first).size, 30);
  assert.deepEqual(again, first);
  first.forEach((c) => assert.match(c, /^R-\d{2,3}$/));

  const rows = await Rushee.find({ seasonId: season._id }).lean();
  assert.equal(rows.every((r) => Number(r.anonCode.slice(2)) === r.rushNumber), false);
  const before = new Map(rows.map((r) => [String(r._id), r.anonCode]));

  await register(season._id);
  const after = (await member.get('/bidcom/rushees')).body.data.rushees;
  assert.equal(after.length, 31);
  const rowsAfter = await Rushee.find({ seasonId: season._id }).lean();
  rowsAfter.filter((r) => before.has(String(r._id))).forEach((r) => assert.equal(r.anonCode, before.get(String(r._id))));
});

test('copying a season keeps bid committee settings but not the committee or releases', async () => {
  const custom = {
    blindFields: ['name', 'photo'],
    bidcomSections: [{ key: 'overall', label: 'Overall', stage: 'open' }],
    sorting: { columns: [{ key: 'UNSORTED', label: 'New' }, { key: 'NO', label: 'No' }], tags: [{ key: 'legacy', label: 'Legacy', color: 'gold' }], brothersCanView: true },
  };
  const dropUsed = { sorting: { columns: [{ key: 'YES', label: 'Yes' }, { key: 'NO', label: 'No' }] } };
  const refused = await admin.put(`/seasons/${season._id}`, dropUsed);
  assert.equal(refused.status, 409);
  assert.match(refused.body.message, /Unsorted/);
  assert.equal((await admin.put(`/seasons/${season._id}`, custom)).status, 200);
  await admin.post(`/seasons/${season._id}/nights/night1/release`);
  const copy = (await admin.post('/seasons', { term: 'Fall', year: 2027, copyFrom: String(season._id) })).body.data;
  assert.deepEqual(copy.bidCommittee, []);
  assert.deepEqual(copy.blindFields, custom.blindFields);
  assert.deepEqual(copy.bidcomSections, custom.bidcomSections);
  assert.deepEqual(copy.sorting, custom.sorting);
  assert.ok(copy.nights.every((n) => n.releasedToBidcomAt === null));
});

test('placement voting is gone: its routes 404 and reviews carry no placement', async () => {
  for (const client of [member, admin]) {
    assert.equal((await client.put(`/bidcom/reviews/${code}/placement`, { column: 'IN_CLOUD' })).status, 404);
    assert.equal((await client.post(`/bidcom/reviews/${code}/placement/confirm`, { column: 'IN_CLOUD' })).status, 404);
  }
  const review = (await member.get(`/bidcom/reviews/${code}`)).body.data;
  assert.equal('placement' in review, false);
  const list = (await member.get('/bidcom/rushees')).body.data;
  assert.equal(list.rushees[0].status, 'none');
  assert.equal(list.stage.key, 'open');
  assert.equal('canConfirm' in (await admin.get(`/bidcom/rushees/${code}`)).body.data, false);
});
