const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;

before(async () => {
  app = await h.start();
});
after(h.stop);
beforeEach(h.reset);

const ANSWERS = { type: 'Behavioral', preparation: 4, communication: 5, depth: 3, overall: 4, doneWell: 'Clear STAR stories.', improve: 'Research the firm more.', hire: true };

const cast = async (round = {}) => {
  await h.openFeatures();
  await h.term();
  const people = {
    pledgeEd: await h.makeUser('brother', { pledgeEd: true }),
    brother: await h.makeUser('brother', { firstName: 'Avery', lastName: 'Placeholder' }),
    other: await h.makeUser('brother', { firstName: 'Blake', lastName: 'Example' }),
    pledge: await h.makeUser('pledge', { firstName: 'Casey', lastName: 'Sample' }),
    second: await h.makeUser('pledge', { firstName: 'Drew', lastName: 'Testcase' }),
  };
  const res = await h.as(app, people.pledgeEd).post('/pledge-program/mock/rounds', { title: 'Brother application', ...round });
  assert.equal(res.status, 201, res.body.message);
  people.round = res.body.data;
  const tracker = (await h.as(app, people.pledgeEd).post(`/pledge-program/mock/rounds/${people.round.id}/pairs`, { pledgeId: people.pledge.id, brotherId: people.brother.id, notes: 'Investment banking' })).body.data;
  people.pair = tracker.pairs[0];
  return people;
};

const feedback = (who, pair, answers = ANSWERS) => h.as(app, who).put(`/pledge-program/mock/pairs/${pair.id}/feedback`, { answers });

test('rounds start with the standard form', async () => {
  const people = await cast();
  assert.deepEqual(people.round.formQuestions.map((q) => q.key), ['type', 'preparation', 'communication', 'depth', 'overall', 'doneWell', 'improve', 'hire']);
  assert.equal(people.round.formQuestions.find((q) => q.key === 'hire').required, false);
});

test('only the paired brother sends feedback, which marks the interview done once', async () => {
  const people = await cast({ points: 50, dueAt: new Date(Date.now() - h.HOUR).toISOString() });
  await h.pointsSemester();
  assert.equal((await feedback(people.other, people.pair)).status, 403);
  assert.equal((await feedback(people.pledgeEd, people.pair)).status, 403);
  assert.equal((await feedback(people.pledge, people.pair)).status, 403);

  const before = (await h.as(app, people.pledgeEd).get(`/pledge-program/mock/rounds/${people.round.id}`)).body.data;
  assert.equal(before.pairs[0].overdue, true);
  assert.equal(before.counts.overdue, 1);

  assert.equal((await feedback(people.brother, people.pair, { ...ANSWERS, preparation: 9 })).status, 400);
  assert.equal((await feedback(people.brother, people.pair, { ...ANSWERS, type: 'Case' })).status, 400);
  assert.equal((await feedback(people.brother, people.pair, { ...ANSWERS, extra: 'x' })).status, 400);
  const missing = await feedback(people.brother, people.pair, { type: 'Technical' });
  assert.equal(missing.status, 400);
  assert.match(missing.body.message, /Preparation/);

  const first = await feedback(people.brother, people.pair);
  assert.equal(first.status, 200, first.body.message);
  assert.equal(first.body.data.status, 'done');
  const again = await feedback(people.brother, people.pair, { ...ANSWERS, overall: 5 });
  assert.equal(again.status, 200);
  assert.equal(again.body.data.answers.overall, 5);
  assert.equal(again.body.data.submittedAt, first.body.data.submittedAt);

  const entries = await h.PointsEntry.find({}).lean();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].source, 'mockInterview');
  assert.equal(entries[0].points, 50);
  assert.equal(String(entries[0].userId), people.pledge.id);

  const after = (await h.as(app, people.pledgeEd).get(`/pledge-program/mock/rounds/${people.round.id}`)).body.data;
  assert.equal(after.counts.done, 1);
  assert.equal(after.counts.overdue, 0);
  assert.deepEqual(after.brothers.map((b) => [b.brother.name, b.assigned, b.done]), [['Avery Placeholder', 1, 1]]);
  assert.equal((await h.as(app, people.brother).put(`/pledge-program/mock/pairs/${people.pair.id}/status`, { status: 'scheduled' })).status, 409);
});

test('brothers mark interviews scheduled and see only their pledges', async () => {
  const people = await cast();
  const scheduled = await h.as(app, people.brother).put(`/pledge-program/mock/pairs/${people.pair.id}/status`, { status: 'scheduled' });
  assert.equal(scheduled.body.data.status, 'scheduled');
  const mine = (await h.as(app, people.brother).get('/pledge-program/brother')).body.data.mock;
  assert.deepEqual(mine.map((m) => [m.pledge.name, m.status, m.notes]), [['Casey Sample', 'scheduled', 'Investment banking']]);
  assert.deepEqual((await h.as(app, people.other).get('/pledge-program/brother')).body.data.mock, []);
});

