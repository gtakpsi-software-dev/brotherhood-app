const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { start, stop, reset, makeUser, setRushAudience, as, liveSeason, register, intake, HOUR, Rushee, RushAttendance } = require('./helpers');
const RushPisAvailability = require('../../src/rush/models/RushPisAvailability');
const RushPisInterview = require('../../src/rush/models/RushPisInterview');
const RushPisSheet = require('../../src/rush/models/RushPisSheet');
const { PermissionGroup } = require('../../src/permissions/models');
const { clearPermissionCache } = require('../../src/permissions/resolver');
const { overlaps } = require('../../src/rush/pisScheduler');

const MIN = 60 * 1000;
const PIS_INVITE = { pis: { publishedAt: new Date() } };

const QUESTIONS = {
  fixed: [
    { id: 'about', text: 'Tell us about yourself.', type: 'long', options: [] },
    { id: 'thu', text: 'Are you available Thursdays @ 7PM?', type: 'mc', options: ['Yes', 'No'] },
  ],
  buckets: [
    { id: 'lead', name: 'Leadership', questions: Array.from({ length: 30 }, (_, i) => ({ id: `lead${i}`, text: `Leadership question ${i}` })) },
    { id: 'team', name: 'Teamwork', questions: Array.from({ length: 30 }, (_, i) => ({ id: `team${i}`, text: `Teamwork question ${i}` })) },
    { id: 'empty', name: 'Ethics', questions: [{ id: 'eth0', text: 'Ethics question' }] },
  ],
  verdict: [
    { id: 'bid', text: 'Would you extend this rushee a bid?', type: 'mc', options: ['Yes', 'No', 'Unsure'] },
    { id: 'why', text: 'Why or why not?', type: 'long', options: [] },
  ],
};

let app;
let season;
let admin;
let brothers;
let clients;
let pledge;
let slots;
let base;

before(async () => {
  app = await start();
  await Promise.all([RushPisAvailability.init(), RushPisInterview.init(), RushPisSheet.init(), PermissionGroup.init()]);
});
after(stop);

const makeSlot = (offsetMin, extra = {}) =>
  intake().Slot.create({
    seasonId: String(season._id),
    startsAt: new Date(base + offsetMin * MIN),
    endsAt: new Date(base + (offsetMin + 30) * MIN),
    capacity: 2,
    booked: 0,
    closed: false,
    fallback: false,
    ...extra,
  });

beforeEach(async () => {
  await reset();
  await Promise.all([RushPisAvailability.deleteMany({}), RushPisInterview.deleteMany({}), RushPisSheet.deleteMany({}), PermissionGroup.deleteMany({})]);
  clearPermissionCache();
  await setRushAudience('everyone');
  admin = as(app, await makeUser('admin'));
  brothers = [];
  for (const name of ['Alpha', 'Bravo', 'Charlie', 'Delta']) brothers.push(await makeUser('brother', { firstName: name }));
  clients = brothers.map((b) => as(app, b));
  pledge = as(app, await makeUser('pledge'));
  const now = Date.now();
  season = await liveSeason({
    nights: [
      { id: 'n1', name: 'Night 1', startsAt: new Date(now - 30 * HOUR), endsAt: new Date(now - 27 * HOUR) },
      { id: 'closed', name: 'Closed Night', startsAt: new Date(now - 2 * HOUR), endsAt: new Date(now + HOUR) },
    ],
    bidCommittee: [brothers[3].id],
    pis: { locationText: 'Scheller 222', flexWindowMinutes: 30, interviewersPerSlot: 2, revealLeadMinutes: 10, questions: QUESTIONS },
  });
  base = Math.ceil((now + 2 * 24 * HOUR) / (30 * MIN)) * 30 * MIN;
  slots = [await makeSlot(0), await makeSlot(30), await makeSlot(60), await makeSlot(180, { fallback: true }), await makeSlot(240, { closed: true })];
});

const ids = (list) => list.map((s) => String(s._id));

const setAvailability = (client, list) => client.put('/pis/availability', { slotIds: ids(list) });

const rusheeFor = async (reg) => (await Rushee.findOne({ intakeId: reg._id }).lean())._id;

