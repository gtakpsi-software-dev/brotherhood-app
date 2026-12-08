const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { start, stop, reset, makeUser, as, intake } = require('./helpers');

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

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

const savePhoto = () =>
  new Promise((resolve, reject) => {
    const upload = intake().photos().openUploadStream('photo', { contentType: 'image/png' });
    upload.on('finish', () => resolve(upload.id));
    upload.on('error', reject);
    upload.end(PNG);
  });

const register = (extra = {}) =>
  intake().Registration.collection.insertOne({
    seasonId: String(seasonId),
    email: 'rushee@example.com',
    firstName: 'Sample',
    lastName: 'Rushee',
    pronouns: 'they/them',
    phone: '4045550100',
    housing: 'North Ave',
    major: 'Computer Science',
    classYear: 'First',
    exposure: 'Instagram Ad',
    photo: null,
    pis: null,
    checkinToken: 'AAAAAAAAAAAAAAAAAAAAAA',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...extra,
  });

test('lists registrations with PIS and photo flags, never the check-in token', async () => {
  const fileId = await savePhoto();
  const slotId = new mongoose.Types.ObjectId();
  await register({
    photo: { fileId, contentType: 'image/png', updatedAt: new Date() },
    pis: { availability: [slotId], flexWindow: true, updatedAt: new Date() },
    pisAssigned: { startsAt: new Date('2027-02-05T17:00:00Z'), endsAt: new Date('2027-02-05T17:30:00Z'), locationText: 'Room 1', publishedAt: new Date() },
  });
  await register({ email: 'other@example.com', seasonId: 'another-season' });

  const res = await admin.get(`/seasons/${seasonId}/registrations`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 1);
  const [row] = res.body.data;
  assert.equal(row.email, 'rushee@example.com');
  assert.equal(row.housing, 'North Ave');
  assert.equal(row.hasPhoto, true);
  assert.equal(row.flexWindow, true);
  assert.equal(row.pisStartsAt, '2027-02-05T17:00:00.000Z');
  assert.equal(row.pisAvailability, 1);
  assert.equal(row.checkinToken, undefined);
});

test('streams a rushee photo from the rushphotos bucket', async () => {
  const fileId = await savePhoto();
  const { insertedId } = await register({ photo: { fileId, contentType: 'image/png', updatedAt: new Date() } });
  const res = await admin.get(`/registrations/${insertedId}/photo`).buffer(true).parse((r, cb) => {
    const chunks = [];
    r.on('data', (c) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers['content-type'], 'image/png');
  assert.equal(res.headers['cache-control'], 'private, no-store');
  assert.deepEqual(res.body, PNG);
});

test('missing photos and registrations are 404', async () => {
  const { insertedId } = await register();
  assert.equal((await admin.get(`/registrations/${insertedId}/photo`)).status, 404);
  assert.equal((await admin.get(`/registrations/${new mongoose.Types.ObjectId()}/photo`)).status, 404);
});
