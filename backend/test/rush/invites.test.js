const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, setRushAudience, as, register, intake, forgetLive, HOUR, RushSeason, Rushee } = require('./helpers');
const { nightOf } = require('../../src/rush/meetingNight');
const RushAudit = require('../../src/rush/models/RushAudit');
const RushPisInterview = require('../../src/rush/models/RushPisInterview');
const RushPisSheet = require('../../src/rush/models/RushPisSheet');
const RushPisAvailability = require('../../src/rush/models/RushPisAvailability');

let app;
let season;
let admin;
let member;
let reader;
let brother;
let pledge;
let regs;

const nights = (now) => [
  { id: 'night1', name: 'Night 1', kind: 'open', startsAt: new Date(now - HOUR), endsAt: new Date(now + 2 * HOUR), location: 'Student Center' },
  { id: 'event1', name: 'Cookie decorating', kind: 'event', startsAt: new Date(now - 30 * 60 * 1000), endsAt: new Date(now + HOUR), location: 'Skiles walkway' },
  { id: 'closed1', name: 'Final evening', kind: 'closed', startsAt: new Date(now + 72 * HOUR), endsAt: new Date(now + 75 * HOUR), location: 'Scheller atrium', details: 'Business professional' },
];

before(async () => {
  app = await start();
  await Promise.all([RushAudit.init(), RushPisInterview.init(), RushPisSheet.init(), RushPisAvailability.init()]);
});
after(stop);

beforeEach(async () => {
  await reset();
  await Promise.all([RushAudit.deleteMany({}), RushPisInterview.deleteMany({}), RushPisSheet.deleteMany({}), RushPisAvailability.deleteMany({})]);
  await setRushAudience('everyone');
  const memberUser = await makeUser('brother');
  const readerUser = await makeUser('brother');
  const pledgeUser = await makeUser('pledge');
  const now = Date.now();
  season = await RushSeason.create({
    name: 'Spring 2027',
    term: 'Spring',
    year: 2027,
    status: 'live',
    registrationOpensAt: new Date(now - 48 * HOUR),
    registrationClosesAt: new Date(now + 48 * HOUR),
    nights: nights(now),
    bidCommittee: [memberUser.id, readerUser.id, pledgeUser.id],
    bidcomNights: [{ date: nightOf(null, new Date(now - 24 * HOUR)), stage: 'open', groups: [{ n: 1, leadId: memberUser.id, memberIds: [memberUser.id, readerUser.id] }] }],
  });
  regs = {};
  for (const name of ['Avery', 'Blake', 'Casey']) regs[name] = await register(season._id, { firstName: name, lastName: 'Sample' });
  admin = as(app, await makeUser('admin'));
  member = as(app, memberUser);
  reader = as(app, readerUser);
  brother = as(app, await makeUser('brother'));
  pledge = as(app, pledgeUser);
});

const codes = async () => {
  const res = await admin.get('/bidcom/invites?names=1');
  assert.equal(res.status, 200, res.body.message);
  return Object.fromEntries(res.body.data.rushees.map((r) => [r.firstName, r.code]));
};

const stored = async (name) => intake().Registration.collection.findOne({ _id: regs[name]._id });

const publish = async (stage) => {
  const res = await admin.post(`/bidcom/invites/${stage}/publish`);
  assert.equal(res.status, 200, res.body.message);
  return res.body.data;
};

test('closed nights never reach the public season; events do, labelled', async () => {
  await RushSeason.updateOne(
    { _id: season._id },
    {
      $push: {
        nights: {
          $each: [
            { id: 'legacy1', name: 'Closed Night', startsAt: new Date(Date.now() + 80 * HOUR), endsAt: new Date(Date.now() + 82 * HOUR) },
            { id: 'legacy2', name: 'Last one', isOpenNight: false, startsAt: new Date(Date.now() + 90 * HOUR), endsAt: new Date(Date.now() + 92 * HOUR) },
          ],
        },
      },
    }
  );
  const res = await admin.post(`/seasons/${season._id}/publish`);
  assert.equal(res.status, 200, res.body.message);
  const doc = await intake().db.collection('season').findOne({ _id: 'current' });
  assert.deepEqual(
    doc.nights.map((n) => [n.id, n.kind]),
    [
      ['night1', 'open'],
      ['event1', 'event'],
    ]
  );
  const text = JSON.stringify(doc);
  for (const hidden of ['closed1', 'Final evening', 'Scheller atrium', 'legacy1', 'legacy2', 'invite']) assert.equal(text.includes(hidden), false, hidden);

  const saved = (await admin.put(`/seasons/${season._id}`, { nights: res.body.data.nights.map(({ id, name, startsAt, endsAt, location, details, kind }) => ({ id, name, startsAt, endsAt, location, details, kind })) })).body.data;
  assert.deepEqual(
    saved.nights.map((n) => [n.id, n.kind, n.isOpenNight]),
    [
      ['night1', 'open', true],
      ['event1', 'event', false],
      ['closed1', 'closed', false],
      ['legacy1', 'closed', false],
      ['legacy2', 'closed', false],
    ]
  );
});