const scheduleOne = async ({ interviewers = [brothers[0], brothers[1]], startsAt } = {}) => {
  const reg = await register(season._id, { invites: PIS_INVITE, pis: { availability: [slots[0]._id], flexWindow: false } });
  for (const b of interviewers) await setAvailability(as(app, b), [slots[0]]);
  const built = await admin.post('/pis/schedule/build');
  assert.equal(built.status, 200, built.body.message);
  const interview = await RushPisInterview.findOne({ rusheeId: await rusheeFor(reg) }).lean();
  if (startsAt) await RushPisInterview.updateOne({ _id: interview._id }, { $set: { startsAt, endsAt: new Date(startsAt.getTime() + 30 * MIN) } });
  return { reg, interview: await RushPisInterview.findById(interview._id).lean() };
};

test('brothers edit only their own availability; pledges are blocked', async () => {
  const [alpha, bravo] = clients;
  const saved = await setAvailability(alpha, [slots[0], slots[1], slots[0]]);
  assert.equal(saved.status, 200, saved.body.message);
  assert.deepEqual(saved.body.data.slotIds.sort(), ids([slots[0], slots[1]]).sort());

  const mine = (await alpha.get('/pis/availability')).body.data;
  assert.deepEqual(mine.slotIds.sort(), ids([slots[0], slots[1]]).sort());
  assert.equal(mine.slots.length, 5);
  assert.deepEqual(Object.keys(mine.slots[0]).sort(), ['closed', 'endsAt', 'fallback', 'id', 'startsAt']);
  assert.deepEqual((await bravo.get('/pis/availability')).body.data.slotIds, []);

  assert.equal((await alpha.put('/pis/availability', { slotIds: ids([slots[2]]), userId: brothers[1].id })).status, 400);
  assert.equal((await alpha.put('/pis/availability', { slotIds: ids([slots[4]]) })).status, 400);
  const other = await intake().Slot.create({ seasonId: 'another-season', startsAt: new Date(), endsAt: new Date(), capacity: 1 });
  assert.equal((await alpha.put('/pis/availability', { slotIds: [String(other._id)] })).status, 400);
  assert.equal(await RushPisAvailability.countDocuments({ userId: brothers[1].id }), 0);

  assert.equal((await pledge.get('/pis/availability')).status, 403);
  assert.equal((await pledge.put('/pis/availability', { slotIds: [] })).status, 403);
  assert.equal((await pledge.get('/pis/mine')).status, 403);
});

test('manager-only routes refuse brothers and pledges; a PIS group member gets them', async () => {
  const { interview, reg } = await scheduleOne();
  const brother = clients[2];
  const calls = (c) => [
    () => c.get('/pis/board'),
    () => c.get('/pis/questions'),
    () => c.post('/pis/schedule/build'),
    () => c.post('/pis/schedule/publish'),
    () => c.post('/pis/interviews', { rusheeId: String(interview.rusheeId), slotId: String(slots[1]._id) }),
    () => c.patch(`/pis/interviews/${interview._id}`, { slotId: String(slots[1]._id) }),
    () => c.delete(`/pis/interviews/${interview._id}`),
    () => c.post(`/pis/rushees/${interview.rusheeId}/reopen`),
    () => c.get(`/pis/seasons/${season._id}/settings`),
    () => c.put(`/pis/seasons/${season._id}/settings`, { revealLeadMinutes: 5 }),
  ];
  for (const client of [brother, pledge]) {
    for (const call of calls(client)) assert.equal((await call()).status, 403);
  }
  assert.equal((await intake().Registration.findById(reg._id).lean()).pisAssigned ?? null, null);

  await PermissionGroup.create({ name: 'PIS', permissions: ['rush.pis.manage'], members: [brothers[2].id] });
  clearPermissionCache();
  assert.equal((await brother.get('/pis/board')).status, 200);
  const settings = await brother.put(`/pis/seasons/${season._id}/settings`, { revealLeadMinutes: 5 });
  assert.equal(settings.status, 200, settings.body.message);
  assert.equal(settings.body.data.season.pis.revealLeadMinutes, 5);
  assert.equal((await brother.get(`/pis/interviews/${interview._id}`)).status, 200);
});