test('pledges see their brother right away and the feedback only after release', async () => {
  const people = await cast();
  const mine = async () => (await h.as(app, people.pledge).get('/pledge-program/me')).body.data.mock;
  assert.equal((await mine())[0].brother.name, 'Avery Placeholder');
  assert.equal((await mine())[0].feedback, null);

  assert.equal((await h.as(app, people.pledgeEd).post(`/pledge-program/mock/pairs/${people.pair.id}/release`)).status, 400);
  await feedback(people.brother, people.pair);
  assert.equal((await mine())[0].status, 'done');
  assert.equal((await mine())[0].feedback, null);

  const released = await h.as(app, people.pledgeEd).post(`/pledge-program/mock/rounds/${people.round.id}/release`);
  assert.equal(released.body.data.released, 1);
  const seen = (await mine())[0];
  assert.equal(seen.feedback.find((q) => q.key === 'doneWell').value, 'Clear STAR stories.');
  assert.equal(seen.feedback.find((q) => q.key === 'hire').value, true);
  assert.equal((await feedback(people.brother, people.pair)).status, 409);
  assert.deepEqual((await h.as(app, people.second).get('/pledge-program/me')).body.data.mock, []);
});

test('bulk pairs match names loosely and report the lines that did not match', async () => {
  const people = await cast();
  const pledgeEd = h.as(app, people.pledgeEd);
  const text = [
    'Drew Testcase, Blake Example, Consulting',
    'casey sample; avery placeholder',
    'Nobody Known, Blake Example',
    'Drew Testcase, Someone Else',
    'Drew Testcase - Avery Placeholder',
    'just one name',
  ].join('\n');
  const preview = (await pledgeEd.post(`/pledge-program/mock/rounds/${people.round.id}/match`, { text })).body.data;
  assert.deepEqual(
    preview.pairs.map((p) => [p.pledge.name, p.brother.name, p.notes, p.existing]),
    [
      ['Drew Testcase', 'Blake Example', 'Consulting', false],
      ['Casey Sample', 'Avery Placeholder', '', true],
    ]
  );
  assert.deepEqual(
    preview.problems.map((p) => p.line),
    ['Nobody Known, Blake Example', 'Drew Testcase, Someone Else', 'Drew Testcase - Avery Placeholder', 'just one name']
  );
  assert.match(preview.problems[0].reason, /No active pledge matches "Nobody Known"/);
  assert.match(preview.problems[1].reason, /No active brother matches "Someone Else"/);
  assert.match(preview.problems[2].reason, /more than one line/);

  const saved = await pledgeEd.post(`/pledge-program/mock/rounds/${people.round.id}/pairs/bulk`, {
    pairs: preview.pairs.map((p) => ({ pledgeId: p.pledge.id, brotherId: p.brother.id, notes: p.notes })),
  });
  assert.equal(saved.status, 200, saved.body.message);
  assert.equal(saved.body.data.saved, 2);
  assert.equal(await h.MockInterviewPair.countDocuments({ roundId: people.round.id }), 2);
  assert.deepEqual(saved.body.data.tracker.unpaired, []);

  await feedback(people.brother, people.pair);
  const locked = await pledgeEd.post(`/pledge-program/mock/rounds/${people.round.id}/pairs/bulk`, { pairs: [{ pledgeId: people.pledge.id, brotherId: people.other.id }] });
  assert.equal(locked.body.data.skipped, 1);
  const pair = await h.MockInterviewPair.findById(people.pair.id).lean();
  assert.equal(String(pair.brotherId), people.brother.id);
  assert.equal((await pledgeEd.post(`/pledge-program/mock/rounds/${people.round.id}/match`, { text: 'Casey Sample, Drew Testcase' })).body.data.problems.length, 1);
});

test('a pledge has one pairing per round and pairings need a pledge and a brother', async () => {
  const people = await cast();
  const pledgeEd = h.as(app, people.pledgeEd);
  const path = `/pledge-program/mock/rounds/${people.round.id}/pairs`;
  assert.equal((await pledgeEd.post(path, { pledgeId: people.pledge.id, brotherId: people.other.id })).status, 409);
  assert.equal((await pledgeEd.post(path, { pledgeId: people.brother.id, brotherId: people.other.id })).status, 400);
  assert.equal((await pledgeEd.post(path, { pledgeId: people.second.id, brotherId: people.pledge.id })).status, 400);
  await feedback(people.brother, people.pair);
  assert.equal((await pledgeEd.delete(`/pledge-program/mock/pairs/${people.pair.id}`)).status, 409);
  assert.equal((await pledgeEd.put(`/pledge-program/mock/rounds/${people.round.id}`, { formQuestions: [{ key: 'only', label: 'Only', type: 'text' }] })).status, 409);
  assert.equal((await pledgeEd.delete(`/pledge-program/mock/rounds/${people.round.id}`)).status, 409);
});