test('events have no comments or check-in and stay off brother night lists', async () => {
  const door = await brother.get('/checkin/tonight');
  assert.equal(door.body.data.night.id, 'night1');
  const live = await brother.get('/live');
  assert.equal(live.body.data.season.nights.some((n) => n.id === 'event1'), false);
  const rushee = (await brother.get('/rushees')).body.data[0];
  const comment = await brother.post(`/rushees/${rushee.id}/comments`, { text: 'Good energy.' });
  assert.equal(comment.status, 201, comment.body.message);
  assert.equal(comment.body.data.nightId, 'night1');
  const forced = await admin.post('/checkin', { rusheeId: rushee.id, nightId: 'event1' });
  assert.equal(forced.status, 400);
  const bidcom = await member.get('/bidcom/rushees');
  assert.equal(bidcom.body.data.nights.some((n) => n.id === 'event1'), false);
  assert.equal((await admin.post(`/seasons/${season._id}/nights/event1/release`)).status, 400);
});

test('bid committee leads mark invites, only chairs and admins publish, pledges and other brothers are out', async () => {
  const { Avery } = await codes();
  const mark = (client, body = { invited: true, reason: 'Strong both nights' }) => client.put(`/bidcom/invites/pis/${Avery}`, body);

  assert.equal((await brother.get('/bidcom/invites')).status, 403);
  assert.equal((await mark(brother)).status, 403);
  assert.equal((await pledge.get('/bidcom/invites')).status, 403);
  assert.equal((await mark(pledge)).status, 403);
  assert.equal((await pledge.post('/bidcom/invites/pis/fill')).status, 403);
  assert.equal((await reader.get('/bidcom/invites')).status, 200);
  assert.equal((await mark(reader)).status, 403);
  assert.equal((await reader.post('/bidcom/invites/pis/fill')).status, 403);

  const marked = await mark(member);
  assert.equal(marked.status, 200, marked.body.message);
  assert.equal(marked.body.data.invites.pis.invited, true);
  assert.equal(marked.body.data.invites.pis.reason, 'Strong both nights');
  assert.equal(marked.body.data.invites.pis.pending, true);
  assert.equal((await member.put(`/bidcom/invites/pis/${Avery}`, { invited: true, extra: 1 })).status, 400);
  assert.equal((await member.put(`/bidcom/invites/bogus/${Avery}`, { invited: true })).status, 404);

  assert.equal((await member.post('/bidcom/invites/pis/publish')).status, 403);
  assert.equal((await brother.post('/bidcom/invites/pis/publish')).status, 403);
  assert.equal((await pledge.post('/bidcom/invites/pis/publish')).status, 403);
  assert.equal(await stored('Avery').then((r) => 'invites' in r), false);

  const before = { Blake: await stored('Blake'), Casey: await stored('Casey') };
  const result = await publish('pis');
  assert.equal(result.updated, 1);
  const avery = await stored('Avery');
  assert.ok(avery.invites.pis.publishedAt instanceof Date);
  assert.deepEqual(Object.keys(avery.invites), ['pis']);
  assert.equal(JSON.stringify(avery).includes('Strong both nights'), false);
  assert.deepEqual(await stored('Blake'), before.Blake);
  assert.deepEqual(await stored('Casey'), before.Casey);
  assert.equal(result.list.stages.pis.pending, 0);
  assert.equal(result.list.stages.pis.published, 1);

  assert.equal((await publish('pis')).updated, 0);

  const audit = await RushAudit.find({ seasonId: season._id }).sort({ at: 1 }).lean();
  assert.deepEqual(audit.map((a) => [a.action, a.stage]), [['invite.mark', 'pis'], ['invite.publish', 'pis'], ['invite.publish', 'pis']]);
  assert.equal(String(audit[0].rusheeIds[0]), String((await Rushee.findOne({ intakeId: regs.Avery._id }))._id));
  assert.equal(audit[1].count, 1);
});