test('build places rushees within capacity and flex, assigns N interviewers, and keeps manual edits', async () => {
  const [s0, s30, s60, fb] = slots;
  const regs = [];
  for (let i = 0; i < 3; i += 1) regs.push(await register(season._id, { invites: PIS_INVITE, pis: { availability: [s0._id], flexWindow: i === 2 } }));
  regs.push(await register(season._id, { invites: PIS_INVITE, pis: { availability: [fb._id], flexWindow: false } }));
  regs.push(await register(season._id, { invites: PIS_INVITE, pis: { availability: [s60._id, slots[4]._id], flexWindow: false } }));
  regs.push(await register(season._id, { invites: PIS_INVITE, pis: null }));
  for (const c of clients) await setAvailability(c, [s0, s30, s60, fb]);

  const res = await admin.post('/pis/schedule/build');
  assert.equal(res.status, 200, res.body.message);
  const { report, board } = res.body.data;
  assert.equal(report.placed, 5);
  assert.deepEqual(report.unplaced.map((u) => u.reason), ['noAvailability']);
  assert.deepEqual(report.understaffed, []);

  const interviews = await RushPisInterview.find({ seasonId: season._id }).lean();
  const bySlot = (slot) => interviews.filter((i) => String(i.slotId) === String(slot._id));
  assert.equal(bySlot(s0).length, 2);
  assert.equal(bySlot(s30).length, 1);
  assert.equal(String(bySlot(s30)[0].rusheeId), String(await rusheeFor(regs[2])));
  assert.equal(bySlot(fb).length, 1);
  assert.equal(bySlot(slots[4]).length, 0);
  interviews.forEach((i) => assert.equal(i.interviewerIds.length, 2));
  for (const a of interviews) {
    for (const b of interviews) {
      if (a === b || !overlaps(a, b)) continue;
      assert.ok(!a.interviewerIds.some((x) => b.interviewerIds.some((y) => String(x) === String(y))), 'double-booked');
    }
  }
  assert.equal((await intake().Slot.findById(s0._id).lean()).booked, 2);
  assert.equal(board.pending, 5);

  const target = bySlot(s0)[0];
  const echo = await makeUser('brother', { firstName: 'Echo' });
  const moved = await admin.patch(`/pis/interviews/${target._id}`, { slotId: String(s60._id), interviewerIds: [echo.id] });
  assert.equal(moved.status, 200, moved.body.message);
  for (const seed of [1, 2, 3]) assert.equal((await admin.post('/pis/schedule/build', { seed })).status, 200);
  const kept = await RushPisInterview.findById(target._id).lean();
  assert.equal(String(kept.slotId), String(s60._id));
  assert.equal(kept.manual, true);
  assert.deepEqual(kept.interviewerIds.map(String).slice(0, 1), [echo.id]);
  assert.equal(kept.interviewerIds.length, 2);
});

test('manual moves respect capacity, double-booking and who can interview', async () => {
  const a = await register(season._id, { invites: PIS_INVITE, pis: { availability: [slots[0]._id], flexWindow: false } });
  const b = await register(season._id, { invites: PIS_INVITE, pis: { availability: [slots[0]._id], flexWindow: false } });
  await register(season._id, { invites: PIS_INVITE, pis: { availability: [slots[1]._id], flexWindow: false } });
  for (const c of clients) await setAvailability(c, [slots[0], slots[1]]);
  await admin.post('/pis/schedule/build');
  const [ia, ib] = await Promise.all([a, b].map(async (r) => RushPisInterview.findOne({ rusheeId: await rusheeFor(r) }).lean()));
  await intake().Slot.updateOne({ _id: slots[1]._id }, { $set: { capacity: 1 } });

  const full = await admin.patch(`/pis/interviews/${ia._id}`, { slotId: String(slots[1]._id) });
  assert.equal(full.status, 409);
  assert.match(full.body.message, /full/);
  const busy = await admin.patch(`/pis/interviews/${ia._id}`, { interviewerIds: [String(ib.interviewerIds[0])] });
  assert.equal(busy.status, 409);
  assert.match(busy.body.message, /already has an interview/);
  const notBrother = await admin.patch(`/pis/interviews/${ia._id}`, { interviewerIds: [(await makeUser('pledge')).id] });
  assert.equal(notBrother.status, 400);
  const echo = await makeUser('brother', { firstName: 'Echo' });
  const swapped = await admin.patch(`/pis/interviews/${ia._id}`, { interviewerIds: [echo.id] });
  assert.equal(swapped.status, 200, swapped.body.message);
  assert.deepEqual((await RushPisInterview.findById(ia._id).lean()).interviewerIds.map(String), [echo.id]);
  assert.equal((await admin.patch(`/pis/interviews/${ia._id}`, { bogus: 1 })).status, 400);
  assert.equal((await admin.patch(`/pis/interviews/${ia._id}`, { manual: false })).status, 200);
  assert.equal((await RushPisInterview.findById(ia._id).lean()).manual, false);
});

