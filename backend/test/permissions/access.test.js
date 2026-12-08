const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { start, stop, reset, makeUser, makeOwner, as, PermissionGroup } = require('./helpers');

let app;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(reset);

const ownerRoutes = (groupId, userId) => [
  ['get', '/registry'],
  ['get', '/groups'],
  ['post', '/groups', { name: 'Anything' }],
  ['post', '/groups/suggested'],
  ['put', `/groups/${groupId}`, { name: 'Renamed' }],
  ['delete', `/groups/${groupId}`],
  ['put', `/users/${userId}/role`, { role: 'admin' }],
  ['get', `/preview/${userId}`],
  ['get', '/audit'],
];

test('every panel route is owner only, and /me is open to every signed-in member', async () => {
  const owner = await makeOwner();
  const brother = await makeUser('brother');
  const group = await PermissionGroup.create({ name: 'Existing' });
  const routes = ownerRoutes(group._id, brother.id);
  const callers = [await makeUser('admin'), brother, await makeUser('pledge')];

  for (const caller of callers) {
    const client = as(app, caller);
    for (const [method, path, body] of routes) {
      const res = await client[method](path, body);
      assert.equal(res.status, 403, `${method} ${path} should be owner only`);
    }
    assert.equal((await client.get('/me')).status, 200);
  }
  for (const [method, path] of routes) {
    assert.equal((await request(app)[method](`/api/permissions${path}`)).status, 401);
  }

  const client = as(app, owner);
  for (const [method, path, body] of routes) {
    const res = await client[method](path, body);
    assert.ok(res.status < 400, `${method} ${path} returned ${res.status}: ${res.body.message}`);
  }
  assert.equal(await PermissionGroup.countDocuments({ name: 'Existing' }), 0);
});

test('the registry lists declared permissions and which ones groups can grant', async () => {
  const res = await as(app, await makeOwner()).get('/registry');
  const byKey = new Map(res.body.data.permissions.map((p) => [p.key, p]));
  assert.equal(byKey.get('rush.pis.manage').grantable, true);
  assert.equal(byKey.get('rush.pis.manage').neverPledge, true);
  assert.equal(byKey.get('rush.bidcom').grantable, false);
  assert.equal(byKey.get('rush.view').grantable, false);
  assert.equal(byKey.get('pledgeEd.dashboards').neverPledge, true);
  assert.equal(byKey.get('alumni.edit').grantable, true);
});

test('groups can only hold declared, grantable permissions and known members', async () => {
  const client = as(app, await makeOwner());
  assert.equal((await client.post('/groups', { name: 'Made up', permissions: ['rush.everything'] })).status, 400);
  assert.equal((await client.post('/groups', { name: 'Season scoped', permissions: ['rush.bidcom'] })).status, 400);
  assert.equal((await client.post('/groups', { name: 'Ghost', members: ['64b000000000000000000000'] })).status, 400);
  assert.equal((await client.post('/groups', { name: '' })).status, 400);
  assert.equal((await client.post('/groups', { name: 'Rush', permissions: ['rush.manage'] })).status, 201);
  assert.equal((await client.post('/groups', { name: 'rush ' })).status, 409);
});

test('suggested groups are created once, empty', async () => {
  const client = as(app, await makeOwner());
  const first = await client.post('/groups/suggested');
  assert.deepEqual(first.body.data.map((g) => g.name).sort(), ['Rush directorship', 'VPO']);
  assert.ok(first.body.data.every((g) => g.members.length === 0));
  const rush = first.body.data.find((g) => g.name === 'Rush directorship');
  assert.deepEqual([...rush.permissions].sort(), ['rush.manage', 'rush.pii', 'rush.pis.manage']);
  const second = await client.post('/groups/suggested');
  assert.equal(second.body.data.length, 2);
});
