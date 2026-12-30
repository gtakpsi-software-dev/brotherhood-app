const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, savePhoto, RushSeason, Rushee, RushBidcomReview } = require('./helpers');

let app;
let season;
let admin;
let brother;
let member;
let rushee;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  const people = { admin: await makeUser('admin'), brother: await makeUser('brother'), member: await makeUser('brother', { firstName: 'Mina' }) };
  season = await liveSeason({ commentVisibility: 'own', bidCommittee: [people.member.id] });
  await register(season._id, { firstName: 'Avery', lastName: 'Chen', photo: { fileId: await savePhoto(), contentType: 'image/png' } });
  [admin, brother, member] = [people.admin, people.brother, people.member].map((u) => as(app, u));
  await admin.get('/sorting');
  rushee = await Rushee.findOne({ seasonId: season._id }).lean();
  const posted = await member.post(`/rushees/${rushee._id}/comments`, { text: 'Great energy.', ratings: { ...ratings() } });
  assert.equal(posted.status, 201, posted.body.message);
  await RushBidcomReview.create({ seasonId: season._id, rusheeId: rushee._id, anonCode: rushee.anonCode, sections: { openWhyAkpsi: { value: 'Wants a community.', rev: 1 } }, quickResults: [{ voteId: rushee._id, date: '2027-01-01', stage: 'open', group: 1, kind: 'move', text: 'Move to In: 2–0' }] });
  await Rushee.updateOne({ _id: rushee._id }, { $set: { 'invites.pis': { invited: true, reason: 'Private reason.' } } });
});

const ratings = () => Object.fromEntries(season.rubric.categories.map((c) => [c.key, 4]));
const release = (body, client = admin) => client.put(`/seasons/${season._id}/releases`, body);
const profile = async (client = brother) => (await client.get(`/rushees/${rushee._id}`)).body.data;
const blind = async () => (await member.get('/bidcom/rushees')).body.data;

test('releasing rush comments shows every comment and score to every brother, and nothing from bid comm', async () => {
  const hidden = await profile();
  assert.deepEqual([hidden.comments, hidden.othersHidden, hidden.scores, hidden.bidcom], [[], true, null, null]);

  assert.equal((await release({ comments: true })).status, 200);
  const open = await profile();
  assert.deepEqual(open.comments.map((c) => [c.text, c.author.name.split(' ')[0]]), [['Great energy.', 'Mina']]);
  assert.deepEqual([open.othersHidden, open.visibility, open.scores.overall, open.bidcom], [false, 'all', 4, null]);

  const settings = (await admin.get(`/seasons/${season._id}`)).body.data;
  assert.equal(settings.commentVisibility, 'own');
  assert.ok(settings.releases.comments);

  await release({ comments: false });
  assert.deepEqual((await profile()).comments, []);
});

test('releasing bid comm notes shows only the written notes: no room votes, invite reasons or rush comments', async () => {
  await release({ bidcom: true });
  const data = await profile();
  assert.deepEqual(data.bidcom.map((g) => [g.stage.key, g.sections.map((s) => s.value)]), [['open', ['Wants a community.']]]);
  assert.deepEqual(data.comments, []);
  const raw = JSON.stringify(data);
  ['Private reason.', 'Move to In'].forEach((text) => assert.equal(raw.includes(text), false, text));
  await release({ bidcom: false });
  assert.equal((await profile()).bidcom, null);
});

test('showing names drops the blind fields for bid committee and the board, and hiding them brings the codes back', async () => {
  const room = (await member.get('/bidcom/room')).body.data.version;
  const board = (await member.get('/sorting')).body.data;
  assert.equal(board.cards[0].firstName, undefined);
  assert.equal((await member.get(`/bidcom/rushees/${rushee.anonCode}/photo`)).status, 404);
  assert.equal((await admin.get('/bidcom/rushees')).body.data.canReveal, true);

  await release({ names: true });
  assert.equal((await blind()).rushees[0].firstName, 'Avery');
  assert.equal((await member.get(`/bidcom/rushees/${rushee.anonCode}/photo`)).status, 200);
  assert.equal((await member.get(`/sorting?since=${board.version}`)).body.data.cards[0].lastName, 'Chen');
  assert.notEqual((await member.get('/bidcom/room')).body.data.version, room);
  assert.equal((await admin.get('/bidcom/rushees')).body.data.canReveal, false);
  assert.deepEqual((await admin.get(`/seasons/${season._id}`)).body.data.blindFields, [...season.blindFields]);

  await release({ names: false });
  assert.equal((await blind()).rushees[0].firstName, undefined);
});