const snapshot = async () => {
  const db = intake().db;
  const [registrations, pisslots, seasonDoc] = await Promise.all([
    db.collection('registrations').find().sort({ _id: 1 }).toArray(),
    db.collection('pisslots').find().sort({ _id: 1 }).toArray(),
    db.collection('season').find().toArray(),
  ]);
  const others = (await db.db.listCollections().toArray()).map((c) => c.name).sort();
  return { registrations, pisslots, seasonDoc, others };
};

const withoutAssigned = (reg) => {
  const { pisAssigned, ...rest } = reg;
  return rest;
};

test('publish writes exactly pisAssigned for each rushee and nothing else into intake', async () => {
  const placedA = await register(season._id, { invites: PIS_INVITE, pis: { availability: [slots[0]._id], flexWindow: false } });
  const placedB = await register(season._id, { invites: PIS_INVITE, pis: { availability: [slots[1]._id], flexWindow: true } });
  const unplaced = await register(season._id, { invites: PIS_INVITE, pis: null });
  for (const c of clients) await setAvailability(c, [slots[0], slots[1], slots[2]]);
  await admin.post('/pis/schedule/build');

  const beforePublish = await snapshot();
  const res = await admin.post('/pis/schedule/publish');
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.updated, 2);
  assert.equal(res.body.data.board.pending, 0);
  const afterPublish = await snapshot();

  assert.deepEqual(afterPublish.pisslots, beforePublish.pisslots);
  assert.deepEqual(afterPublish.seasonDoc, beforePublish.seasonDoc);
  assert.deepEqual(afterPublish.others, beforePublish.others);
  assert.deepEqual(afterPublish.registrations.map(withoutAssigned), beforePublish.registrations.map(withoutAssigned));
  const byId = new Map(afterPublish.registrations.map((r) => [String(r._id), r]));
  for (const [reg, slot] of [[placedA, slots[0]], [placedB, slots[1]]]) {
    const assigned = byId.get(String(reg._id)).pisAssigned;
    assert.deepEqual(Object.keys(assigned).sort(), ['endsAt', 'locationText', 'publishedAt', 'startsAt']);
    assert.deepEqual(assigned.startsAt, slot.startsAt);
    assert.deepEqual(assigned.endsAt, slot.endsAt);
    assert.equal(assigned.locationText, 'Scheller 222');
  }
  assert.equal('pisAssigned' in byId.get(String(unplaced._id)), false);

  const again = await admin.post('/pis/schedule/publish');
  assert.equal(again.body.data.updated, 0);

  const interview = await RushPisInterview.findOne({ rusheeId: await rusheeFor(placedA) }).lean();
  await admin.patch(`/pis/interviews/${interview._id}`, { slotId: String(slots[2]._id) });
  const beforeRepublish = await snapshot();
  assert.equal((await admin.post('/pis/schedule/publish')).body.data.updated, 1);
  const afterRepublish = await snapshot();
  const moved = afterRepublish.registrations.find((r) => String(r._id) === String(placedA._id));
  assert.deepEqual(moved.pisAssigned.startsAt, slots[2].startsAt);
  const untouched = (snap) => snap.registrations.filter((r) => String(r._id) !== String(placedA._id));
  assert.deepEqual(untouched(afterRepublish), untouched(beforeRepublish));
});

