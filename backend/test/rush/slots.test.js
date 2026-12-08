const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, setRushAudience, as, intake } = require('./helpers');

let app;
let admin;
let seasonId;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  admin = as(app, await makeUser('admin'));
  seasonId = (await admin.post('/seasons', { term: 'Spring', year: 2027 })).body.data.id;
});

const generate = (body) =>
  admin.post(`/seasons/${seasonId}/slots/generate`, { lengthMinutes: 30, capacity: 12, ...body });

const starts = (slots) => slots.map((s) => new Date(s.startsAt).toISOString());

test('slots are generated in America/New_York wall time', async () => {
  const res = await generate({ date: '2027-02-05', startTime: '12:00', endTime: '18:00' });
  assert.equal(res.status, 201, res.body.message);
  assert.equal(res.body.data.created, 12);
  const slots = res.body.data.slots;
  assert.equal(slots.length, 12);
  assert.equal(new Date(slots[0].startsAt).toISOString(), '2027-02-05T17:00:00.000Z');
  assert.equal(new Date(slots[11].endsAt).toISOString(), '2027-02-05T23:00:00.000Z');
  assert.ok(slots.every((s) => s.capacity === 12 && s.booked === 0 && !s.closed && !s.fallback));

  const stored = await intake().db.collection('pisslots').findOne({ seasonId: String(seasonId) });
  assert.deepEqual(Object.keys(stored).sort(), ['_id', 'booked', 'capacity', 'closed', 'endsAt', 'fallback', 'seasonId', 'startsAt']);
});

test('slots across the spring-forward gap keep real lengths', async () => {
  const res = await generate({ date: '2027-03-14', startTime: '01:00', endTime: '04:00' });
  assert.equal(res.status, 201, res.body.message);
  assert.deepEqual(starts(res.body.data.slots), [
    '2027-03-14T06:00:00.000Z',
    '2027-03-14T06:30:00.000Z',
    '2027-03-14T07:00:00.000Z',
    '2027-03-14T07:30:00.000Z',
  ]);
});

test('slots across the fall-back hour cover the repeated hour once each', async () => {
  const res = await generate({ date: '2027-11-07', startTime: '00:00', endTime: '03:00', lengthMinutes: 60 });
  assert.equal(res.status, 201, res.body.message);
  assert.deepEqual(starts(res.body.data.slots), [
    '2027-11-07T04:00:00.000Z',
    '2027-11-07T05:00:00.000Z',
    '2027-11-07T06:00:00.000Z',
    '2027-11-07T07:00:00.000Z',
  ]);
});

test('fallback flag, duplicates skipped, bad ranges refused', async () => {
  const first = await generate({ date: '2027-02-06', startTime: '18:00', endTime: '22:00', capacity: 2, fallback: true });
  assert.equal(first.body.data.created, 8);
  assert.ok(first.body.data.slots.every((s) => s.fallback && s.capacity === 2));
  const again = await generate({ date: '2027-02-06', startTime: '18:00', endTime: '22:00' });
  assert.equal(again.body.data.created, 0);
  assert.equal(again.body.data.skipped, 8);

  assert.equal((await generate({ date: '2027-02-06', startTime: '18:00', endTime: '17:00' })).status, 400);
  assert.equal((await generate({ date: '2027-02-30', startTime: '10:00', endTime: '11:00' })).status, 400);
  assert.equal((await generate({ date: '2027-02-06', startTime: '10:00', endTime: '10:20' })).status, 400);
  assert.equal((await generate({ date: '2027-02-06', startTime: '10:00', endTime: '11:00', capacity: 0 })).status, 400);
});

test('capacity never goes below booked', async () => {
  const [slot] = (await generate({ date: '2027-02-05', startTime: '12:00', endTime: '12:30' })).body.data.slots;
  await intake().Slot.updateOne({ _id: slot.id }, { $set: { booked: 3 } });

  const low = await admin.patch(`/slots/${slot.id}`, { capacity: 2 });
  assert.equal(low.status, 409);
  assert.equal((await intake().Slot.findById(slot.id).lean()).capacity, 12);

  const ok = await admin.patch(`/slots/${slot.id}`, { capacity: 3, closed: true, fallback: true });
  assert.equal(ok.status, 200);
  assert.deepEqual([ok.body.data.capacity, ok.body.data.booked, ok.body.data.closed, ok.body.data.fallback], [3, 3, true, true]);

  assert.equal((await admin.patch(`/slots/${slot.id}`, { booked: 0 })).status, 400);
  assert.equal((await admin.patch(`/slots/${slot.id}`, {})).status, 400);
});

test('only empty slots can be deleted', async () => {
  const [busy, empty] = (await generate({ date: '2027-02-05', startTime: '12:00', endTime: '13:00' })).body.data.slots;
  await intake().Slot.updateOne({ _id: busy.id }, { $set: { booked: 1 } });

  assert.equal((await admin.delete(`/slots/${busy.id}`)).status, 409);
  assert.ok(await intake().Slot.exists({ _id: busy.id }));
  assert.equal((await admin.delete(`/slots/${empty.id}`)).status, 200);
  assert.equal((await admin.delete(`/slots/${empty.id}`)).status, 404);

  const list = await admin.get(`/seasons/${seasonId}/slots`);
  assert.deepEqual(list.body.data.map((s) => s.id), [busy.id]);
});

test('slots of a season the brother does not manage are off limits', async () => {
  const [slot] = (await generate({ date: '2027-02-05', startTime: '12:00', endTime: '12:30' })).body.data.slots;
  await setRushAudience('everyone');
  const brother = as(app, await makeUser('brother'));
  assert.equal((await brother.patch(`/slots/${slot.id}`, { closed: true })).status, 403);
  assert.equal((await brother.delete(`/slots/${slot.id}`)).status, 403);
  assert.equal((await brother.get(`/seasons/${seasonId}/slots`)).status, 403);
});
