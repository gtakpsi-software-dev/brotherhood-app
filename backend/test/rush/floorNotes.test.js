const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, Rushee, RushBidcomReview, RushComment } = require('./helpers');

let app;
let season;
let admin;
let brother;
let pledge;
let authors;
let rushees;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  season = await liveSeason({ commentVisibility: 'afterOwn', releases: { comments: new Date(), bidcom: new Date() }, sorting: { columns: undefined, tags: [], brothersCanView: true } });
  for (let i = 0; i < 5; i += 1) await register(season._id);
  admin = as(app, await makeUser('admin'));
  brother = as(app, await makeUser('brother'));
  pledge = as(app, await makeUser('pledge'));
  authors = [await makeUser('brother', { firstName: 'Jordan', lastName: 'Reyes' }), await makeUser('brother', { firstName: 'Casey', lastName: 'Lin' })];
  await admin.get('/vote/queue');
  rushees = await Rushee.find({ seasonId: season._id }).sort({ rushNumber: 1 }).lean();
  await place([0, 1, 2], 'IN_CLOUD');
  await place([3], 'MID_CLOUD');
  await place([4], 'OUT_CLOUD');
  await RushComment.create([
    { seasonId: season._id, rusheeId: rushees[3]._id, authorId: authors[0].id, nightId: 'night1', text: 'Led the case discussion.', ratings: { whyAkpsi: 4, oneOnOne: 5 } },
    { seasonId: season._id, rusheeId: rushees[3]._id, authorId: authors[1].id, nightId: 'night2', text: 'Quiet but thoughtful.', ratings: { whyAkpsi: 3, oneOnOne: null } },
    { seasonId: season._id, rusheeId: rushees[4]._id, authorId: authors[1].id, nightId: 'night1', text: 'Left early.', ratings: { whyAkpsi: 1 } },
  ]);
});

const place = (indexes, column) => Rushee.updateMany({ _id: { $in: indexes.map((i) => rushees[i]._id) } }, { $set: { 'sort.column': column } });

const id = (index) => String(rushees[index]._id);

const notesOf = async (client = brother, query = '') => {
  const res = await client.get(`/vote/floor-notes${query}`);
  assert.equal(res.status, 200, res.body.message);
  return res.body.data;
};

const floor = async (index) => {
  const res = await admin.post('/vote/floor', { rusheeId: id(index) });
  assert.equal(res.status, 200, res.body.message);
};

const EMPTY = { floorId: null, bidcom: [], comments: [], scores: null };

const withoutStamp = ({ stamp, ...rest }) => rest;

test('notes cover only the rushee on the floor, with authors, nights, ratings and scores', async () => {
  await floor(3);
  const notes = await notesOf();
  assert.equal(notes.floorId, id(3));
  assert.match(notes.stamp, /^[a-f0-9]{16}$/);
  assert.deepEqual(
    notes.comments.map((c) => ({ author: c.author.name, nightId: c.nightId, text: c.text, ratings: c.ratings })),
    [
      { author: 'Jordan Reyes', nightId: 'night1', text: 'Led the case discussion.', ratings: { whyAkpsi: 4, oneOnOne: 5 } },
      { author: 'Casey Lin', nightId: 'night2', text: 'Quiet but thoughtful.', ratings: { whyAkpsi: 3, oneOnOne: null } },
    ]
  );
  assert.equal(notes.scores.comments, 2);
  assert.equal(notes.scores.overall, 4);
  assert.deepEqual(notes.scores, (await admin.get('/vote/state')).body.data.scores);
  assert.ok(notes.comments.every((c) => !('mine' in c) && !('editable' in c)));

  const ballot = (await admin.post('/vote/ballots', { kind: 'bid', rusheeId: id(3) })).body.data.ballot;
  assert.equal((await notesOf()).floorId, id(3));
  await admin.post(`/vote/ballots/${ballot.id}/open`);
  assert.equal((await notesOf()).comments.length, 2);
});

test('bid committee notes come latest stage first and leave out invite reasons', async () => {
  await Rushee.updateOne({ _id: rushees[3]._id }, { $set: { 'invites.pis': { invited: true, reason: 'Invite reason that stays private.' } } });
  await RushBidcomReview.create({
    seasonId: season._id,
    rusheeId: rushees[3]._id,
    anonCode: rushees[3].anonCode,
    sections: {
      openWhyAkpsi: { value: 'Knew the chapter history.', rev: 1 },
      openPisInvite: { value: 'Invite reason that stays private.', rev: 1 },
      openOther: { value: '   ', rev: 1 },
      pisDei: { value: 'Thoughtful answer on inclusion.', rev: 1 },
      pisClosedInvite: { value: 'Another invite reason.', rev: 1 },
    },
  });
  await floor(3);
  const notes = await notesOf();
  assert.deepEqual(notes.bidcom, [
    { stage: { key: 'pis', label: 'PIS' }, sections: [{ key: 'pisDei', label: 'DEI', value: 'Thoughtful answer on inclusion.' }] },
    { stage: { key: 'open', label: 'Open nights' }, sections: [{ key: 'openWhyAkpsi', label: 'Why AKPsi', value: 'Knew the chapter history.' }] },
  ]);
  assert.doesNotMatch(JSON.stringify(notes), /Invite reason|Another invite/);
  const present = (await admin.get('/vote/present')).body.data;
  assert.deepEqual({ stage: present.stage, sections: present.sections }, notes.bidcom[0]);
});