test('uninvited rushees with availability stay out of the build, board and publish; publish locks the intake season', async () => {
  await intake().Season.collection.insertOne({ _id: 'current', seasonId: String(season._id), status: 'open', pis: { locationText: 'Scheller 222', schedulePublishedAt: null } });
  const invited = await register(season._id, { invites: PIS_INVITE, pis: { availability: [slots[0]._id], flexWindow: true } });
  const uninvited = [];
  for (let i = 0; i < 3; i += 1) uninvited.push(await register(season._id, { pis: { availability: [slots[0]._id, slots[1]._id, slots[3]._id], flexWindow: true } }));
  for (const c of clients) await setAvailability(c, [slots[0], slots[1], slots[3]]);

  const built = await admin.post('/pis/schedule/build');
  assert.equal(built.status, 200, built.body.message);
  const { report, board } = built.body.data;
  assert.equal(report.placed, 1);
  assert.deepEqual(report.unplaced, []);
  assert.deepEqual(board.interviews.map((i) => String(i.rusheeId)), [String(await rusheeFor(invited))]);
  assert.deepEqual(board.rushees.map((r) => String(r.id)), [String(await rusheeFor(invited))]);
  const count = (slot) => board.slots.find((x) => String(x.id) === String(slot._id)).rusheesAvailable;
  assert.deepEqual([count(slots[0]), count(slots[1]), count(slots[3])], [1, 0, 0]);
  assert.equal(await RushPisInterview.countDocuments({ seasonId: season._id }), 1);

  const published = await admin.post('/pis/schedule/publish');
  assert.equal(published.status, 200, published.body.message);
  assert.equal(published.body.data.updated, 1);
  assert.ok((await intake().Registration.collection.findOne({ _id: invited._id })).pisAssigned.startsAt instanceof Date);
  for (const reg of uninvited) {
    const stored = await intake().Registration.collection.findOne({ _id: reg._id });
    assert.equal(stored.pisAssigned ?? null, null);
    assert.equal(stored.pis.availability.length, 3);
  }
  const publicDoc = await intake().Season.collection.findOne({ _id: 'current' });
  assert.ok(publicDoc.pis.schedulePublishedAt instanceof Date);
  assert.equal(publicDoc.pis.locationText, 'Scheller 222');

  const saved = await admin.put(`/pis/seasons/${season._id}/settings`, { revealLeadMinutes: 5 });
  assert.equal(saved.status, 200, saved.body.message);
  assert.deepEqual((await intake().Season.collection.findOne({ _id: 'current' })).pis.schedulePublishedAt, publicDoc.pis.schedulePublishedAt);
});

test('reopen clears the published time, removes the interview and flags the registration', async () => {
  const { reg, interview } = await scheduleOne();
  await admin.post('/pis/schedule/publish');
  assert.ok((await intake().Registration.findById(reg._id).lean()).pisAssigned.startsAt);
  const res = await admin.post(`/pis/rushees/${interview.rusheeId}/reopen`);
  assert.equal(res.status, 200, res.body.message);
  const after = await intake().Registration.collection.findOne({ _id: reg._id });
  assert.equal(after.pisAssigned, null);
  assert.ok(after.pisReopenedAt instanceof Date);
  assert.equal(await RushPisInterview.countDocuments({ _id: interview._id }), 0);
  assert.equal(res.body.data.rushees.find((r) => r.id === String(interview.rusheeId)).reopened, true);

  const second = await scheduleOne();
  await RushPisInterview.updateOne({ _id: second.interview._id }, { $set: { status: 'completed' } });
  assert.equal((await admin.post(`/pis/rushees/${second.interview.rusheeId}/reopen`)).status, 409);
});

test('only assigned interviewers and PIS managers can read or write a sheet', async () => {
  const { interview } = await scheduleOne();
  const [alpha, , charlie, delta] = clients;
  const url = `/pis/interviews/${interview._id}`;
  assert.equal((await alpha.get(url)).status, 200);
  assert.equal((await admin.get(url)).status, 200);
  for (const outsider of [charlie, delta]) {
    assert.equal((await outsider.get(url)).status, 403);
    assert.equal((await outsider.post(`${url}/lease/about`)).status, 403);
    assert.equal((await outsider.put(`${url}/answers/about`, { value: 'x', rev: 0 })).status, 403);
    assert.equal((await outsider.put(`${url}/verdict`, { answers: { bid: 'Yes' } })).status, 403);
    assert.equal((await outsider.put(`${url}/status`, { status: 'completed' })).status, 403);
  }
  assert.equal((await pledge.get(url)).status, 403);
  assert.equal((await alpha.get('/pis/interviews/65f0000000000000000000ff')).status, 404);

  const mine = (await alpha.get('/pis/mine')).body.data.interviews;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].rushee.firstName, 'Sample');
  assert.equal((await charlie.get('/pis/mine')).body.data.interviews.length, 0);
});

