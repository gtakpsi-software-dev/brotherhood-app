const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { awardPoints } = require('../../src/points/ledger');

let app;

before(async () => {
  app = await h.start();
});
after(h.stop);
beforeEach(h.reset);

const rowFor = (table, id) => table.rows.find((r) => r.id === id);

test('attendance and entries add up, caps apply, voided entries drop out', async () => {
  await h.openFeatures();
  const admin = await h.makeUser('admin');
  const brother = await h.makeUser('brother', { directory: { status: 'Active', tier: 'Gold' } });
  const semester = await h.semester({ requirements: [{ status: 'Active', pointsNeeded: 50 }] });
  const chapter = await h.category(semester._id, { name: 'Chapter', cap: 25 });
  const word = await h.category(semester._id, { name: 'Word', cap: null });
  for (let i = 0; i < 3; i += 1) {
    const event = await h.event(semester._id, { name: `Chapter ${i + 1}`, categoryId: chapter._id, points: 10 });
    await h.EventAttendance.create({ eventId: event._id, userId: brother.id, method: 'manual' });
  }
  const client = h.as(app, admin);
  const id = String(semester._id);
  const add = (body) => client.post('/points/entries', { semesterId: id, batchId: h.batchId(), userIds: [brother.id], ...body });

  assert.equal((await add({ categoryId: String(word._id), points: 10, reason: 'Word of the week' })).status, 201);
  assert.equal((await add({ categoryId: String(chapter._id), points: -5, reason: 'Left early' })).status, 201);
  const mistake = await add({ points: 40, reason: 'Typo' });
  assert.equal(mistake.status, 201);

  let table = (await client.get('/points/table')).body.data;
  let row = rowFor(table, brother.id);
  assert.equal(row.cells[String(chapter._id)], 20);
  assert.equal(row.cells[String(word._id)], 10);
  assert.equal(row.cells.other, 40);
  assert.equal(row.total, 70);
  assert.equal(row.needed, 50);
  assert.equal(row.difference, 20);
  assert.equal(row.tier, 'Gold');

  const entry = await h.PointsEntry.findOne({ reason: 'Typo' }).lean();
  assert.equal((await client.post(`/points/entries/${entry._id}/void`, {})).status, 400);
  assert.equal((await client.post(`/points/entries/${entry._id}/void`, { reason: 'Entered twice' })).status, 200);
  assert.equal((await client.post(`/points/entries/${entry._id}/void`, { reason: 'Again' })).status, 409);
  assert.equal(await h.PointsEntry.countDocuments({}), 3);

  table = (await client.get('/points/table')).body.data;
  row = rowFor(table, brother.id);
  assert.equal(row.cells.other, undefined);
  assert.equal(row.total, 30);
  assert.equal(row.difference, -20);

  const cell = (await client.get(`/points/semesters/${id}/members/${brother.id}?category=${chapter._id}`)).body.data;
  assert.equal(cell.attended.length, 3);
  assert.equal(cell.entries.length, 1);
  assert.equal(cell.cell, 20);

  const me = (await h.as(app, brother).get('/points/me')).body.data;
  assert.equal(me.total, 30);
  assert.equal(me.needed, 50);
  assert.equal(me.categories.find((c) => c.name === 'Chapter').capped, true);
  assert.equal(me.adjustments.some((a) => a.reason === 'Typo'), false);
  assert.equal(me.attended.length, 3);
});

test('requirements follow each status and pledges', async () => {
  await h.openFeatures();
  const admin = await h.makeUser('admin');
  const active = await h.makeUser('brother', { directory: { status: 'Active' } });
  const leave = await h.makeUser('brother', { directory: { status: 'LoA' } });
  const pledge = await h.makeUser('pledge');
  const none = await h.makeUser('brother');
  await h.semester({
    requirements: [
      { status: 'Active', pointsNeeded: 30 },
      { status: 'LoA', pointsNeeded: 0 },
      { status: 'Pledge', pointsNeeded: 12 },
    ],
  });
  const table = (await h.as(app, admin).get('/points/table')).body.data;
  assert.deepEqual([active, leave, pledge, none].map((u) => rowFor(table, u.id).needed), [30, 0, 12, null]);
  assert.equal(rowFor(table, leave.id).difference, 0);
  assert.equal(rowFor(table, pledge.id).status, 'Pledge');
  assert.equal(rowFor(table, none.id).difference, null);
});

