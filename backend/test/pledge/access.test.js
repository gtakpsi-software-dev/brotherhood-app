const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

let app;

before(async () => {
  app = await h.start();
});
after(h.stop);
beforeEach(h.reset);

const cast = async () => {
  const owner = await h.makeOwner();
  const people = {
    pledge: await h.makeUser('pledge'),
    otherPledge: await h.makeUser('pledge'),
    groupedPledge: await h.makeUser('pledge'),
    brother: await h.makeUser('brother'),
    listedScribe: await h.makeUser('brother'),
    groupScribe: await h.makeUser('brother'),
    groupManager: await h.makeUser('brother'),
    pledgeEd: await h.makeUser('brother', { pledgeEd: true }),
    admin: await h.makeUser('admin'),
  };
  await h.grant(app, owner, 'Scribes', ['pledgeProgram.scribe'], [people.groupScribe]);
  await h.grant(app, owner, 'Program leads', ['pledgeProgram.manage', 'pledgeProgram.scribe'], [people.groupManager, people.groupedPledge]);
  return people;
};

const expect = async (people, call, statuses) => {
  for (const [who, status] of Object.entries(statuses)) {
    const res = await call(h.as(app, people[who]));
    assert.equal(res.status, status, `${who}: ${res.status} ${res.body?.message || ''}`);
  }
};

const NOT_MANAGERS = { pledge: 403, groupedPledge: 403, brother: 403, listedScribe: 403, groupScribe: 403 };
const MANAGERS = ['pledgeEd', 'groupManager', 'admin'];

const setup = async (people) => {
  await h.term();
  const pledgeEd = h.as(app, people.pledgeEd);
  const task = (await pledgeEd.post('/pledge-program/tasks', { title: 'Weekly brief', submission: 'text', audience: 'selected', pledgeIds: [people.pledge.id] })).body.data;
  const session = (await pledgeEd.post('/pledge-program/sessions', { title: 'Midterm: resumes', kind: 'resume', scribeIds: [people.listedScribe.id], status: 'live' })).body.data;
  const round = (await pledgeEd.post('/pledge-program/mock/rounds', { title: 'Brother application' })).body.data;
  const tracker = (await pledgeEd.post(`/pledge-program/mock/rounds/${round.id}/pairs`, { pledgeId: people.pledge.id, brotherId: people.brother.id })).body.data;
  return { task, session, round, pair: tracker.pairs[0] };
};

test('the switch starts with admins only', async () => {
  await h.term();
  const brother = await h.makeUser('brother');
  const admin = await h.makeUser('admin');
  assert.equal((await h.as(app, brother).get('/pledge-program/access')).status, 404);
  assert.equal((await h.as(app, admin).get('/pledge-program/access')).status, 200);
});

test('the registry declares both permissions and keeps them from pledges', async () => {
  const res = await h.as(app, await h.makeOwner()).get('/permissions/registry');
  const byKey = new Map(res.body.data.permissions.map((p) => [p.key, p]));
  for (const key of ['pledgeProgram.manage', 'pledgeProgram.scribe']) {
    assert.ok(byKey.get(key)?.label, `${key} has a label`);
    assert.equal(byKey.get(key).neverPledge, true);
    assert.equal(byKey.get(key).grantable, true);
  }
});

test('access reports who can manage and scribe, and never a pledge', async () => {
  await h.openFeatures();
  const people = await cast();
  await h.term();
  const access = async (who) => (await h.as(app, people[who]).get('/pledge-program/access')).body.data;
  for (const who of MANAGERS) assert.equal((await access(who)).canManage, true, who);
  assert.equal((await access('groupScribe')).canScribe, true);
  assert.equal((await access('groupScribe')).canManage, false);
  assert.equal((await access('brother')).canScribe, false);
  for (const who of ['pledge', 'groupedPledge']) {
    const a = await access(who);
    assert.equal(a.canManage, false, who);
    assert.equal(a.canScribe, false, who);
    assert.equal(a.isPledge, true, who);
  }
});