test('the two invites publish separately, and un-inviting then publishing removes the field', async () => {
  const { Avery, Blake } = await codes();
  await member.put(`/bidcom/invites/pis/${Avery}`, { invited: true });
  await member.put(`/bidcom/invites/closedNight/${Avery}`, { invited: true, reason: 'Great PIS' });
  await member.put(`/bidcom/invites/closedNight/${Blake}`, { invited: true });

  await publish('pis');
  assert.equal('invites' in (await stored('Blake')), false);
  assert.deepEqual(Object.keys((await stored('Avery')).invites), ['pis']);

  await publish('closedNight');
  const avery = (await stored('Avery')).invites;
  assert.deepEqual(Object.keys(avery).sort(), ['closedNight', 'pis']);
  const { publishedAt, ...night } = avery.closedNight;
  assert.ok(publishedAt instanceof Date);
  assert.deepEqual(night, { name: 'Final evening', startsAt: season.nights[2].startsAt, endsAt: season.nights[2].endsAt, location: 'Scheller atrium', details: 'Business professional' });
  assert.deepEqual(Object.keys((await stored('Blake')).invites), ['closedNight']);

  await RushSeason.updateOne({ _id: season._id, 'nights.id': 'closed1' }, { $set: { 'nights.$.location': 'Klaus atrium' } });
  forgetLive();
  const pending = (await admin.get('/bidcom/invites')).body.data.stages.closedNight;
  assert.equal(pending.pending, 2);
  assert.equal(pending.night.location, 'Klaus atrium');
  await publish('closedNight');
  assert.equal((await stored('Blake')).invites.closedNight.location, 'Klaus atrium');

  await member.put(`/bidcom/invites/pis/${Avery}`, { invited: false });
  await publish('pis');
  assert.deepEqual(Object.keys((await stored('Avery')).invites), ['closedNight']);

  await member.put(`/bidcom/invites/closedNight/${Avery}`, { invited: false });
  const kept = await member.get(`/bidcom/rushees/${Avery}`);
  assert.equal(kept.body.data.invites.closedNight.reason, 'Great PIS');
  assert.equal(kept.body.data.invites.closedNight.published, true);
  assert.equal(kept.body.data.invites.closedNight.pending, true);
  await publish('closedNight');
  assert.equal('invites' in (await stored('Avery')), false);
  assert.deepEqual(Object.keys((await stored('Blake')).invites), ['closedNight']);
});

test('fill invites everyone outside the Out cloud without publishing, for either stage', async () => {
  const { Casey } = await codes();
  await Rushee.updateOne({ seasonId: season._id, anonCode: Casey }, { $set: { 'sort.column': 'OUT_CLOUD' } });
  for (const stage of ['pis', 'closedNight']) {
    const res = await member.post(`/bidcom/invites/${stage}/fill`);
    assert.equal(res.status, 200, res.body.message);
    assert.equal(res.body.data.added, 2);
    const invited = res.body.data.list.rushees.filter((r) => r.invites[stage].invited).map((r) => r.code);
    assert.equal(invited.length, 2);
    assert.equal(invited.includes(Casey), false);
    assert.equal((await member.post(`/bidcom/invites/${stage}/fill`)).body.data.added, 0);
  }
  for (const name of ['Avery', 'Blake', 'Casey']) assert.equal('invites' in (await stored(name)), false);
  assert.equal(await RushAudit.countDocuments({ action: 'invite.fill' }), 2);
});

test('publishing closed night invites needs a closed night', async () => {
  await RushSeason.updateOne({ _id: season._id }, { $pull: { nights: { id: 'closed1' } } });
  const res = await admin.post('/bidcom/invites/closedNight/publish');
  assert.equal(res.status, 409);
});

test('the PIS scheduler and publish only use PIS invitees', async () => {
  const base = Date.now() + 48 * HOUR;
  const slot = await intake().Slot.create({ seasonId: String(season._id), startsAt: new Date(base), endsAt: new Date(base + 30 * 60 * 1000), capacity: 5, booked: 0, closed: false, fallback: false });
  const pis = { availability: [slot._id], flexWindow: false };
  await intake().Registration.collection.updateMany({ seasonId: String(season._id) }, { $set: { pis } });
  const { Avery } = await codes();
  await member.put(`/bidcom/invites/pis/${Avery}`, { invited: true });
  await publish('pis');

  const built = await admin.post('/pis/schedule/build');
  assert.equal(built.status, 200, built.body.message);
  const avery = await Rushee.findOne({ intakeId: regs.Avery._id }).lean();
  assert.equal(built.body.data.report.placed, 1);
  assert.deepEqual(built.body.data.report.unplaced, []);
  assert.deepEqual(built.body.data.board.interviews.map((i) => String(i.rusheeId)), [String(avery._id)]);
  assert.deepEqual(built.body.data.board.rushees.map((r) => String(r.id)), [String(avery._id)]);

  const blake = await Rushee.findOne({ intakeId: regs.Blake._id }).lean();
  const placed = await admin.post('/pis/interviews', { rusheeId: String(blake._id), slotId: String(slot._id) });
  assert.equal(placed.status, 409);

  await RushPisInterview.create({ seasonId: season._id, rusheeId: blake._id, slotId: slot._id, startsAt: slot.startsAt, endsAt: slot.endsAt, interviewerIds: [], manual: true });
  const published = await admin.post('/pis/schedule/publish');
  assert.equal(published.status, 200, published.body.message);
  assert.ok((await stored('Avery')).pisAssigned.startsAt instanceof Date);
  assert.equal((await stored('Blake')).pisAssigned ?? null, null);
  assert.equal((await stored('Casey')).pisAssigned ?? null, null);
});