test('before the reveal only fixed questions show; after it the drawn ones, one per bucket', async () => {
  const { interview } = await scheduleOne({ startsAt: new Date(Date.now() + 60 * MIN) });
  const [alpha] = clients;
  const early = (await alpha.get(`/pis/interviews/${interview._id}`)).body.data;
  assert.equal(early.revealed, false);
  assert.deepEqual(early.questions.map((q) => q.key), ['about', 'thu']);
  assert.equal(new Date(early.revealAt).getTime(), new Date(interview.startsAt).getTime() - 10 * MIN);
  assert.equal((await alpha.post(`/pis/interviews/${interview._id}/lease/lead0`)).status, 404);
  assert.equal((await RushPisInterview.findById(interview._id).lean()).drawn, undefined);

  await RushPisInterview.updateOne({ _id: interview._id }, { $set: { startsAt: new Date(Date.now() + 9 * MIN) } });
  const since = (await alpha.get(`/pis/interviews/${interview._id}?since=${early.rev}`)).body.data;
  assert.equal(since.revealed, true);
  const buckets = since.questions.filter((q) => q.kind === 'bucket');
  assert.deepEqual(buckets.map((q) => q.bucket), ['Leadership', 'Teamwork', 'Ethics']);
  assert.ok(/^lead\d+$/.test(buckets[0].key) && /^team\d+$/.test(buckets[1].key) && buckets[2].key === 'eth0');
});

test('ten parallel first reveals persist one identical draw', async () => {
  const { interview } = await scheduleOne({ startsAt: new Date(Date.now() + 5 * MIN) });
  const viewers = [clients[0], clients[1], admin];
  const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => viewers[i % 3].get(`/pis/interviews/${interview._id}`)));
  responses.forEach((r) => assert.equal(r.status, 200, r.body.message));
  const draws = responses.map((r) => JSON.stringify(r.body.data.questions.filter((q) => q.kind === 'bucket').map((q) => q.key)));
  assert.equal(new Set(draws).size, 1);
  const stored = await RushPisInterview.findById(interview._id).lean();
  assert.deepEqual(JSON.stringify(stored.drawn.map((d) => d.questionId)), draws[0]);
  const later = await clients[0].get(`/pis/interviews/${interview._id}`);
  assert.equal(JSON.stringify(later.body.data.questions.filter((q) => q.kind === 'bucket').map((q) => q.key)), draws[0]);
});

test('one lease per answer: holder saves, others wait, stale revs are refused, choices skip the lease', async () => {
  const { interview } = await scheduleOne({ startsAt: new Date(Date.now() + 5 * MIN) });
  const [alpha, bravo] = clients;
  const url = `/pis/interviews/${interview._id}`;
  const q = (body, key) => body.data.questions.find((x) => x.key === key);
  const drawn = (await alpha.get(url)).body.data.questions.find((x) => x.kind === 'bucket').key;

  const taken = await alpha.post(`${url}/lease/about`);
  assert.equal(taken.status, 200);
  assert.equal(q(taken.body, 'about').holder.mine, true);
  const blocked = await bravo.post(`${url}/lease/about`);
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.message, /^Alpha .* is typing/);
  assert.equal((await bravo.put(`${url}/answers/about`, { value: 'Mine.', rev: 0 })).status, 409);
  assert.equal((await bravo.post(`${url}/lease/${drawn}`)).status, 200);

  const saved = await alpha.put(`${url}/answers/about`, { value: 'Grew up in Savannah.', rev: 0 });
  assert.equal(saved.status, 200, saved.body.message);
  assert.equal(q(saved.body, 'about').rev, 1);
  const stale = await alpha.put(`${url}/answers/about`, { value: 'Overwrite.', rev: 0 });
  assert.equal(stale.status, 409);
  assert.equal(q(stale.body, 'about').value, 'Grew up in Savannah.');
  const seen = (await bravo.get(url)).body;
  assert.match(q(seen, 'about').holder.name, /^Alpha/);
  assert.equal(q(seen, 'about').value, 'Grew up in Savannah.');

  assert.equal((await bravo.put(`${url}/answers/thu`, { value: 'Yes', rev: 0 })).status, 200);
  assert.equal((await alpha.put(`${url}/answers/thu`, { value: 'No', rev: 0 })).status, 409);
  assert.equal((await alpha.put(`${url}/answers/thu`, { value: 'Maybe', rev: 1 })).status, 400);
  assert.equal((await alpha.put(`${url}/answers/thu`, { value: 'No', rev: 1 })).status, 200);
  assert.equal((await alpha.put(`${url}/answers/nope`, { value: 'x', rev: 0 })).status, 404);
  assert.equal((await alpha.put(`${url}/answers/about`, { value: 'x'.repeat(5001), rev: 1 })).status, 400);

  await RushPisSheet.updateOne({ interviewId: interview._id }, { $set: { 'leases.about.until': new Date(Date.now() - 1000) } });
  assert.equal((await bravo.post(`${url}/lease/about`)).status, 200);
  assert.equal((await alpha.put(`${url}/answers/about`, { value: 'Late.', rev: 1 })).status, 409);
  const rev = (await alpha.get(url)).body.data.rev;
  const same = (await alpha.get(`${url}?since=${rev}`)).body.data;
  assert.deepEqual(Object.keys(same).sort(), ['now', 'rev', 'unchanged']);
});

