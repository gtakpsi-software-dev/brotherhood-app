const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, makeOwner, as, api, myPermissions, PermissionGroup, clearPermissionCache } = require('./helpers');
const { PERMISSIONS } = require('../../src/permissions/registry');

let app;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(reset);

const sourcesOf = (preview, key) => preview.permissions.find((p) => p.key === key);

test('admins have every declared permission without any grant', async () => {
  const admin = await makeUser('admin');
  assert.deepEqual(await myPermissions(app, admin), PERMISSIONS.map((p) => p.key).sort());
});

test('brothers get role defaults only, pledges get nothing from rush', async () => {
  assert.deepEqual(await myPermissions(app, await makeUser('brother')), ['rush.checkin', 'rush.comment', 'rush.view']);
  assert.deepEqual(await myPermissions(app, await makeUser('pledge')), []);
});

test('group grants are additive across groups and with role defaults', async () => {
  const owner = as(app, await makeOwner());
  const brother = await makeUser('brother');
  await owner.post('/groups', { name: 'PIS', permissions: ['rush.pis.manage'], members: [brother.id] });
  await owner.post('/groups', { name: 'Contacts', permissions: ['rush.pii', 'rush.pis.manage'], members: [brother.id] });
  await owner.post('/groups', { name: 'Unrelated', permissions: ['rush.vote.run'] });

  assert.deepEqual(await myPermissions(app, brother), ['rush.checkin', 'rush.comment', 'rush.pii', 'rush.pis.manage', 'rush.view']);
  const preview = (await owner.get(`/preview/${brother.id}`)).body.data;
  assert.deepEqual(sourcesOf(preview, 'rush.pis.manage').sources.map((s) => s.name).sort(), ['Contacts', 'PIS']);
  assert.equal(sourcesOf(preview, 'rush.view').sources[0].type, 'role');
  assert.equal(sourcesOf(preview, 'rush.vote.run').granted, false);
});

test('a directorship rule matches trimmed and case-insensitively', async () => {
  const owner = as(app, await makeOwner());
  const match = await makeUser('brother', { directory: { directorships: ['  rush DIRECTOR '] } });
  const other = await makeUser('brother', { directory: { directorships: ['Rush Directorship Assistant'] } });
  await owner.post('/groups', { name: 'Rush', permissions: ['rush.manage'], directorships: ['Rush Director'] });

  assert.ok((await myPermissions(app, match)).includes('rush.manage'));
  assert.ok(!(await myPermissions(app, other)).includes('rush.manage'));
  const preview = (await owner.get(`/preview/${match.id}`)).body.data;
  assert.equal(sourcesOf(preview, 'rush.manage').sources[0].via, 'directorship: Rush Director');
});

test('neverPledge permissions never reach a pledge, whatever the grant', async () => {
  const owner = as(app, await makeOwner());
  const pledge = await makeUser('pledge', { pledgeEd: true, directory: { directorships: ['Rush'] } });
  await owner.post('/groups', {
    name: 'Everything',
    permissions: ['rush.manage', 'rush.pii', 'pledgeEd.dashboards', 'alumni.edit'],
    members: [pledge.id],
    directorships: ['Rush'],
  });

  assert.deepEqual(await myPermissions(app, pledge), ['alumni.edit']);
  const preview = (await owner.get(`/preview/${pledge.id}`)).body.data;
  assert.equal(sourcesOf(preview, 'rush.manage').blocked, true);
  assert.equal(sourcesOf(preview, 'pledgeEd.dashboards').blocked, true);
  const me = (await api(app, pledge).get('/auth/me')).body.data;
  assert.equal(me.canPledgeEd, false);
  assert.equal((await api(app, pledge).get('/feedback/terms')).status, 403);
});

test('the existing pledge ed and alumni editor switches still grant', async () => {
  const pledgeEd = await makeUser('brother', { pledgeEd: true });
  const editor = await makeUser('brother', { alumniEditor: true });
  const plain = await makeUser('brother');

  assert.ok((await myPermissions(app, pledgeEd)).includes('pledgeEd.dashboards'));
  assert.equal((await api(app, pledgeEd).get('/feedback/terms')).status, 200);
  assert.equal((await api(app, pledgeEd).get('/auth/me')).body.data.canPledgeEd, true);
  assert.ok((await myPermissions(app, editor)).includes('alumni.edit'));
  assert.equal((await api(app, editor).get('/auth/me')).body.data.canEditAlumni, true);
  assert.equal((await api(app, plain).get('/feedback/terms')).status, 403);
  assert.equal((await api(app, plain).get('/auth/me')).body.data.canEditAlumni, false);
});

test('a group grant unlocks the same routes the switches do', async () => {
  const owner = as(app, await makeOwner());
  const brother = await makeUser('brother');
  assert.equal((await api(app, brother).get('/feedback/terms')).status, 403);
  await owner.post('/groups', { name: 'Pledge ed', permissions: ['pledgeEd.dashboards'], members: [brother.id] });
  assert.equal((await api(app, brother).get('/feedback/terms')).status, 200);
});

test('panel changes apply at once, direct database edits wait for the cache', async () => {
  const owner = as(app, await makeOwner());
  const brother = await makeUser('brother');
  assert.ok(!(await myPermissions(app, brother)).includes('rush.vote.run'));

  const created = (await owner.post('/groups', { name: 'VPO', permissions: ['rush.vote.run'], members: [brother.id] })).body.data[0];
  assert.ok((await myPermissions(app, brother)).includes('rush.vote.run'));

  await PermissionGroup.updateOne({ _id: created.id }, { $set: { members: [] } });
  assert.ok((await myPermissions(app, brother)).includes('rush.vote.run'));
  clearPermissionCache();
  assert.ok(!(await myPermissions(app, brother)).includes('rush.vote.run'));

  await owner.put(`/groups/${created.id}`, { name: 'VPO', permissions: ['rush.vote.run'], members: [brother.id] });
  assert.ok((await myPermissions(app, brother)).includes('rush.vote.run'));
  await owner.delete(`/groups/${created.id}`);
  assert.ok(!(await myPermissions(app, brother)).includes('rush.vote.run'));
});
