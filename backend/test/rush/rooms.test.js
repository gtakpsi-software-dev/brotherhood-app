const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, RushSeason, Rushee, RushBidcomReview, RushQuickVote, RushAudit, forgetLive,
} = require('./helpers');
const { nightOf } = require('../../src/rush/meetingNight');

let app;
let season;
let date;
let people;
let admin;
let codes;

const named = (firstName) => makeUser('brother', { firstName });

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await setRushAudience('everyone');
  const [lead1, member1, member2, lead2, member3, outsider, standby] = await Promise.all(
    ['Lena', 'Milo', 'Nia', 'Omar', 'Pia', 'Quinn', 'Rae'].map(named)
  );
  people = { lead1, member1, member2, lead2, member3, outsider, standby };
  season = await liveSeason({ bidCommittee: [lead1.id, member1.id, member2.id, lead2.id, member3.id] });
  date = nightOf(season);
  for (let i = 0; i < 4; i += 1) await register(season._id);
  admin = as(app, await makeUser('admin'));
  const rows = (await admin.get('/bidcom/rushees')).body.data.rushees;
  codes = rows.map((r) => r.code);
});

const client = (key) => as(app, people[key]);

const setup = (extra = {}) =>
  admin.put(`/bidcom/nights/${date}`, {
    stage: 'open',
    groups: [
      { room: 'Room 101', leadId: people.lead1.id, memberIds: [people.lead1.id, people.member1.id, people.member2.id] },
      { room: 'Room 220', leadId: people.lead2.id, memberIds: [people.lead2.id, people.member3.id], standbyIds: [people.standby.id] },
    ],
    ...extra,
  });

const roomOf = async (key) => (await client(key).get('/bidcom/room')).body.data;

const place = async (columns) => {
  for (const [index, column] of columns.entries()) {
    await Rushee.updateOne({ seasonId: season._id, anonCode: codes[index] }, { $set: { 'sort.column': column, 'sort.rank': `m${index}` } });
  }
};