test('only release holders can open things up, and the body is checked', async () => {
  for (const client of [brother, member]) assert.equal((await release({ comments: true }, client)).status, 403);
  assert.equal((await release({})).status, 400);
  assert.equal((await release({ everything: true })).status, 400);
  assert.equal((await release({ names: 'yes' })).status, 400);
  const saved = await RushSeason.findById(season._id).lean();
  assert.deepEqual([saved.releases.names, saved.releases.comments, saved.releases.bidcom], [null, null, null]);
});

test('a copied season starts with everything hidden', async () => {
  await release({ names: true, comments: true, bidcom: true });
  const copy = await admin.post('/seasons', { term: 'Fall', year: 2027, copyFrom: String(season._id) });
  assert.equal(copy.status, 201, copy.body.message);
  assert.deepEqual(copy.body.data.releases, { names: null, comments: null, bidcom: null });
});

test('bid committee reads comments and PIS notes with names and pronouns swapped out; the author, admins with names on and released names get the real words', async () => {
  const RushComment = require('../../src/rush/models/RushComment');
  const RushPisInterview = require('../../src/rush/models/RushPisInterview');
  const RushPisSheet = require('../../src/rush/models/RushPisSheet');
  const text = 'Avery is great, she asked about her options.';
  const swapped = `${rushee.anonCode} is great, they asked about their options.`;
  await RushComment.updateMany({}, { $set: { text } });
  await RushSeason.updateOne({ _id: season._id }, { $set: { 'nights.0.releasedToBidcomAt': new Date(), 'pis.questions': { fixed: [{ id: 'q1', text: 'Why AKPsi?', type: 'long', options: [] }], buckets: [], verdict: [{ id: 'v1', text: 'Bid?', type: 'long', options: [] }] } } });
  const by = await makeUser('brother');
  const interview = await RushPisInterview.create({ seasonId: season._id, rusheeId: rushee._id, slotId: rushee._id, startsAt: new Date(), endsAt: new Date(), interviewerIds: [by.id], status: 'completed' });
  await RushPisSheet.create({ seasonId: season._id, interviewId: interview._id, answers: { q1: { value: text, rev: 1 } }, verdicts: { [by.id]: { answers: { v1: 'Yes, he fits.' } } } });
  const { forgetLive } = require('./helpers');
  forgetLive();

  const page = async (client, names = '') => (await client.get(`/bidcom/rushees/${rushee.anonCode}${names}`)).body.data;
  const blindPage = await page(member);
  assert.deepEqual([blindPage.comments[0].text, blindPage.pis.questions[0].value, blindPage.cleaned], [swapped, swapped, true]);
  assert.equal(Object.values(blindPage.pis.verdicts[0].answers)[0], 'Yes, they fits.');
  assert.equal(/Avery|Chen|\bshe\b/.test(JSON.stringify(blindPage)), false);
  assert.equal((await page(admin)).comments[0].text, swapped);
  assert.equal((await page(admin, '?names=1')).comments[0].text, text);
  assert.equal((await member.get(`/rushees/${rushee._id}`)).body.data.comments[0].text, text);

  await RushSeason.updateOne({ _id: season._id }, { $set: { blindFields: ['pronouns'] } });
  forgetLive();
  assert.equal((await page(member)).comments[0].text, 'Avery is great, they asked about their options.');

  await release({ names: true });
  const open = await page(member);
  assert.deepEqual([open.comments[0].text, open.cleaned], [text, false]);
});