test('closed night check-in warns about people without a closed night invite but still checks them in', async () => {
  const now = Date.now();
  await RushSeason.updateOne(
    { _id: season._id },
    {
      $set: {
        nights: [
          { id: 'night1', name: 'Night 1', kind: 'open', startsAt: new Date(now - 50 * HOUR), endsAt: new Date(now - 47 * HOUR) },
          { id: 'closed1', name: 'Final evening', kind: 'closed', startsAt: new Date(now - HOUR), endsAt: new Date(now + 2 * HOUR), location: 'Scheller atrium' },
        ],
      },
    }
  );
  forgetLive();
  const { Avery } = await codes();
  await member.put(`/bidcom/invites/closedNight/${Avery}`, { invited: true });
  await publish('closedNight');

  const invited = await brother.get(`/checkin/token/${regs.Avery.checkinToken}`);
  assert.equal(invited.body.data.night.id, 'closed1');
  assert.equal(invited.body.data.notInvited, false);

  const uninvited = await brother.get(`/checkin/token/${regs.Blake.checkinToken}`);
  assert.equal(uninvited.body.data.notInvited, true);
  const search = await brother.get('/checkin/search?q=Bla');
  assert.equal(search.body.data.results[0].notInvited, true);

  const done = await brother.post('/checkin', { rusheeId: uninvited.body.data.rushee.id, method: 'qr' });
  assert.equal(done.status, 201, done.body.message);
  assert.equal(done.body.data.notInvited, true);
  assert.equal(JSON.stringify(uninvited.body).includes('Scheller'), false);
});

test('undecided counts rushees with no mark for a stage, apart from marked not invited', async () => {
  const code = await codes();
  await member.put(`/bidcom/invites/pis/${code.Avery}`, { invited: true });
  await member.put(`/bidcom/invites/pis/${code.Blake}`, { invited: false, reason: 'Quiet at Night 1.' });
  const data = (await member.get('/bidcom/invites')).body.data;
  assert.deepEqual([data.stages.pis.invited, data.stages.pis.notInvited, data.stages.pis.undecided], [1, 1, 1]);
  assert.deepEqual([data.stages.closedNight.invited, data.stages.closedNight.notInvited, data.stages.closedNight.undecided], [0, 0, 3]);
  const marks = Object.fromEntries(data.rushees.map((r) => [r.code, r.invites.pis]));
  assert.deepEqual([marks[code.Avery].marked, marks[code.Blake].marked, marks[code.Casey].marked], [true, true, false]);
  assert.equal(data.rushees.some((r) => 'placedColumn' in r), false);
});

test('copying emails lists published invitees for that stage only', async () => {
  const code = await codes();
  for (const name of ['Avery', 'Blake', 'Casey']) await admin.put(`/bidcom/invites/pis/${code[name]}`, { invited: true });
  await admin.put(`/bidcom/invites/closedNight/${code.Avery}`, { invited: true });
  assert.equal((await admin.get('/bidcom/invites/pis/emails')).body.data.count, 0);
  await publish('pis');
  await publish('closedNight');
  await admin.put(`/bidcom/invites/pis/${code.Casey}`, { invited: false });
  const pis = (await admin.get('/bidcom/invites/pis/emails')).body.data;
  const avery = (await stored('Avery')).email.toLowerCase();
  const casey = (await stored('Casey')).email.toLowerCase();
  const blake = (await stored('Blake')).email.toLowerCase();
  assert.deepEqual(pis.emails, [avery, blake, casey].sort());
  assert.equal(pis.count, 3);
  assert.deepEqual((await admin.get('/bidcom/invites/closedNight/emails')).body.data.emails, [avery]);
  assert.equal((await member.get('/bidcom/invites/pis/emails')).status, 403);
  assert.equal((await pledge.get('/bidcom/invites/pis/emails')).status, 403);
});