test('verdicts belong to their author; managers see all of them', async () => {
  const { interview } = await scheduleOne();
  const [alpha, bravo] = clients;
  const url = `/pis/interviews/${interview._id}`;
  const a = await alpha.put(`${url}/verdict`, { answers: { bid: 'Yes', why: 'Strong answers.' } });
  assert.equal(a.status, 200, a.body.message);
  assert.deepEqual(a.body.data.verdict.mine, { bid: 'Yes', why: 'Strong answers.' });
  assert.deepEqual(a.body.data.verdict.all, []);
  await bravo.put(`${url}/verdict`, { answers: { bid: 'No' } });
  assert.deepEqual((await alpha.get(url)).body.data.verdict.mine, { bid: 'Yes', why: 'Strong answers.' });
  assert.deepEqual((await bravo.get(url)).body.data.verdict.mine, { bid: 'No' });

  const all = (await admin.get(url)).body.data.verdict;
  assert.equal(all.mine, null);
  assert.deepEqual(all.all.map((v) => [v.by.name.split(' ')[0], v.answers.bid]).sort(), [['Alpha', 'Yes'], ['Bravo', 'No']]);

  assert.equal((await admin.put(`${url}/verdict`, { answers: { bid: 'Yes' } })).status, 403);
  assert.equal((await alpha.put(`${url}/verdict`, { answers: { nope: 'Yes' } })).status, 400);
  assert.equal((await alpha.put(`${url}/verdict`, { answers: { bid: 'Definitely' } })).status, 400);
  assert.equal((await alpha.put(`${url}/verdict`, { answers: { bid: 'No' }, userId: brothers[1].id })).status, 400);
  const sheet = await RushPisSheet.findOne({ interviewId: interview._id }).lean();
  assert.equal(sheet.verdicts[brothers[1].id].answers.bid, 'No');
});