test('every manage route is closed to pledges, brothers and scribes', async () => {
  await h.openFeatures();
  const people = await cast();
  const { task, session, round, pair } = await setup(people);
  const routes = [
    (c) => c.get('/pledge-program/overview'),
    (c) => c.get('/pledge-program/people'),
    (c) => c.get('/pledge-program/tasks'),
    (c) => c.get('/pledge-program/tasks/grid'),
    (c) => c.post('/pledge-program/tasks', { title: 'Another' }),
    (c) => c.put(`/pledge-program/tasks/${task.id}`, { title: 'Renamed', submission: 'text', audience: 'selected', pledgeIds: [people.pledge.id] }),
    (c) => c.post(`/pledge-program/tasks/${task.id}/archive`, { archived: false }),
    (c) => c.post(`/pledge-program/tasks/${task.id}/duplicate`),
    (c) => c.delete(`/pledge-program/tasks/${task.id}/attachment`),
    (c) => c.get('/pledge-program/sessions'),
    (c) => c.post('/pledge-program/sessions', { title: 'Cold calls' }),
    (c) => c.put(`/pledge-program/sessions/${session.id}`, { showNotes: false }),
    (c) => c.put(`/pledge-program/sessions/${session.id}/current`, { pledgeId: people.pledge.id }),
    (c) => c.put(`/pledge-program/sessions/${session.id}/sheets/${people.pledge.id}/summary`, { text: 'Clear and concise.' }),
    (c) => c.post(`/pledge-program/sessions/${session.id}/sheets/${people.pledge.id}/release`, { released: false }),
    (c) => c.post(`/pledge-program/sessions/${session.id}/release`),
    (c) => c.get('/pledge-program/mock/rounds'),
    (c) => c.post('/pledge-program/mock/rounds', { title: 'Second round' }),
    (c) => c.get(`/pledge-program/mock/rounds/${round.id}`),
    (c) => c.put(`/pledge-program/mock/rounds/${round.id}`, { title: 'Renamed round' }),
    (c) => c.post(`/pledge-program/mock/rounds/${round.id}/match`, { text: 'Sample Member1, Sample Member4' }),
    (c) => c.post(`/pledge-program/mock/rounds/${round.id}/pairs/bulk`, { pairs: [{ pledgeId: people.otherPledge.id, brotherId: people.brother.id }] }),
    (c) => c.post(`/pledge-program/mock/rounds/${round.id}/release`),
    (c) => c.put(`/pledge-program/mock/pairs/${pair.id}`, { notes: 'Consulting' }),
    (c) => c.post(`/pledge-program/mock/pairs/${pair.id}/release`, { released: false }),
  ];
  for (const route of routes) {
    await expect(people, route, NOT_MANAGERS);
    for (const who of MANAGERS) {
      const res = await route(h.as(app, people[who]));
      assert.ok(res.status < 300 || res.status === 409, `${who}: ${res.status} ${res.body?.message || ''}`);
    }
  }
  await expect(people, (c) => c.post(`/pledge-program/mock/rounds/${round.id}/pairs`, { pledgeId: people.groupedPledge.id, brotherId: people.brother.id }), { ...NOT_MANAGERS, admin: 201 });
  await expect(people, (c) => c.delete(`/pledge-program/mock/pairs/${pair.id}`), { ...NOT_MANAGERS, admin: 200 });
  await expect(people, (c) => c.delete(`/pledge-program/sessions/${session.id}`), { ...NOT_MANAGERS, pledgeEd: 200 });
  await expect(people, (c) => c.delete(`/pledge-program/mock/rounds/${round.id}`), { ...NOT_MANAGERS, groupManager: 200 });
});

test('pledges see only their own tasks and home', async () => {
  await h.openFeatures();
  const people = await cast();
  const { task } = await setup(people);
  await expect(people, (c) => c.get(`/pledge-program/tasks/${task.id}`), { pledge: 200, otherPledge: 404, brother: 403, groupScribe: 403, pledgeEd: 200 });
  await expect(people, (c) => c.put(`/pledge-program/tasks/${task.id}/submission`, { text: 'My reflection.' }), { otherPledge: 404, brother: 403, pledgeEd: 403, pledge: 200 });
  await expect(people, (c) => c.get('/pledge-program/me'), { pledge: 200, brother: 403, pledgeEd: 403, admin: 403 });
  const mine = (await h.as(app, people.pledge).get('/pledge-program/me')).body.data;
  const theirs = (await h.as(app, people.otherPledge).get('/pledge-program/me')).body.data;
  assert.deepEqual(mine.tasks.map((t) => t.title), ['Weekly brief']);
  assert.equal(mine.tasks[0].status, 'submitted');
  assert.equal(mine.mock.length, 1);
  assert.deepEqual(theirs.tasks, []);
  assert.deepEqual(theirs.mock, []);
});

