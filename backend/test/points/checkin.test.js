const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { qrToken, validQrToken, issuePass, readPass, SLICE_MS, PASS_TTL_MS } = require('../../src/points/checkinToken');

let app;

before(async () => {
  app = await h.start();
});
after(h.stop);
beforeEach(h.reset);

const ID = '64b7f0c2a1b2c3d4e5f60718';

test('a QR token works for its slice and the one after, then stops', () => {
  const at = 1_800_000_000_000;
  const token = qrToken(ID, at);
  assert.equal(validQrToken(ID, token, at), true);
  assert.equal(validQrToken(ID, token, at + SLICE_MS), true);
  assert.equal(validQrToken(ID, token, at + 2 * SLICE_MS), false);
  assert.equal(validQrToken('64b7f0c2a1b2c3d4e5f60719', token, at), false);
  assert.equal(validQrToken(ID, `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`, at), false);
  assert.equal(validQrToken(ID, 'short', at), false);
  assert.equal(validQrToken(ID, undefined, at), false);
});

test('a pass lasts a few minutes and is tied to its event', () => {
  const at = 1_800_000_000_000;
  const pass = issuePass(ID, at);
  assert.equal(readPass(ID, pass, at + 1000), at);
  assert.equal(readPass(ID, pass, at + PASS_TTL_MS + 1), null);
  assert.equal(readPass('64b7f0c2a1b2c3d4e5f60719', pass, at), null);
  assert.equal(readPass(ID, `${at + 1}.${pass.split('.')[1]}`, at + 2), null);
});

const scan = (event, token = qrToken(event._id)) => h.as(app, null).post('/events/checkin/pass', { e: String(event._id), t: token });

test('scanning and checking in records attendance once', async () => {
  await h.openFeatures();
  const semester = await h.semester();
  const event = await h.event(semester._id);
  const brother = await h.makeUser('brother');

  const passRes = await scan(event);
  assert.equal(passRes.status, 200, passRes.body.message);
  assert.equal(passRes.body.data.event.name, 'Sample meeting');
  const { pass } = passRes.body.data;

  const first = await h.as(app, brother).post(`/events/${event._id}/checkin`, { pass });
  assert.equal(first.status, 201, first.body.message);
  assert.equal(first.body.data.alreadyCheckedIn, false);
  const second = await h.as(app, brother).post(`/events/${event._id}/checkin`, { pass });
  assert.equal(second.status, 200);
  assert.equal(second.body.data.alreadyCheckedIn, true);
  assert.equal(await h.EventAttendance.countDocuments({ eventId: event._id }), 1);

  const screen = await h.as(app, await h.makeUser('admin')).get(`/events/${event._id}/screen`);
  assert.equal(screen.body.data.count, 1);
  assert.equal(screen.body.data.recent.length, 1);
  assert.ok(validQrToken(event._id, screen.body.data.token));
});

test('previous slice tokens are accepted and older ones are not', async () => {
  const semester = await h.semester();
  const event = await h.event(semester._id);
  assert.equal((await scan(event, qrToken(event._id, Date.now() - SLICE_MS))).status, 200);
  const stale = await scan(event, qrToken(event._id, Date.now() - 61 * 1000));
  assert.equal(stale.status, 410);
  assert.match(stale.body.message, /expired/);
});

test('outside the check-in window is rejected with a clear message', async () => {
  await h.openFeatures();
  const semester = await h.semester();
  const now = Date.now();
  const early = await h.event(semester._id, { name: 'Later meeting', checkInOpensAt: new Date(now + h.HOUR), checkInClosesAt: new Date(now + 2 * h.HOUR) });
  const late = await h.event(semester._id, { name: 'Earlier meeting', checkInOpensAt: new Date(now - 2 * h.HOUR), checkInClosesAt: new Date(now - h.HOUR) });

  const before = await scan(early);
  assert.equal(before.status, 403);
  assert.match(before.body.message, /hasn't opened yet/);
  const afterClose = await scan(late);
  assert.equal(afterClose.status, 403);
  assert.match(afterClose.body.message, /has closed/);

  const brother = await h.makeUser('brother');
  const forged = await h.as(app, brother).post(`/events/${late._id}/checkin`, { pass: issuePass(late._id) });
  assert.equal(forged.status, 403);
  assert.equal(await h.EventAttendance.countDocuments({}), 0);
});

test('check-in respects the audience and needs a login', async () => {
  await h.openFeatures();
  const semester = await h.semester();
  const event = await h.event(semester._id, { audience: 'pledges' });
  const { pass } = (await scan(event)).body.data;
  assert.equal((await h.as(app, null).post(`/events/${event._id}/checkin`, { pass })).status, 401);
  const brother = await h.makeUser('brother');
  const denied = await h.as(app, brother).post(`/events/${event._id}/checkin`, { pass });
  assert.equal(denied.status, 403);
  assert.match(denied.body.message, /for pledges/);
  const pledge = await h.makeUser('pledge');
  assert.equal((await h.as(app, pledge).post(`/events/${event._id}/checkin`, { pass })).status, 201);
});

test('hosts mark, flag late and unmark manually', async () => {
  await h.openFeatures();
  const semester = await h.semester();
  const host = await h.makeUser('brother');
  const event = await h.event(semester._id, { hosts: [host.id] });
  const brother = await h.makeUser('brother');
  const client = h.as(app, host);

  assert.equal((await client.put(`/events/${event._id}/attendance/${brother.id}`, {})).status, 200);
  const marked = await client.put(`/events/${event._id}/attendance/${brother.id}`, { late: true });
  assert.equal(marked.body.data.late, true);
  assert.equal(marked.body.data.method, 'manual');
  const roster = (await client.get(`/events/${event._id}/roster`)).body.data;
  assert.equal(roster.find((r) => r.id === brother.id).attendance.late, true);
  assert.equal((await client.delete(`/events/${event._id}/attendance/${brother.id}`)).status, 200);
  assert.equal(await h.EventAttendance.countDocuments({}), 0);
});