test('the vote screen shows comments exactly when the rushee page does', async () => {
  await floor(3);
  assert.equal((await notesOf()).comments.length, 2);
  assert.equal((await brother.get(`/rushees/${id(3)}`)).body.data.comments.length, 2);

  await admin.put(`/seasons/${season._id}/releases`, { comments: false });
  assert.equal((await notesOf()).comments, null);
  const hidden = (await brother.get(`/rushees/${id(3)}`)).body.data;
  assert.deepEqual([hidden.othersHidden, hidden.comments], [true, []]);

  await admin.post('/vote/skip');
  assert.deepEqual(withoutStamp(await notesOf()), EMPTY);
});

test('nothing when nobody is on the floor or during the In cloud ballot', async () => {
  assert.deepEqual(withoutStamp(await notesOf()), EMPTY);
  await floor(0);
  assert.equal((await notesOf()).floorId, id(0));
  const res = await admin.post('/vote/ballots', { kind: 'inCloud' });
  assert.equal(res.status, 201, res.body.message);
  assert.equal(res.body.data.floor.id, id(0));
  assert.deepEqual(withoutStamp(await notesOf()), EMPTY);
  await admin.post(`/vote/ballots/${res.body.data.ballot.id}/open`);
  assert.deepEqual(withoutStamp(await notesOf(admin)), EMPTY);
});

test('brothers and the projector only get what has been released; the runner always sees both, and a release shows up right away', async () => {
  const release = (body) => admin.put(`/seasons/${season._id}/releases`, body);
  await RushBidcomReview.create({ seasonId: season._id, rusheeId: rushees[3]._id, anonCode: rushees[3].anonCode, sections: { openWhyAkpsi: { value: 'Wants a community.', rev: 1 } } });
  assert.equal((await release({ comments: false, bidcom: false })).status, 200);
  await floor(3);
  const hidden = await notesOf();
  assert.deepEqual([hidden.floorId, hidden.bidcom, hidden.comments, hidden.scores], [id(3), null, null, null]);
  assert.equal(/community|case discussion/.test(JSON.stringify((await brother.get('/vote/state')).body)), false);
  const runner = await notesOf(admin);
  assert.deepEqual([runner.comments.length, runner.bidcom.length], [2, 1]);
  const screen = async () => (await admin.get('/vote/present')).body.data;
  assert.deepEqual([(await screen()).hidden, (await screen()).sections], [true, []]);
  assert.deepEqual((await admin.get('/vote/state')).body.data.released, { comments: false, bidcom: false });

  await release({ bidcom: true });
  const notes = await notesOf(brother, `?since=${hidden.stamp}`);
  assert.deepEqual([notes.bidcom[0].sections[0].value, notes.comments, notes.scores], ['Wants a community.', null, null]);
  assert.deepEqual([(await screen()).hidden, (await screen()).sections.length], [false, 1]);

  await release({ comments: true });
  assert.equal((await notesOf(brother, `?since=${notes.stamp}`)).comments.length, 2);
  await release({ comments: false, bidcom: false });
  assert.deepEqual((await notesOf()).comments, null);
});

test('pledges get 403', async () => {
  await floor(3);
  const res = await pledge.get('/vote/floor-notes');
  assert.equal(res.status, 403);
  assert.equal(res.body.data, undefined);
});

test('the cache holds per floor rushee and version and refreshes when either changes', async () => {
  await floor(3);
  const first = await notesOf();
  assert.equal(first.comments.length, 2);
  assert.deepEqual(await notesOf(brother, `?since=${first.stamp}`), { unchanged: true, stamp: first.stamp });

  await RushComment.create({ seasonId: season._id, rusheeId: rushees[3]._id, authorId: authors[0].id, nightId: 'night2', text: 'Followed up after.', ratings: { whyAkpsi: 5 } });
  assert.equal((await notesOf()).comments.length, 2);

  assert.equal((await admin.put('/vote/headcount', { headcount: 30 })).status, 200);
  const bumped = await notesOf(brother, `?since=${first.stamp}`);
  assert.equal(bumped.comments.length, 3);
  assert.notEqual(bumped.stamp, first.stamp);

  await admin.post('/vote/skip');
  await floor(4);
  const next = await notesOf();
  assert.equal(next.floorId, id(4));
  assert.deepEqual(next.comments.map((c) => c.text), ['Left early.']);
});

test('a malformed since is rejected', async () => {
  assert.equal((await brother.get('/vote/floor-notes?since=nope')).status, 400);
});