test('setting a total adds the difference as one entry', async () => {
  await h.openFeatures();
  const admin = await h.makeUser('admin');
  const brother = await h.makeUser('brother');
  const semester = await h.semester();
  const client = h.as(app, admin);
  const body = { semesterId: String(semester._id), userId: brother.id, total: 120, reason: 'Matches the sheet', batchId: h.batchId() };
  assert.equal((await client.post('/points/entries/total', body)).status, 201);
  assert.equal((await client.post('/points/entries/total', body)).status, 400);
  assert.equal((await client.post('/points/entries/total', { ...body, total: 100, batchId: h.batchId() })).status, 201);
  const row = rowFor((await client.get('/points/table')).body.data, brother.id);
  assert.equal(row.total, 100);
});

test('the same request id never adds twice', async () => {
  await h.openFeatures();
  const admin = await h.makeUser('admin');
  const brother = await h.makeUser('brother');
  const semester = await h.semester();
  const body = { semesterId: String(semester._id), batchId: h.batchId(), userIds: [brother.id], points: 15, reason: 'Tabling' };
  assert.equal((await h.as(app, admin).post('/points/entries', body)).body.data.added, 1);
  assert.equal((await h.as(app, admin).post('/points/entries', body)).body.data.added, 0);
  assert.equal(await h.PointsEntry.countDocuments({}), 1);
});

test('directorship points are title times multiplier times base', async () => {
  await h.openFeatures();
  const admin = await h.makeUser('admin');
  const brother = await h.makeUser('brother');
  const semester = await h.semester();
  const res = await h.as(app, admin).post('/points/entries', {
    semesterId: String(semester._id),
    batchId: h.batchId(),
    kind: 'directorship',
    userIds: [brother.id],
    directorship: { title: 'Director', multiplier: 1.5, base: 40 },
  });
  assert.equal(res.status, 201, res.body.message);
  const entry = await h.PointsEntry.findOne({}).lean();
  assert.equal(entry.points, 60);
  assert.equal(entry.source, 'directorship');
  assert.match(entry.reason, /Director \(1\.5 × 40\)/);
});

test('awardPoints is idempotent by source, sourceId and member', async () => {
  const brother = await h.makeUser('brother');
  const semester = await h.semester();
  const pis = await h.category(semester._id, { name: 'PIS' });
  const args = { userId: brother.id, categoryName: 'pis', points: 50, source: 'pis', sourceId: 'interview-1', reason: 'PIS interview' };
  const first = await awardPoints(args);
  const second = await awardPoints({ ...args, points: 999 });
  assert.equal(String(first._id), String(second._id));
  assert.equal(second.points, 50);
  assert.equal(String(first.categoryId), String(pis._id));
  assert.equal(String(first.semesterId), String(semester._id));
  await awardPoints({ ...args, sourceId: 'interview-2' });
  await Promise.all([awardPoints({ ...args, sourceId: 'interview-3' }), awardPoints({ ...args, sourceId: 'interview-3' })]);
  assert.equal(await h.PointsEntry.countDocuments({}), 3);
  await assert.rejects(awardPoints({ ...args, source: 'manual' }));
});

test('categories copy from last semester and used ones stay', async () => {
  await h.openFeatures();
  const admin = await h.makeUser('admin');
  const client = h.as(app, admin);
  const old = await h.semester({ term: 'Fall', year: 2026, status: 'closed', requirements: [{ status: 'Active', pointsNeeded: 5 }] });
  await h.category(old._id, { name: 'Chapter', order: 0, cap: 100 });
  await h.category(old._id, { name: 'Workshops', order: 1 });
  const next = (await client.post('/points/semesters', { term: 'Spring', year: 2027 })).body.data;
  const seeded = await client.post(`/points/semesters/${next.id}/seed`);
  assert.equal(seeded.status, 200, seeded.body.message);
  assert.deepEqual(seeded.body.data.categories.map((c) => c.name), ['Chapter', 'Workshops']);
  assert.equal(seeded.body.data.categories[0].cap, 100);
  assert.equal((await client.post(`/points/semesters/${next.id}/seed`)).status, 409);
  const semesters = (await client.get('/points/semesters')).body.data.semesters;
  assert.equal(semesters.find((s) => s.id === next.id).requirements[0].pointsNeeded, 5);

  const [chapter, workshops] = seeded.body.data.categories;
  await h.event(next.id, { categoryId: chapter.id });
  const removeUsed = await client.put(`/points/semesters/${next.id}/categories`, { categories: [workshops] });
  assert.equal(removeUsed.status, 409);
  const saved = await client.put(`/points/semesters/${next.id}/categories`, {
    categories: [{ ...chapter, name: 'Chapter meetings' }, { name: 'Socials', type: 'Other', defaultPoints: 5, cap: null, notes: '' }],
  });
  assert.equal(saved.status, 200, saved.body.message);
  assert.deepEqual(saved.body.data.map((c) => c.name), ['Chapter meetings', 'Socials']);
});