test('eligibility needs an open night and a completed PIS; bid committee sees the sheet', async () => {
  const { interview, reg } = await scheduleOne();
  const rusheeId = interview.rusheeId;
  const delta = clients[3];
  const code = async () => (await delta.get('/bidcom/rushees')).body.data.rushees[0];

  assert.deepEqual((await code()).eligible, { openNight: false, pis: false });
  await RushAttendance.create({ seasonId: season._id, rusheeId, nightId: 'closed', checkedInBy: brothers[0].id, method: 'qr' });
  assert.deepEqual((await code()).eligible, { openNight: false, pis: false });
  await RushAttendance.create({ seasonId: season._id, rusheeId, nightId: 'n1', checkedInBy: brothers[0].id, method: 'qr' });

  const url = `/pis/interviews/${interview._id}`;
  await clients[0].post(`${url}/lease/about`);
  await clients[0].put(`${url}/answers/about`, { value: 'Wants to start a club.', rev: 0 });
  await clients[0].put(`${url}/verdict`, { answers: { bid: 'Yes', why: 'Clear.' } });
  assert.equal((await clients[2].put(`${url}/status`, { status: 'completed' })).status, 403);
  const done = await clients[1].put(`${url}/status`, { status: 'completed' });
  assert.equal(done.status, 200, done.body.message);
  assert.equal(done.body.data.status, 'completed');
  assert.match(done.body.data.completedBy.name, /^Bravo/);

  const row = await code();
  assert.deepEqual(row.eligible, { openNight: true, pis: true });
  const sorted = (await delta.get('/pis/eligibility')).body.data;
  assert.deepEqual(sorted[row.code], { openNight: true, pis: true });
  assert.equal((await pledge.get('/pis/eligibility')).status, 403);

  const page = (await delta.get(`/bidcom/rushees/${row.code}`)).body.data;
  assert.equal(page.pis.status, 'completed');
  assert.equal(page.pis.questions.find((q) => q.key === 'about').value, 'Wants to start a club.');
  assert.equal(page.pis.verdicts[0].answers.bid, 'Yes');
  assert.equal(page.rushee.firstName, undefined);
  assert.ok(!JSON.stringify(page.pis).includes(reg.lastName));

  const noShow = await clients[0].put(`${url}/status`, { status: 'noShow' });
  assert.equal(noShow.body.data.status, 'noShow');
  assert.deepEqual((await code()).eligible, { openNight: true, pis: false });
});

test('nights named closed are not open nights unless marked; settings stay off the intake bank', async () => {
  const res = await admin.get(`/seasons/${season._id}`);
  assert.deepEqual(res.body.data.nights.map((n) => n.isOpenNight), [true, false]);
  const nights = res.body.data.nights.map((n) => ({ id: n.id, name: n.name, startsAt: n.startsAt, endsAt: n.endsAt, isOpenNight: true }));
  const saved = await admin.put(`/seasons/${season._id}`, { nights });
  assert.deepEqual(saved.body.data.nights.map((n) => n.isOpenNight), [true, true]);

  const bad = [
    { questions: { ...QUESTIONS, fixed: [{ id: 'about', text: 'A', type: 'long' }, { id: 'about', text: 'B', type: 'long' }] } },
    { questions: { ...QUESTIONS, fixed: [{ id: 'x', text: 'Pick', type: 'mc', options: ['Only'] }] } },
    { interviewersPerSlot: 0 },
    { questions: { ...QUESTIONS, buckets: [{ id: 'b', name: 'Empty', questions: [] }] } },
  ];
  for (const body of bad) assert.equal((await admin.put(`/pis/seasons/${season._id}/settings`, body)).status, 400);

  await intake().Season.create({ _id: 'current', seasonId: String(season._id), status: 'open', pis: { locationText: 'Old' }, version: 3 });
  const closes = '2027-02-04T05:00:00.000Z';
  const ok = await admin.put(`/pis/seasons/${season._id}/settings`, { availabilityClosesAt: closes, locationText: 'Scheller 300' });
  assert.equal(ok.status, 200, ok.body.message);
  const doc = await intake().Season.collection.findOne({ _id: 'current' });
  assert.deepEqual(doc.pis.availabilityClosesAt, new Date(closes));
  assert.equal(doc.pis.locationText, 'Scheller 300');
  assert.ok(!JSON.stringify(doc).includes('Leadership'));
  assert.equal((await clients[0].get('/pis/questions')).status, 403);
  assert.deepEqual((await admin.get('/pis/questions')).body.data.buckets.map((b) => b.name), ['Leadership', 'Teamwork', 'Ethics']);
  assert.ok(!JSON.stringify((await clients[0].get(`/seasons/${season._id}`)).body).includes('Leadership'));
});

test('withdrawn rushees drop out of the schedule on the next build', async () => {
  const { reg, interview } = await scheduleOne();
  await intake().Registration.collection.deleteOne({ _id: reg._id });
  assert.equal((await admin.post('/pis/schedule/build')).status, 200);
  assert.equal(await RushPisInterview.countDocuments({ _id: interview._id }), 0);
  assert.equal((await intake().Slot.findById(slots[0]._id).lean()).booked, 0);
  assert.equal(mongoose.isValidObjectId(String(interview._id)), true);
});