test('group setup checks members, leads and standby, and standby get bid committee only on their night', async () => {
  assert.equal((await client('standby').get('/bidcom/rushees')).status, 403);
  const bad = async (groups, message) => {
    const res = await admin.put(`/bidcom/nights/${date}`, { stage: 'open', groups });
    assert.equal(res.status, 400, res.body.message);
    assert.match(res.body.message, message);
  };
  await bad([{ leadId: people.lead1.id, memberIds: [people.lead1.id, people.outsider.id] }], /on this season's bid committee/);
  await bad([{ memberIds: [people.lead1.id] }], /Pick a lead for Bid Comm 1/);
  await bad([{ leadId: people.member1.id, memberIds: [people.lead1.id] }], /lead has to be in Bid Comm 1/);
  await bad([{ leadId: people.lead1.id, memberIds: [people.lead1.id] }, { leadId: people.lead1.id, memberIds: [people.lead1.id] }], /both groups/);
  await bad([{ leadId: null, memberIds: [] }], /Add people to Bid Comm 1/);

  const saved = await setup();
  assert.equal(saved.status, 200, saved.body.message);
  const night = saved.body.data.nights.find((n) => n.date === date);
  assert.equal(night.groups.length, 2);
  assert.equal(night.groups[1].room, 'Room 220');
  assert.deepEqual(night.groups[1].people.map((p) => [p.name.split(' ')[0], p.lead, p.standby]), [['Omar', true, false], ['Pia', false, false], ['Rae', false, true]]);

  forgetLive();
  assert.equal((await client('standby').get('/bidcom/rushees')).status, 200);
  const standbyRoom = await roomOf('standby');
  assert.equal(standbyRoom.myGroup, 2);
  assert.equal(standbyRoom.isLead, false);
  assert.equal((await client('outsider').get('/bidcom/room')).status, 403);

  await RushSeason.updateOne({ _id: season._id }, { $set: { 'bidcomNights.0.date': '2020-01-01' } });
  forgetLive();
  assert.equal((await client('standby').get('/bidcom/rushees')).status, 403);
  assert.equal((await client('member1').get('/bidcom/rushees')).status, 200);
});

test('each group gets the board order: Bid Comm 1 top down, Bid Comm 2 bottom up', async () => {
  await place(['OUT_CLOUD', 'IN_CLOUD', 'MID_CLOUD', 'IN_CLOUD']);
  const rows = (await client('member1').get('/bidcom/rushees')).body.data.rushees;
  const byIndex = [...rows].sort((a, b) => a.boardIndex - b.boardIndex).map((r) => r.code);
  assert.deepEqual(byIndex, [codes[1], codes[3], codes[2], codes[0]]);
  assert.deepEqual([...rows].sort((a, b) => b.boardIndex - a.boardIndex).map((r) => r.code), [codes[0], codes[2], codes[3], codes[1]]);
});

test('discussed tonight: leads mark their own group, the other room is refused, and undo stays with the lead', async () => {
  assert.equal((await client('lead1').post(`/bidcom/rushees/${codes[0]}/discussed`)).status, 409);
  await setup();
  assert.equal((await client('member1').post(`/bidcom/rushees/${codes[0]}/discussed`)).status, 403);
  assert.equal((await client('lead1').post(`/bidcom/rushees/${codes[0]}/discussed`, { group: 2 })).status, 403);

  const marked = await client('lead1').post(`/bidcom/rushees/${codes[0]}/discussed`);
  assert.equal(marked.status, 200, marked.body.message);
  assert.deepEqual(marked.body.data.discussed.map((d) => [d.code, d.group]), [[codes[0], 1]]);
  assert.equal((await client('lead1').post(`/bidcom/rushees/${codes[0]}/discussed`)).status, 200);

  const other = await client('lead2').post(`/bidcom/rushees/${codes[0]}/discussed`);
  assert.equal(other.status, 409);
  assert.match(other.body.message, /Bid Comm 1 already discussed/);
  assert.equal((await client('lead2').post('/bidcom/votes', { code: codes[0], kind: 'move' })).status, 409);

  const seen = await roomOf('member3');
  assert.equal(seen.discussed[0].groupLabel, 'Bid Comm 1');
  const row = (await client('member3').get('/bidcom/rushees')).body.data.rushees.find((r) => r.code === codes[0]);
  assert.equal(row.discussed.group, 1);

  assert.equal((await client('lead2').delete(`/bidcom/rushees/${codes[0]}/discussed`)).status, 403);
  assert.equal((await client('member1').delete(`/bidcom/rushees/${codes[0]}/discussed`)).status, 403);
  assert.equal((await client('lead1').delete(`/bidcom/rushees/${codes[0]}/discussed`)).status, 200);
  assert.deepEqual((await roomOf('lead1')).discussed, []);

  await client('lead2').post('/bidcom/votes', { code: codes[1], kind: 'custom', question: 'Keep talking?' });
  const busy = await client('lead1').post(`/bidcom/rushees/${codes[1]}/discussed`);
  assert.equal(busy.status, 409);
  assert.match(busy.body.message, /Bid Comm 2 is voting/);

  await client('lead1').post(`/bidcom/rushees/${codes[2]}/discussed`);
  await RushBidcomReview.updateOne({ anonCode: codes[2] }, { $set: { 'discussed.0.date': '2020-01-01' } });
  assert.equal((await client('lead1').delete(`/bidcom/rushees/${codes[2]}/discussed`)).status, 404);
});

test('a blind vote: one tap each, result when everyone present has voted, voter ids gone, only the group sees it', async () => {
  await setup();
  await place(['MID_CLOUD', 'IN_CLOUD', 'IN_CLOUD', 'OUT_CLOUD']);
  await Promise.all(['lead1', 'member1', 'member2', 'lead2', 'member3'].map(roomOf));

  assert.equal((await client('member1').post('/bidcom/votes', { code: codes[0], kind: 'move' })).status, 403);
  const started = await client('lead1').post('/bidcom/votes', { code: codes[0], kind: 'move' });
  assert.equal(started.status, 201, started.body.message);
  const vote = started.body.data.votes[0];
  assert.equal(vote.eligible, 3);
  assert.deepEqual(vote.choices.map((c) => c.label), ['In', 'Mid', 'Out']);
  assert.equal((await client('lead1').post('/bidcom/votes', { code: codes[1], kind: 'pisInvite' })).status, 409);

  assert.deepEqual((await roomOf('member3')).votes, []);
  assert.equal((await client('member3').post(`/bidcom/votes/${vote.id}/cast`, { choice: 'MID_CLOUD' })).status, 403);
  assert.equal((await client('outsider').post(`/bidcom/votes/${vote.id}/cast`, { choice: 'MID_CLOUD' })).status, 403);
  assert.equal((await client('member1').post(`/bidcom/votes/${vote.id}/cast`, { choice: 'NOPE' })).status, 400);

  const first = await client('member1').post(`/bidcom/votes/${vote.id}/cast`, { choice: 'OUT_CLOUD' });
  assert.equal(first.status, 200, first.body.message);
  assert.equal(first.body.data.votes[0].myVote, 'OUT_CLOUD');
  assert.equal(first.body.data.votes[0].votesIn, 1);
  assert.equal(first.body.data.votes[0].result, undefined);
  assert.equal((await client('member1').post(`/bidcom/votes/${vote.id}/cast`, { choice: 'MID_CLOUD' })).status, 409);
  const peek = (await roomOf('member2')).votes[0];
  assert.equal(peek.myVote, null);
  assert.equal(JSON.stringify(peek).includes(people.member1.id), false);

  await client('member2').post(`/bidcom/votes/${vote.id}/cast`, { choice: 'OUT_CLOUD' });
  const last = await client('lead1').post(`/bidcom/votes/${vote.id}/cast`, { choice: 'IN_CLOUD' });
  const closed = last.body.data.votes[0];
  assert.equal(closed.status, 'closed');
  assert.equal(closed.closedReason, 'allVoted');
  assert.equal(closed.result.text, 'Move to Out: 2–1');
  assert.equal(closed.result.outcome, 'OUT_CLOUD');
  assert.deepEqual(closed.card, { column: 'MID_CLOUD', version: 0 });
  assert.equal(closed.myVote, null);

  const stored = await RushQuickVote.findById(vote.id).lean();
  assert.deepEqual(stored.ballots, []);
  assert.deepEqual(stored.eligibleIds, []);
  const raw = JSON.stringify(stored);
  ['lead1', 'member1', 'member2'].forEach((key) => assert.equal(raw.includes(people[key].id), key === 'lead1', key));
  assert.equal(String(stored.startedBy), people.lead1.id);

  assert.equal((await roomOf('member2')).votes[0].result.text, 'Move to Out: 2–1');
  assert.deepEqual((await roomOf('member3')).votes, []);
  assert.deepEqual((await roomOf('standby')).votes, []);
  assert.equal((await admin.get('/bidcom/room')).body.data.votes.length, 1);

  const review = (await client('member3').get(`/bidcom/reviews/${codes[0]}`)).body.data;
  assert.deepEqual(review.quickResults.map((r) => [r.text, r.stage, r.date, r.group]), [['Move to Out: 2–1', 'open', date, 1]]);
  assert.equal((await Rushee.findOne({ anonCode: codes[0] }).lean()).sort.column, 'MID_CLOUD');

  const moved = await client('lead1').patch(`/sorting/${codes[0]}`, { column: closed.result.outcome, version: closed.card.version });
  assert.equal(moved.status, 200, moved.body.message);
  assert.equal((await client('lead1').patch(`/sorting/${codes[0]}`, { column: 'IN_CLOUD', version: closed.card.version })).status, 409);
});

test('leads end their own votes early; a vote with no presence counts the whole group', async () => {
  await setup();
  const started = await client('lead2').post('/bidcom/votes', { code: codes[1], kind: 'custom', question: 'Strong PIS answers?' });
  const vote = started.body.data.votes[0];
  assert.equal(vote.eligible, 3);
  await client('member3').post(`/bidcom/votes/${vote.id}/cast`, { choice: 'yes' });
  assert.equal((await client('lead1').post(`/bidcom/votes/${vote.id}/end`)).status, 403);
  assert.equal((await client('member3').post(`/bidcom/votes/${vote.id}/end`)).status, 403);
  const ended = await client('lead2').post(`/bidcom/votes/${vote.id}/end`);
  assert.equal(ended.status, 200, ended.body.message);
  assert.equal(ended.body.data.votes[0].result.text, 'Strong PIS answers? passed: 1–0');
  assert.equal(ended.body.data.votes[0].closedReason, 'ended');
  assert.equal((await client('lead2').post(`/bidcom/votes/${vote.id}/end`)).status, 409);
  assert.equal((await client('lead2').post(`/bidcom/votes/${vote.id}/cast`, { choice: 'no' })).status, 409);
  assert.deepEqual((await RushQuickVote.findById(vote.id).lean()).ballots, []);
});

test('an invite vote that passes pre-fills the invite mark without publishing; a failed one clears it', async () => {
  await setup();
  await Promise.all(['lead1', 'member1', 'member2'].map(roomOf));
  await Rushee.updateOne({ anonCode: codes[2] }, { $set: { 'invites.pis': { invited: false, reason: 'Great at Night 1.' } } });
  const pis = (await client('lead1').post('/bidcom/votes', { code: codes[2], kind: 'pisInvite' })).body.data.votes[0];
  await client('lead1').post(`/bidcom/votes/${pis.id}/cast`, { choice: 'yes' });
  await client('member1').post(`/bidcom/votes/${pis.id}/cast`, { choice: 'yes' });
  const done = await client('member2').post(`/bidcom/votes/${pis.id}/cast`, { choice: 'no' });
  assert.deepEqual(done.body.data.votes[0].result.prefilled, { stage: 'pis', invited: true });
  assert.equal(done.body.data.votes[0].result.text, 'PIS invite passed: 2–1');

  const review = (await client('member1').get(`/bidcom/reviews/${codes[2]}`)).body.data;
  assert.equal(review.invites.pis.invited, true);
  assert.equal(review.invites.pis.published, false);
  assert.equal(review.invites.pis.reason, 'Great at Night 1.');
  assert.match(review.invites.pis.by.name, /^Lena/);
  assert.equal(await RushAudit.countDocuments({ action: 'invite.vote', stage: 'pis' }), 1);
  const { intake } = require('../../src/rush/intake');
  assert.equal(await intake().Registration.collection.countDocuments({ invites: { $exists: true } }), 0);

  assert.equal((await client('lead1').put(`/bidcom/invites/pis/${codes[2]}`, { invited: false })).status, 200);
  assert.equal((await client('member1').get(`/bidcom/reviews/${codes[2]}`)).body.data.invites.pis.invited, false);

  const closed = (await client('lead1').post('/bidcom/votes', { code: codes[2], kind: 'closedInvite' })).body.data.votes[0];
  await client('lead1').post(`/bidcom/votes/${closed.id}/cast`, { choice: 'no' });
  await client('lead1').post(`/bidcom/votes/${closed.id}/end`);
  const after = (await Rushee.findOne({ anonCode: codes[2] }).lean()).invites.closedNight;
  assert.equal(after.invited, false);

  const empty = (await client('lead1').post('/bidcom/votes', { code: codes[3], kind: 'pisInvite' })).body.data.votes[0];
  await client('lead1').post(`/bidcom/votes/${empty.id}/end`);
  assert.equal((await Rushee.findOne({ anonCode: codes[3] }).lean()).invites?.pis, undefined);
});

test('older seasons keep their summary text: old sections stay editable and removed ones stay readable', async () => {
  await RushSeason.updateOne(
    { _id: season._id },
    { $set: { bidcomSections: [{ key: 'strengths', label: 'Strengths' }, { key: 'pis', label: 'PIS takeaways' }, { key: 'summary', label: 'Summary' }] } }
  );
  forgetLive();
  const member = client('member1');
  const blank = (await member.get(`/bidcom/reviews/${codes[0]}`)).body.data;
  assert.equal(blank.sections.some((s) => s.key === 'strengths'), false);
  assert.ok(blank.sections.some((s) => s.key === 'openWhyAkpsi' && s.stage === 'open'));
  assert.equal(blank.sections.find((s) => s.key === 'openPisInvite').invite, 'pis');

  await RushBidcomReview.updateOne(
    { anonCode: codes[0] },
    {
      $set: {
        'sections.strengths': { value: 'Great listener.', rev: 1 },
        'sections.pis': { value: 'Thoughtful answers.', rev: 1 },
        'sections.oldNotes': { value: 'From a removed section.', rev: 1 },
      },
      $inc: { rev: 1 },
    }
  );
  const kept = (await member.get(`/bidcom/reviews/${codes[0]}`)).body.data.sections;
  const find = (key) => kept.find((s) => s.key === key);
  assert.deepEqual([find('strengths').value, find('strengths').stage, find('strengths').label], ['Great listener.', 'open', 'Strengths']);
  assert.deepEqual([find('pis').value, find('pis').stage], ['Thoughtful answers.', 'pis']);
  assert.deepEqual([find('oldNotes').value, find('oldNotes').retired], ['From a removed section.', true]);

  assert.equal((await member.post(`/bidcom/reviews/${codes[0]}/lease/strengths`)).status, 200);
  assert.equal((await member.put(`/bidcom/reviews/${codes[0]}/sections/strengths`, { value: 'Great listener, asks follow-ups.', rev: 1 })).status, 200);
  assert.equal((await member.post(`/bidcom/reviews/${codes[0]}/lease/oldNotes`)).status, 404);
  assert.equal((await member.post(`/bidcom/reviews/${codes[0]}/lease/openPisInvite`)).status, 400);

  const settings = (await admin.get(`/seasons/${season._id}`)).body.data.bidcomSections;
  assert.ok(settings.some((s) => s.key === 'strengths' && s.stage === 'open'));
  const saved = await admin.put(`/seasons/${season._id}`, { bidcomSections: settings.filter((s) => s.key !== 'strengths') });
  assert.equal(saved.status, 200, saved.body.message);
  const after = (await member.get(`/bidcom/reviews/${codes[0]}`)).body.data.sections.find((s) => s.key === 'strengths');
  assert.deepEqual([after.value, after.retired], ['Great listener, asks follow-ups.', true]);

  const dupe = await admin.put(`/seasons/${season._id}`, {
    bidcomSections: [{ key: 'a', label: 'A', stage: 'open', invite: 'pis' }, { key: 'b', label: 'B', stage: 'pis', invite: 'pis' }],
  });
  assert.equal(dupe.status, 400);
});

test('the review picks tonight\'s stage, and the criteria card defaults and saves for chairs only', async () => {
  assert.equal((await client('member1').get(`/bidcom/reviews/${codes[0]}`)).body.data.currentStage, 'open');
  await setup({ stage: 'closed' });
  forgetLive();
  assert.equal((await client('member1').get(`/bidcom/reviews/${codes[0]}`)).body.data.currentStage, 'closed');

  const list = (await client('member1').get('/bidcom/rushees')).body.data;
  assert.deepEqual(list.criteria.map((c) => c.label), ['In cloud', 'Mid cloud', 'Out cloud', 'What we discuss']);
  assert.equal(list.canEditCriteria, false);
  const body = { criteria: [{ key: 'in', label: 'In cloud', points: ['Two PIS yes votes'] }] };
  assert.equal((await client('member1').put(`/seasons/${season._id}/bidcom-criteria`, body)).status, 403);
  const saved = await admin.put(`/seasons/${season._id}/bidcom-criteria`, body);
  assert.equal(saved.status, 200, saved.body.message);
  assert.deepEqual((await client('member1').get(`/bidcom/rushees/${codes[0]}`)).body.data.criteria, body.criteria);
});

test('the room polls cheaply until something changes', async () => {
  await setup();
  const first = await roomOf('member1');
  const same = (await client('member1').get(`/bidcom/room?since=${first.version}`)).body.data;
  assert.deepEqual(Object.keys(same).sort(), ['now', 'unchanged', 'version']);
  await client('lead1').post('/bidcom/votes', { code: codes[0], kind: 'move' });
  const changed = (await client('member1').get(`/bidcom/room?since=${first.version}`)).body.data;
  assert.equal(changed.votes.length, 1);
  assert.equal(changed.votes[0].canVote, true);
  assert.equal(changed.votes[0].canEnd, false);
  assert.equal((await roomOf('lead1')).votes[0].canEnd, true);
});