test('brothers reach only their own pairings', async () => {
  await h.openFeatures();
  const people = await cast();
  const { pair } = await setup(people);
  await expect(people, (c) => c.get(`/pledge-program/mock/pairs/${pair.id}`), { brother: 200, listedScribe: 403, groupScribe: 403, pledge: 403, pledgeEd: 200 });
  await expect(people, (c) => c.put(`/pledge-program/mock/pairs/${pair.id}/status`, { status: 'scheduled' }), { listedScribe: 403, pledge: 403, brother: 200 });
  await expect(people, (c) => c.put(`/pledge-program/mock/pairs/${pair.id}/feedback`, { answers: {} }), { listedScribe: 403, pledge: 403, pledgeEd: 403, admin: 403 });
  const listed = (await h.as(app, people.brother).get('/pledge-program/brother')).body.data;
  assert.equal(listed.mock.length, 1);
  assert.equal((await h.as(app, people.listedScribe).get('/pledge-program/brother')).body.data.mock.length, 0);
  await expect(people, (c) => c.get('/pledge-program/brother'), { pledge: 403, brother: 200 });
});

test('scribes reach only the sessions they are on, and pledges never scribe', async () => {
  await h.openFeatures();
  const people = await cast();
  const { session } = await setup(people);
  const other = (await h.as(app, people.pledgeEd).post('/pledge-program/sessions', { title: 'Presentations', kind: 'presentation', status: 'live' })).body.data;
  const draft = (await h.as(app, people.pledgeEd).post('/pledge-program/sessions', { title: 'Later', scribeIds: [people.listedScribe.id] })).body.data;
  const sheet = (id) => `/pledge-program/sessions/${id}/sheets/${people.pledge.id}`;
  await expect(people, (c) => c.get(`/pledge-program/sessions/${session.id}`), { listedScribe: 200, groupScribe: 200, brother: 403, pledge: 403, groupedPledge: 403, groupManager: 200 });
  await expect(people, (c) => c.get(`/pledge-program/sessions/${other.id}`), { listedScribe: 403, groupScribe: 200, brother: 403 });
  await expect(people, (c) => c.get(`/pledge-program/sessions/${draft.id}`), { listedScribe: 403, groupScribe: 403, pledgeEd: 200 });
  await expect(people, (c) => c.get(sheet(session.id)), { listedScribe: 200, pledge: 403, groupedPledge: 403, brother: 403 });
  await expect(people, (c) => c.post(`${sheet(session.id)}/lease/doneWell`), { pledge: 403, groupedPledge: 403, brother: 403, listedScribe: 200 });
  await expect(people, (c) => c.post(`${sheet(other.id)}/lease/doneWell`), { listedScribe: 403, groupScribe: 200 });
  const scribing = (await h.as(app, people.listedScribe).get('/pledge-program/brother')).body.data.sessions;
  assert.deepEqual(scribing.map((s) => s.title), ['Midterm: resumes']);
  const pledgeRes = await h.as(app, people.pledgeEd).put(`/pledge-program/sessions/${session.id}`, { scribeIds: [people.pledge.id] });
  assert.equal(pledgeRes.status, 400);
});

test('closed sessions are read only for scribes', async () => {
  await h.openFeatures();
  const people = await cast();
  const { session } = await setup(people);
  await h.as(app, people.pledgeEd).put(`/pledge-program/sessions/${session.id}`, { status: 'closed' });
  const sheet = `/pledge-program/sessions/${session.id}/sheets/${people.pledge.id}`;
  await expect(people, (c) => c.get(sheet), { listedScribe: 200 });
  await expect(people, (c) => c.post(`${sheet}/lease/doneWell`), { listedScribe: 409, pledgeEd: 200 });
});
