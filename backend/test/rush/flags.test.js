const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, HOUR, RushSeason, RushComment, RushCommentFlag,
} = require('./helpers');

let app;
let season;
let admin;
let member;
let author;
let rusheeId;
let code;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  const memberUser = await makeUser('brother');
  season = await liveSeason({ bidCommittee: [memberUser.id] });
  await register(season._id, { firstName: 'George', lastName: 'Burdell' });
  admin = as(app, await makeUser('admin'));
  member = as(app, memberUser);
  author = as(app, await makeUser('brother'));
  rusheeId = (await author.get('/rushees')).body.data[0].id;
  code = (await member.get('/bidcom/rushees')).body.data.rushees[0].code;
});

const closeNight1 = () =>
  RushSeason.updateOne(
    { _id: season._id, 'nights.id': 'night1' },
    { $set: { 'nights.$.startsAt': new Date(Date.now() - 20 * HOUR), 'nights.$.endsAt': new Date(Date.now() - 17 * HOUR) } }
  );

const writeComment = async (client = author, text = 'Kind of fine.') => {
  const res = await client.post(`/rushees/${rusheeId}/comments`, { text, ratings: {} });
  assert.equal(res.status, 201, res.body.message);
  return res.body.data.id;
};

test('flag lifecycle: flag, author sees it, revises after the window closes, bid committee sees revised', async () => {
  const commentId = await writeComment();
  assert.equal((await member.post(`/bidcom/comments/${commentId}/flag`, { reason: 'vague' })).status, 404);
  await admin.post(`/seasons/${season._id}/nights/night1/release`);

  assert.equal((await member.post(`/bidcom/comments/${commentId}/flag`, { reason: 'boring' })).status, 400);
  assert.equal((await author.post(`/bidcom/comments/${commentId}/flag`, { reason: 'vague' })).status, 403);
  const flagged = await member.post(`/bidcom/comments/${commentId}/flag`, { reason: 'vague', note: 'Say what they talked about.' });
  assert.equal(flagged.status, 201, flagged.body.message);
  assert.equal(flagged.body.data.status, 'open');
  assert.equal((await member.post(`/bidcom/comments/${commentId}/flag`, { reason: 'other' })).status, 409);
  assert.equal((await member.post(`/bidcom/comments/${commentId}/flag`, { reason: 'other', note: 'x'.repeat(501) })).status, 400);

  const mine = await author.get('/me/flags');
  assert.equal(mine.status, 200);
  assert.equal(mine.body.data.length, 1);
  const [flag] = mine.body.data;
  assert.equal(flag.reason, 'vague');
  assert.equal(flag.note, 'Say what they talked about.');
  assert.equal(flag.comment.id, commentId);
  assert.equal(flag.rushee.firstName, 'George');
  assert.equal('flaggedBy' in flag, false);
  assert.deepEqual((await member.get('/me/flags')).body.data, []);

  await closeNight1();
  const page = (await author.get(`/rushees/${rusheeId}`)).body.data;
  assert.equal(page.comments[0].editable, true);
  assert.equal(page.comments[0].flag.reason, 'vague');
  assert.equal((await author.delete(`/comments/${commentId}`)).status, 403);

  const revised = await author.patch(`/comments/${commentId}`, { text: 'Talked about consulting and their robotics team.' });
  assert.equal(revised.status, 200, revised.body.message);
  assert.equal(revised.body.data.flag, undefined);
  assert.equal((await author.get('/me/flags')).body.data.length, 0);
  const detail = (await member.get(`/bidcom/rushees/${code}`)).body.data;
  assert.equal(detail.comments[0].text, 'Talked about consulting and their robotics team.');
  assert.equal(detail.comments[0].flags[0].status, 'revised');
  assert.ok(detail.comments[0].flags[0].resolvedAt);

  assert.equal((await author.patch(`/comments/${commentId}`, { text: 'One more edit.' })).status, 403);
});

test('dismissed flags stop the late edit; only dismissal is allowed', async () => {
  const commentId = await writeComment();
  await admin.post(`/seasons/${season._id}/nights/night1/release`);
  const { id } = (await member.post(`/bidcom/comments/${commentId}/flag`, { reason: 'inconsistent' })).body.data;
  assert.equal((await member.patch(`/bidcom/flags/${id}`, { status: 'open' })).status, 400);
  assert.equal((await author.patch(`/bidcom/flags/${id}`, { status: 'dismissed' })).status, 403);
  const dismissed = await member.patch(`/bidcom/flags/${id}`, { status: 'dismissed' });
  assert.equal(dismissed.status, 200);
  assert.equal(dismissed.body.data.status, 'dismissed');
  await closeNight1();
  assert.equal((await author.patch(`/comments/${commentId}`, { text: 'Too late now.' })).status, 403);
  assert.equal((await member.post(`/bidcom/comments/${commentId}/flag`, { reason: 'other' })).status, 201);
});

test('open flag counts show on the bid committee list', async () => {
  const commentId = await writeComment();
  await writeComment(as(app, await makeUser('brother')), 'Great energy.');
  await admin.post(`/seasons/${season._id}/nights/night1/release`);
  await member.post(`/bidcom/comments/${commentId}/flag`, { reason: 'vague' });
  assert.equal((await member.get('/bidcom/rushees')).body.data.rushees[0].openFlags, 1);
  await RushComment.deleteMany({ _id: commentId });
  assert.equal(await RushCommentFlag.countDocuments({ status: 'open' }), 1);
  assert.equal((await member.get('/bidcom/rushees')).body.data.rushees[0].openFlags, 0);
});
