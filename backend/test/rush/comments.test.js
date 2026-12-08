const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, HOUR, RushSeason, RushComment } = require('./helpers');

let app;
let season;
let rusheeId;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  season = await liveSeason();
  await register(season._id, { firstName: 'George', lastName: 'Burdell' });
  const viewer = as(app, await makeUser('brother'));
  rusheeId = (await viewer.get('/rushees')).body.data[0].id;
});

const RATINGS = { whyAkpsi: 4, oneOnOne: 5, group: null, professionalism: 3 };
const comment = (client, body = {}) => client.post(`/rushees/${rusheeId}/comments`, { text: 'Great energy.', ratings: RATINGS, ...body });

const shiftNights = (offsetMs) =>
  RushSeason.updateOne(
    { _id: season._id },
    {
      $set: {
        nights: season.nights.map((n) => ({
          ...n.toObject(),
          startsAt: new Date(n.startsAt.getTime() + offsetMs),
          endsAt: new Date(n.endsAt.getTime() + offsetMs),
        })),
      },
    }
  );

test('a brother comments once per night, for the night whose window is open', async () => {
  const user = await makeUser('brother');
  const brother = as(app, user);
  const res = await comment(brother);
  assert.equal(res.status, 201, res.body.message);
  assert.equal(res.body.data.nightId, 'night1');
  assert.equal(res.body.data.author.id, user.id);
  assert.match(res.body.data.author.name, /^Test Person/);
  assert.deepEqual(res.body.data.ratings, RATINGS);
  assert.equal(res.body.data.editable, true);

  const again = await comment(brother, { text: 'Second try.' });
  assert.equal(again.status, 409);
  assert.match(again.body.message, /George/);

  const mine = await brother.get('/me/comments');
  assert.equal(mine.body.data.length, 1);
  assert.equal(mine.body.data[0].rushee.firstName, 'George');
  const [row] = (await brother.get('/rushees')).body.data;
  assert.deepEqual(row.myCommentNights, ['night1']);
});

test('comments are refused outside every comment window', async () => {
  await shiftNights(10 * HOUR);
  const res = await comment(as(app, await makeUser('brother')));
  assert.equal(res.status, 403);
  assert.equal(res.body.message, 'Comments are closed right now.');
});

test('the window stays open six hours after a night ends, and custom windows win', async () => {
  await shiftNights(-7 * HOUR);
  const brother = as(app, await makeUser('brother'));
  assert.equal((await comment(brother)).status, 201);

  await RushComment.deleteMany({});
  await RushSeason.updateOne(
    { _id: season._id, 'nights.id': 'night1' },
    { $set: { 'nights.$.commentClosesAt': new Date(Date.now() - 1000) } }
  );
  assert.equal((await comment(brother)).status, 403);
});

test('ratings follow the rubric', async () => {
  const brother = as(app, await makeUser('brother'));
  assert.equal((await comment(brother, { ratings: { ...RATINGS, whyAkpsi: 6 } })).status, 400);
  assert.equal((await comment(brother, { ratings: { ...RATINGS, whyAkpsi: 2.5 } })).status, 400);
  assert.equal((await comment(brother, { ratings: { ...RATINGS, charisma: 3 } })).status, 400);
  assert.equal((await comment(brother, { text: '   ' })).status, 400);
  assert.equal((await comment(brother, { text: 'x'.repeat(2001) })).status, 400);

  const partial = await comment(brother, { ratings: { whyAkpsi: 5 } });
  assert.equal(partial.status, 201);
  assert.deepEqual(partial.body.data.ratings, { whyAkpsi: 5, oneOnOne: null, group: null, professionalism: null });

  await RushComment.deleteMany({});
  await RushSeason.updateOne({ _id: season._id }, { $set: { 'rubric.allowNotSeen': false } });
  assert.equal((await comment(brother)).status, 400);
});

test('identity and night cannot be set from the body', async () => {
  const user = await makeUser('brother');
  const other = await makeUser('brother');
  const brother = as(app, user);
  assert.equal((await comment(brother, { authorId: other.id })).status, 400);
  assert.equal((await comment(brother, { nightId: 'night2' })).status, 400);
  assert.equal((await comment(brother, { seasonId: String(season._id) })).status, 400);
  const created = await comment(brother);
  assert.equal((await brother.patch(`/comments/${created.body.data.id}`, { authorId: other.id })).status, 400);
  assert.equal((await brother.patch(`/comments/${created.body.data.id}`, {})).status, 400);
  const saved = await RushComment.findById(created.body.data.id).lean();
  assert.equal(String(saved.authorId), user.id);
});

test('only the author edits or deletes, and only while the window is open', async () => {
  const author = as(app, await makeUser('brother'));
  const other = as(app, await makeUser('brother'));
  const admin = as(app, await makeUser('admin'));
  const { id } = (await comment(author)).body.data;

  assert.equal((await other.patch(`/comments/${id}`, { text: 'Hijacked.' })).status, 403);
  assert.equal((await admin.patch(`/comments/${id}`, { text: 'Hijacked.' })).status, 403);
  assert.equal((await other.delete(`/comments/${id}`)).status, 403);

  const edited = await author.patch(`/comments/${id}`, { text: 'Even better on second look.', ratings: { ...RATINGS, group: 4 } });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.data.text, 'Even better on second look.');
  assert.equal(edited.body.data.ratings.group, 4);
  assert.ok(edited.body.data.editedAt);

  await shiftNights(-10 * HOUR);
  assert.equal((await author.patch(`/comments/${id}`, { text: 'Too late.' })).status, 403);
  assert.equal((await author.delete(`/comments/${id}`)).status, 403);

  await shiftNights(0);
  assert.equal((await author.delete(`/comments/${id}`)).status, 200);
  assert.equal(await RushComment.countDocuments(), 0);
  assert.equal((await author.delete(`/comments/${id}`)).status, 404);
});

const visible = async (client) => (await client.get(`/rushees/${rusheeId}`)).body.data;

test('visibility own shows only my comments', async () => {
  await RushSeason.updateOne({ _id: season._id }, { $set: { commentVisibility: 'own' } });
  const me = as(app, await makeUser('brother'));
  const other = as(app, await makeUser('brother'));
  await comment(other, { text: 'Their take.' });
  let data = await visible(me);
  assert.equal(data.comments.length, 0);
  assert.equal(data.othersHidden, true);
  await comment(me, { text: 'My take.' });
  data = await visible(me);
  assert.deepEqual(data.comments.map((c) => c.text), ['My take.']);
  assert.equal(data.comments[0].mine, true);
});

test('visibility afterOwn shows everything once I have commented', async () => {
  await RushSeason.updateOne({ _id: season._id }, { $set: { commentVisibility: 'afterOwn' } });
  const me = as(app, await makeUser('brother'));
  const other = as(app, await makeUser('brother'));
  await comment(other, { text: 'Their take.' });
  assert.equal((await visible(me)).comments.length, 0);
  await comment(me, { text: 'My take.' });
  const data = await visible(me);
  assert.deepEqual(data.comments.map((c) => c.text), ['Their take.', 'My take.']);
  assert.equal(data.othersHidden, false);
  assert.equal(data.comments[0].editable, false);
  assert.match(data.comments[0].author.name, /^Test Person/);
});

test('visibility all shows everything to every brother', async () => {
  await RushSeason.updateOne({ _id: season._id }, { $set: { commentVisibility: 'all' } });
  const me = as(app, await makeUser('brother'));
  await comment(as(app, await makeUser('brother')), { text: 'Their take.' });
  assert.deepEqual((await visible(me)).comments.map((c) => c.text), ['Their take.']);
});
