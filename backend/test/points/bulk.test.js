const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { csvCell, toCsv } = require('../../src/points/csv');

let app;

before(async () => {
  app = await h.start();
});
after(h.stop);
beforeEach(h.reset);

test('pasted names match exact, case, alternate names and emails, and report the rest', async () => {
  await h.openFeatures();
  const admin = await h.makeUser('admin');
  const ada = await h.makeUser('brother', { firstName: 'Ada', lastName: 'Example' });
  const ben = await h.makeUser('brother', { firstName: 'Benjamin', lastName: 'Sample', altName: 'Ben, Benji' });
  const cam = await h.makeUser('pledge', { firstName: 'Camila', lastName: 'Placeholder', email: 'cam.p@example.com' });
  const dee = await h.makeUser('brother', { firstName: 'Dee', lastName: 'Twin' });
  await h.makeUser('brother', { firstName: 'Dee', lastName: 'Twin', email: 'other-dee@example.com' });
  const semester = await h.semester();

  const text = ['Ada Example', '  ada EXAMPLE ', '2. ben sample', 'CAM.P@example.com', 'Sample, Benji', 'Nobody Here', 'Dee Twin', '', 'Camila Q. Placeholder'].join('\n');
  const res = await h.as(app, admin).post(`/points/semesters/${semester._id}/match`, { text });
  assert.equal(res.status, 200, res.body.message);
  const { matched, unmatched, ambiguous, duplicates } = res.body.data;
  assert.deepEqual(matched.map((m) => m.userId), [ada.id, ben.id, cam.id]);
  assert.equal(matched[1].via, 'alternate name');
  assert.deepEqual(unmatched, ['Nobody Here']);
  assert.equal(ambiguous.length, 1);
  assert.equal(ambiguous[0].candidates.length, 2);
  assert.ok(ambiguous[0].candidates.some((c) => c.id === dee.id));
  assert.deepEqual(duplicates, ['ada EXAMPLE', 'Sample, Benji', 'Camila Q. Placeholder']);

  const apply = await h.as(app, admin).post('/points/entries', {
    semesterId: String(semester._id),
    batchId: h.batchId(),
    kind: 'bulk',
    userIds: matched.map((m) => m.userId),
    points: 10,
    reason: 'Philanthropy shift',
  });
  assert.equal(apply.status, 201);
  assert.equal(apply.body.data.added, 3);
  const entries = await h.PointsEntry.find({}).lean();
  assert.ok(entries.every((e) => e.source === 'bulk' && e.points === 10 && e.reason === 'Philanthropy shift'));
});

test('CSV cells that look like formulas are neutralised', () => {
  assert.equal(csvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('-2'), "'-2");
  assert.equal(csvCell('@cmd'), "'@cmd");
  assert.equal(csvCell('a, "b"'), '"a, ""b"""');
  assert.equal(csvCell(-20), '-20');
  assert.equal(csvCell(null), '');
  assert.equal(toCsv([['a', 1], ['=b', -1]]), "a,1\r\n'=b,-1\r\n");
});

test('the export escapes member names and lists categories', async () => {
  await h.openFeatures();
  const admin = await h.makeUser('admin');
  await h.makeUser('brother', { firstName: '=HYPERLINK("x")', lastName: 'Member', directory: { status: 'Active' } });
  const semester = await h.semester({ requirements: [{ status: 'Active', pointsNeeded: 10 }] });
  await h.category(semester._id, { name: 'Chapter' });
  const res = await h.as(app, admin).get(`/points/semesters/${semester._id}/export`);
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /text\/csv/);
  const lines = res.text.trim().split('\r\n');
  assert.equal(lines[0], 'Name,Email,Status,Tier,Total,Needed,Difference,Chapter');
  assert.ok(lines.some((l) => l.startsWith(`"'=HYPERLINK(""x"") Member"`) && l.endsWith(',Active,,0,10,-10,0')));
});
