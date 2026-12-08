const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, makeOwner, as, User, PermissionAudit } = require('./helpers');

let app;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(reset);

const roleOf = async (id) => (await User.findById(id).lean()).role;

test('the owner promotes and demotes admins', async () => {
  const owner = as(app, await makeOwner());
  const brother = await makeUser('brother');
  const up = await owner.put(`/users/${brother.id}/role`, { role: 'admin' });
  assert.equal(up.status, 200);
  assert.equal(up.body.data.role, 'admin');
  assert.equal(await roleOf(brother.id), 'admin');
  assert.equal((await owner.put(`/users/${brother.id}/role`, { role: 'brother' })).status, 200);
  assert.equal(await roleOf(brother.id), 'brother');
});

test('admins cannot promote or demote anyone', async () => {
  const admin = as(app, await makeUser('admin'));
  const brother = await makeUser('brother');
  const other = await makeUser('admin');
  assert.equal((await admin.put(`/users/${brother.id}/role`, { role: 'admin' })).status, 403);
  assert.equal((await admin.put(`/users/${other.id}/role`, { role: 'brother' })).status, 403);
  assert.equal(await roleOf(brother.id), 'brother');
  assert.equal(await roleOf(other.id), 'admin');
});

test('role changes reject pledges, unregistered members and unknown roles', async () => {
  const owner = as(app, await makeOwner());
  const pledge = await makeUser('pledge');
  const invited = await User.create({ email: 'invited@example.com', firstName: 'Sample', lastName: 'Invited', role: 'brother' });
  const brother = await makeUser('brother');
  assert.equal((await owner.put(`/users/${pledge.id}/role`, { role: 'admin' })).status, 400);
  assert.equal((await owner.put(`/users/${invited._id}/role`, { role: 'admin' })).status, 400);
  assert.equal((await owner.put(`/users/${brother.id}/role`, { role: 'owner' })).status, 400);
  assert.equal((await owner.put(`/users/${brother.id}/role`, { role: 'pledge' })).status, 400);
  assert.equal((await owner.put('/users/not-an-id/role', { role: 'admin' })).status, 404);
});

test('the last owner cannot demote themselves', async () => {
  const self = await makeOwner();
  await makeUser('admin');
  const res = await as(app, self).put(`/users/${self.id}/role`, { role: 'brother' });
  assert.equal(res.status, 400);
  assert.equal(await roleOf(self.id), 'admin');
});

test('an owner can step down when another owner remains', async () => {
  const self = await makeOwner();
  await makeOwner();
  assert.equal((await as(app, self).put(`/users/${self.id}/role`, { role: 'brother' })).status, 200);
  const after = await User.findById(self.id).lean();
  assert.equal(after.role, 'brother');
  assert.equal(after.owner, false);
});

test('the chapter keeps at least one active admin', async () => {
  const self = await makeOwner();
  const otherOwner = await makeOwner();
  await User.updateOne({ _id: otherOwner.id }, { $set: { isActive: false } });
  const res = await as(app, self).put(`/users/${self.id}/role`, { role: 'brother' });
  assert.equal(res.status, 400);
  assert.equal(await roleOf(self.id), 'admin');
});

test('every change is audited with who, what, before and after', async () => {
  const ownerUser = await makeOwner();
  const owner = as(app, ownerUser);
  const brother = await makeUser('brother');

  const group = (await owner.post('/groups', { name: 'PIS', permissions: ['rush.pis.manage'] })).body.data[0];
  await owner.put(`/groups/${group.id}`, { name: 'PIS team', permissions: ['rush.pis.manage', 'rush.pii'], members: [brother.id] });
  await owner.delete(`/groups/${group.id}`);
  await owner.put(`/users/${brother.id}/role`, { role: 'admin' });
  await owner.put(`/users/${brother.id}/role`, { role: 'admin' });

  assert.equal(await PermissionAudit.countDocuments(), 4);
  const { entries } = (await owner.get('/audit')).body.data;
  assert.deepEqual(entries.map((e) => e.action), ['role.set', 'group.delete', 'group.update', 'group.create']);
  assert.ok(entries.every((e) => e.actor.startsWith('Sample Member')));

  const update = entries.find((e) => e.action === 'group.update');
  assert.equal(update.before.name, 'PIS');
  assert.equal(update.after.name, 'PIS team');
  assert.deepEqual(update.before.members, []);
  assert.equal(update.after.members[0].id, brother.id);
  assert.match(update.after.members[0].name, /^Sample Member/);
  assert.deepEqual(update.after.permissions, ['rush.pii', 'rush.pis.manage']);

  const role = entries[0];
  assert.deepEqual(role.before, { role: 'brother', owner: false });
  assert.deepEqual(role.after, { role: 'admin', owner: false });
  assert.equal(entries.find((e) => e.action === 'group.delete').after, null);
});
