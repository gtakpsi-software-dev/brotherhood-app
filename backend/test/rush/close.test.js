const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { start, stop, reset, makeUser, setRushAudience, as, savePhoto, register, RushSeason, Rushee, RushComment, intake } = require('./helpers');
const { User } = require('../../src/models');
const { rushModels, resumePlan, ruleFor, INTAKE_COLLECTIONS, KEPT_MODELS, MODELS_DIR } = require('../../src/rush/close');
const RushBallot = require('../../src/rush/models/RushBallot');
const RushVote = require('../../src/rush/models/RushVote');

const { ObjectId } = mongoose.Types;
const PHOTO_COLLECTIONS = ['rushphotos.files', 'rushphotos.chunks'];
const PER_MODEL = 2;

let app;
let admin;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  await Promise.all(rushModels().map((model) => model.collection.deleteMany({})));
  await Promise.all([...INTAKE_COLLECTIONS, ...PHOTO_COLLECTIONS].map((name) => intake().db.collection(name).deleteMany({})));
  admin = as(app, await makeUser('admin'));
});

let seq = 0;

const filler = () => {
  seq += 1;
  return {
    rusheeId: new ObjectId(),
    authorId: new ObjectId(),
    intakeId: new ObjectId(),
    userId: new ObjectId(),
    interviewId: new ObjectId(),
    commentId: new ObjectId(),
    slotId: new ObjectId(),
    nightId: `n${seq}`,
    date: `d${seq}`,
    anonCode: `R-${seq}`,
    rushNumber: 10000 + seq,
  };
};

const seedRushData = async (seasonId) => {
  for (const model of rushModels()) {
    if (model.modelName === 'RushVote') continue;
    const docs = Array.from({ length: PER_MODEL }, () => ({ ...filler(), seasonId }));
    await model.collection.insertMany(docs);
  }
  const ballots = await RushBallot.find({ seasonId }).select('_id').lean();
  await RushVote.collection.insertMany(ballots.map((b) => ({ ballotId: b._id, voterId: new ObjectId(), choice: 'yes' })));
};

const makeSeason = (extra = {}) =>
  RushSeason.create({ name: 'Spring 2027', term: 'Spring', year: 2027, status: 'closed', bidCommittee: [new ObjectId()], ...extra });

const publishIntake = (season) =>
  intake().db.collection('season').insertOne({ _id: 'current', seasonId: String(season._id), name: season.name, status: 'open' });

const seedIntake = async (season) => {
  const key = String(season._id);
  const photo = await savePhoto();
  await register(key, { photo: { fileId: photo, contentType: 'image/png', updatedAt: new Date() } });
  await register(key);
  await intake().db.collection('pisslots').insertMany([
    { seasonId: key, startsAt: new Date(Date.now() + seq * 1000), endsAt: new Date(), capacity: 1 },
    { seasonId: key, startsAt: new Date(Date.now() + seq * 1000 + 1), endsAt: new Date(), capacity: 1 },
  ]);
  return photo;
};

const seedCodes = () =>
  Promise.all([
    intake().db.collection('emailcodes').insertMany([{ email: 'a@example.com' }, { email: 'b@example.com' }]),
    intake().db.collection('ratecounters').insertOne({ key: 'code:a@example.com', count: 1 }),
  ]);

const addBid = async (season, registration, outcome = 'bid') => {
  seq += 1;
  const { insertedId } = await Rushee.collection.insertOne({ seasonId: season._id, intakeId: registration._id, rushNumber: seq, outcome, createdAt: new Date() });
  return String(insertedId);
};

const finalizedSeason = async () => {
  const season = await makeSeason({ votingFinalizedAt: new Date() });
  const first = await register(String(season._id), { email: 'pat.lee@gatech.edu', firstName: 'Pat', lastName: 'Lee', phone: '4045550111', major: 'Economics' });
  const second = await register(String(season._id), { email: 'sam.ortiz@gatech.edu', firstName: 'Sam', lastName: 'Ortiz', major: 'Physics' });
  const third = await register(String(season._id), { email: 'jo.park@gatech.edu', firstName: 'Jo', lastName: 'Park' });
  const fourth = await register(String(season._id), { email: 'no.bid@gatech.edu', firstName: 'Casey', lastName: 'Nguyen' });
  const existing = await User.create({ email: 'jo.park@gatech.edu', firstName: 'Jo', lastName: 'Park', role: 'brother' });
  await User.collection.updateOne({ _id: existing._id }, { $set: { email: 'Jo.Park@GaTech.edu' } });
  const ids = {
    first: await addBid(season, first),
    second: await addBid(season, second),
    third: await addBid(season, third),
    none: await addBid(season, fourth, 'none'),
  };
  return { season, ids, existing, registrations: { first, second, third } };
};

const convert = (season, emails, pledgeClass = 'Spring 2027') => admin.post(`/seasons/${season._id}/close/convert`, { pledgeClass, emails });

const PERSONAL = { first: 'Pat.Lee.Personal@Example.com ', second: 'sam.ortiz@example.com' };

const personalFor = (ids, keys = ['first', 'second']) => Object.fromEntries(keys.map((k) => [ids[k], PERSONAL[k]]));

test('the personal email becomes the login and the GT email is kept on the profile', async () => {
  const { season, ids, existing, registrations } = await finalizedSeason();
  const preview = (await admin.get(`/seasons/${season._id}/close`)).body.data;
  assert.equal(preview.bids.length, 3);
  const jo = preview.bids.find((b) => b.rusheeId === ids.third);
  assert.equal(jo.existingUserId, String(existing._id));
  assert.equal(jo.existingRole, 'brother');
  assert.equal(jo.gtEmail, 'jo.park@gatech.edu');
  assert.deepEqual(preview.bids.find((b) => b.rusheeId === ids.first), {
    rusheeId: ids.first,
    registrationId: String(registrations.first._id),
    hasPhoto: false,
    firstName: 'Pat',
    lastName: 'Lee',
    gtEmail: 'pat.lee@gatech.edu',
    phone: '4045550111',
    major: 'Economics',
    classYear: 'First',
    accountEmail: null,
    existingUserId: null,
    existingRole: null,
    converted: false,
  });

  const before = await User.countDocuments();
  const res = await convert(season, personalFor(ids));
  assert.equal(res.status, 200, res.body.message);
  assert.deepEqual(res.body.data.created.map((c) => [c.rusheeId, c.email, c.gtEmail]), [
    [ids.first, 'pat.lee.personal@example.com', 'pat.lee@gatech.edu'],
    [ids.second, 'sam.ortiz@example.com', 'sam.ortiz@gatech.edu'],
  ]);
  assert.deepEqual(res.body.data.skipped.map((s) => [s.rusheeId, s.reason, s.existingRole]), [[ids.third, 'existingAccount', 'brother']]);
  assert.equal(await User.countDocuments(), before + 2);

  const made = await User.findOne({ email: 'pat.lee.personal@example.com' }).lean();
  assert.equal(made.role, 'pledge');
  assert.deepEqual(made.pledgeClass, { term: 'Spring', year: 2027 });
  assert.equal(made.firstName, 'Pat');
  assert.equal(made.directory.gtEmail, 'pat.lee@gatech.edu');
  assert.equal(made.directory.phone, '(404) 555-0111');
  assert.equal(made.directory.major, 'Economics');
  assert.equal(made.password, undefined);
  assert.equal(made.isActive, true);
  assert.equal(await User.exists({ email: 'pat.lee@gatech.edu' }), null);
  assert.equal(await User.exists({ email: 'no.bid@gatech.edu' }), null);
  assert.equal((await User.findById(existing._id).lean()).role, 'brother');

  const after = (await admin.get(`/seasons/${season._id}/close`)).body.data;
  assert.equal(after.converted.done, true);
  assert.equal(after.converted.pledgeClass, 'Spring 2027');
  assert.equal(after.converted.created, 2);
  assert.equal(after.converted.existing, 1);
  assert.ok(after.converted.at);
  const pat = after.bids.find((b) => b.rusheeId === ids.first);
  assert.equal(pat.converted, true);
  assert.equal(pat.accountEmail, 'pat.lee.personal@example.com');
  assert.equal(pat.existingUserId, String(made._id));
});

test('bids without a personal email are skipped as noEmail', async () => {
  const { season, ids } = await finalizedSeason();
  const res = await convert(season, { [ids.first]: PERSONAL.first, [ids.second]: '   ' });
  assert.equal(res.status, 200, res.body.message);
  assert.deepEqual(res.body.data.created.map((c) => c.rusheeId), [ids.first]);
  assert.deepEqual(res.body.data.skipped.map((s) => [s.rusheeId, s.reason]), [
    [ids.second, 'noEmail'],
    [ids.third, 'existingAccount'],
  ]);
  assert.equal(await User.exists({ email: 'sam.ortiz@gatech.edu' }), null);
  assert.equal(res.body.data.converted.created, 1);
});

test('school addresses are refused as personal emails', async () => {
  const { season, ids } = await finalizedSeason();
  const before = await User.countDocuments();
  for (const email of ['pat@gatech.edu', 'Pat@GATECH.EDU', 'pat@cc.gatech.edu']) {
    const res = await convert(season, { [ids.first]: email, [ids.second]: PERSONAL.second });
    assert.equal(res.status, 400, email);
    assert.match(res.body.message, /Pat Lee's personal email is a school address/);
  }
  const bad = await convert(season, { [ids.first]: 'not an email' });
  assert.equal(bad.status, 400);
  assert.match(bad.body.message, /isn't a valid email/);

  const saved = process.env.RUSH_EMAIL_DOMAINS;
  process.env.RUSH_EMAIL_DOMAINS = 'example.edu, @Rush.Example.org';
  try {
    assert.equal((await convert(season, { [ids.first]: 'pat@example.edu' })).status, 400);
    assert.equal((await convert(season, { [ids.first]: 'pat@rush.example.org' })).status, 400);
  } finally {
    if (saved === undefined) delete process.env.RUSH_EMAIL_DOMAINS;
    else process.env.RUSH_EMAIL_DOMAINS = saved;
  }
  assert.equal(await User.countDocuments(), before);
  assert.equal((await RushSeason.findById(season._id).lean()).convertedAt, null);
});

test('conversion refuses duplicates, unknown rushees and empty requests', async () => {
  const { season, ids } = await finalizedSeason();
  const before = await User.countDocuments();
  const dup = await convert(season, { [ids.first]: 'same@example.com', [ids.second]: ' SAME@example.com' });
  assert.equal(dup.status, 400);
  assert.match(dup.body.message, /Pat Lee and Sam Ortiz have the same personal email/);
  assert.equal((await convert(season, { [ids.none]: 'casey@example.com' })).status, 400);
  assert.equal((await convert(season, { [String(new ObjectId())]: 'who@example.com' })).status, 400);
  assert.equal((await convert(season, { 'not-an-id': 'who@example.com' })).status, 400);
  const empty = await convert(season, { [ids.first]: '' });
  assert.equal(empty.status, 400);
  assert.match(empty.body.message, /at least one personal email/);
  assert.equal((await admin.post(`/seasons/${season._id}/close/convert`, { pledgeClass: 'Spring 2027' })).status, 400);
  assert.equal((await admin.post(`/seasons/${season._id}/close/convert`, { pledgeClass: 'Spring 2027', emails: personalFor(ids), rusheeIds: [ids.first] })).status, 400);
  assert.equal((await convert(season, personalFor(ids), 'Someday')).status, 400);
  assert.equal(await User.countDocuments(), before);

  await RushSeason.updateOne({ _id: season._id }, { $set: { votingFinalizedAt: null } });
  assert.equal((await convert(season, personalFor(ids))).status, 409);
});

test('an existing account matches by the personal email or by either email holding the GT address', async () => {
  const { season, ids, existing } = await finalizedSeason();
  const byPersonal = await User.create({ email: 'sam.ortiz@example.com', firstName: 'Sam', lastName: 'Ortiz', role: 'admin' });
  const byGtField = await User.create({ email: 'pat.lee@example.org', firstName: 'Pat', lastName: 'Lee', role: 'brother', directory: { gtEmail: 'Pat.Lee@gatech.edu' } });
  await User.collection.updateOne({ _id: byGtField._id }, { $set: { 'directory.gtEmail': 'Pat.Lee@GaTech.edu' } });

  const preview = (await admin.get(`/seasons/${season._id}/close`)).body.data.bids;
  assert.equal(preview.find((b) => b.rusheeId === ids.first).existingUserId, String(byGtField._id));
  assert.equal(preview.find((b) => b.rusheeId === ids.first).accountEmail, 'pat.lee@example.org');
  assert.equal(preview.find((b) => b.rusheeId === ids.second).existingUserId, null);

  const before = await User.countDocuments();
  const res = await convert(season, { [ids.first]: 'pat.new@example.com', [ids.second]: 'Sam.Ortiz@Example.com', [ids.third]: 'jo.new@example.com' });
  assert.equal(res.status, 200, res.body.message);
  assert.deepEqual(res.body.data.created, []);
  assert.deepEqual(res.body.data.skipped.map((s) => [s.rusheeId, s.reason, s.existingUserId]), [
    [ids.first, 'existingAccount', String(byGtField._id)],
    [ids.second, 'existingAccount', String(byPersonal._id)],
    [ids.third, 'existingAccount', String(existing._id)],
  ]);
  assert.equal(await User.countDocuments(), before);
  assert.equal((await User.findById(byPersonal._id).lean()).role, 'admin');
  assert.equal(res.body.data.converted.existing, 3);
  assert.equal(res.body.data.converted.created, 0);
});

test('conversion in batches only adds the new pledges and the record accumulates', async () => {
  const { season, ids } = await finalizedSeason();
  const start = await User.countDocuments();
  const one = await convert(season, personalFor(ids, ['first']));
  assert.equal(one.status, 200, one.body.message);
  assert.deepEqual(one.body.data.created.map((c) => c.rusheeId), [ids.first]);
  assert.deepEqual(one.body.data.converted, { ...one.body.data.converted, created: 1, existing: 1 });

  const two = await convert(season, personalFor(ids));
  assert.equal(two.status, 200, two.body.message);
  assert.deepEqual(two.body.data.created.map((c) => c.rusheeId), [ids.second]);
  const reasons = Object.fromEntries(two.body.data.skipped.map((s) => [s.rusheeId, s.reason]));
  assert.deepEqual(reasons, { [ids.first]: 'alreadyConverted', [ids.third]: 'existingAccount' });
  assert.equal(two.body.data.converted.created, 2);
  assert.equal(two.body.data.converted.existing, 1);
  assert.equal(await User.countDocuments(), start + 2);

  const again = await convert(season, personalFor(ids));
  assert.equal(again.status, 200);
  assert.deepEqual(again.body.data.created, []);
  assert.equal(await User.countDocuments(), start + 2);
  assert.equal(again.body.data.converted.created, 2);
  assert.equal(again.body.data.converted.existing, 1);
});

test('the matcher pairs pasted names with bids on the server', async () => {
  const { season, ids } = await finalizedSeason();
  const text = [
    'Name, Email',
    'Pat Lee, Pat.Lee.Personal@Example.com',
    'sam.ortiz@example.com\tOrtiz, Sam',
    'Jo Park <jo.personal@example.com>',
    'Riley Stone <riley@example.com>',
    'Pat Lee, pat.again@example.com',
    'Casey Nguyen, casey@gatech.edu',
  ].join('\n');
  const res = await admin.post(`/seasons/${season._id}/close/match`, { text });
  assert.equal(res.status, 200, res.body.message);
  assert.deepEqual(res.body.data.matched.map((m) => [m.rusheeId, m.email, m.name]), [
    [ids.first, 'pat.lee.personal@example.com', 'Pat Lee'],
    [ids.second, 'sam.ortiz@example.com', 'Sam Ortiz'],
  ]);
  assert.deepEqual(res.body.data.unmatched, [
    { line: 'Name, Email', reason: 'noEmail' },
    { line: 'Jo Park <jo.personal@example.com>', reason: 'hasAccount' },
    { line: 'Riley Stone <riley@example.com>', reason: 'noName' },
    { line: 'Pat Lee, pat.again@example.com', reason: 'duplicate' },
    { line: 'Casey Nguyen, casey@gatech.edu', reason: 'schoolEmail' },
  ]);
  assert.equal((await admin.post(`/seasons/${season._id}/close/match`, {})).status, 400);
  assert.equal((await admin.post(`/seasons/${season._id}/close/match`, { text: 'x'.repeat(50001) })).status, 400);
});

test('purge refuses without conversion or the exact season name', async () => {
  const { season, ids } = await finalizedSeason();
  assert.equal((await admin.post(`/seasons/${season._id}/close/purge`, { confirm: 'Spring 2027' })).status, 409);
  assert.equal((await admin.post(`/seasons/${season._id}/close/purge`, {})).status, 400);
  assert.equal((await convert(season, personalFor(ids))).status, 200);
  assert.equal((await admin.post(`/seasons/${season._id}/close/purge`, { confirm: 'spring 2027' })).status, 400);
  assert.equal((await admin.post(`/seasons/${season._id}/close/purge`, { confirm: 'Spring 2027 ' })).status, 400);
  assert.ok(await Rushee.exists({ seasonId: season._id }));
  assert.ok(await RushSeason.exists({ _id: season._id, purgedAt: null }));
});

test('purge deletes everything in both databases and leaves a closed stub', async () => {
  const { season, ids } = await finalizedSeason();
  await RushSeason.updateOne({ _id: season._id }, { $set: { status: 'live' } });
  const other = await makeSeason({ term: 'Fall', year: 2026, name: 'Fall 2026' });
  await publishIntake(season);
  await seedRushData(season._id);
  await seedRushData(other._id);
  await seedIntake(season);
  const keptPhoto = await seedIntake(other);
  await savePhoto();
  await seedCodes();

  assert.equal((await convert(season, personalFor(ids))).status, 200);
  const pledges = await User.countDocuments({ role: 'pledge' });
  const preview = (await admin.get(`/seasons/${season._id}/close`)).body.data.counts;

  const res = await admin.post(`/seasons/${season._id}/close/purge`, { confirm: 'Spring 2027' });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.removed, false);
  assert.deepEqual(res.body.data.deleted, preview);
  assert.deepEqual(res.body.data.totals, preview);

  for (const entry of resumePlan()) {
    assert.equal(await entry.model.countDocuments(await entry.filter(season._id)), 0, entry.collection);
    assert.ok((await entry.model.countDocuments(await entry.filter(other._id))) > 0, `${entry.collection} of another season was touched`);
  }
  const db = intake().db;
  const key = String(season._id);
  assert.equal(await db.collection('registrations').countDocuments({ seasonId: key }), 0);
  assert.equal(await db.collection('registrations').countDocuments({ seasonId: String(other._id) }), 2);
  assert.equal(await db.collection('pisslots').countDocuments({ seasonId: key }), 0);
  assert.equal(await db.collection('pisslots').countDocuments({ seasonId: String(other._id) }), 2);
  assert.equal(await db.collection('season').countDocuments(), 0);
  assert.equal(await db.collection('emailcodes').countDocuments(), 0);
  assert.equal(await db.collection('ratecounters').countDocuments(), 0);
  assert.deepEqual((await db.collection('rushphotos.files').find().toArray()).map((f) => String(f._id)), [String(keptPhoto)]);
  assert.deepEqual((await db.collection('rushphotos.chunks').find().toArray()).map((c) => String(c.files_id)), [String(keptPhoto)]);
  assert.equal(await User.countDocuments({ role: 'pledge' }), pledges);

  const stub = await RushSeason.collection.findOne({ _id: season._id });
  assert.deepEqual(Object.keys(stub).sort(), ['_id', 'closedAt', 'conversion', 'convertedAt', 'createdAt', 'name', 'purged', 'purgedAt', 'status', 'term', 'updatedAt', 'year']);
  assert.equal(stub.status, 'closed');
  assert.equal(stub.purged.intake.registrations, 6);

  const again = await admin.post(`/seasons/${season._id}/close/purge`, { confirm: 'Spring 2027' });
  assert.equal(again.status, 200);
  assert.equal(again.body.data.deleted.total, 0);
  assert.deepEqual(again.body.data.totals, preview);

  const closed = (await admin.get(`/seasons/${season._id}/close`)).body.data;
  assert.equal(closed.counts.total, 0);
  assert.ok(closed.purgedAt);
  assert.deepEqual(closed.deleted, preview);
  assert.equal((await admin.get(`/seasons/${season._id}`)).body.data.purgedAt !== null, true);
  assert.equal((await admin.put(`/seasons/${season._id}`, { name: 'Again' })).status, 409);
  assert.equal((await admin.post(`/seasons/${season._id}/publish`)).status, 409);
  assert.equal((await convert(season, personalFor(ids))).status, 409);
  assert.equal(stub.conversion.existingRusheeIds, undefined);
  assert.equal((await admin.post('/seasons', { term: 'Fall', year: 2027, copyFrom: String(season._id) })).status, 400);
});

test('a published test season can be deleted with skipConvert and is gone afterwards', async () => {
  const season = await makeSeason({ status: 'live', publishedAt: new Date() });
  await publishIntake(season);
  await seedRushData(season._id);
  await seedIntake(season);

  assert.equal((await admin.delete(`/seasons/${season._id}`)).status, 409);
  const res = await admin.post(`/seasons/${season._id}/close/purge`, { confirm: 'Spring 2027', skipConvert: true });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.removed, true);
  assert.equal(res.body.data.season, null);
  assert.ok(res.body.data.deleted.total > 0);
  assert.equal(await RushSeason.exists({ _id: season._id }), null);
  assert.deepEqual((await admin.get('/seasons')).body.data, []);
  assert.equal((await admin.get(`/seasons/${season._id}/close`)).status, 404);
  assert.equal((await admin.post('/seasons', { term: 'Spring', year: 2027 })).status, 201);
  assert.equal(await intake().db.collection('rushphotos.files').countDocuments(), 0);
});

test('while another season is live, only this season\'s photos are deleted and sign-in codes stay', async () => {
  const season = await makeSeason({ convertedAt: new Date() });
  await makeSeason({ term: 'Fall', year: 2027, name: 'Fall 2027', status: 'live' });
  await seedIntake(season);
  const orphan = await savePhoto();
  await seedCodes();
  const res = await admin.post(`/seasons/${season._id}/close/purge`, { confirm: 'Spring 2027' });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.deleted.intake.photoFiles, 1);
  assert.deepEqual((await intake().db.collection('rushphotos.files').find().toArray()).map((f) => String(f._id)), [String(orphan)]);
  assert.equal(await intake().db.collection('emailcodes').countDocuments(), 2);
  assert.equal(await intake().db.collection('ratecounters').countDocuments(), 1);
});

test('purge deletes in batches until nothing is left', async () => {
  const season = await makeSeason({ convertedAt: new Date() });
  const comments = Array.from({ length: 1234 }, () => ({ seasonId: season._id, rusheeId: new ObjectId(), authorId: new ObjectId(), nightId: 'n1' }));
  await RushComment.collection.insertMany(comments);
  const res = await admin.post(`/seasons/${season._id}/close/purge`, { confirm: 'Spring 2027' });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.deleted.resumeDb.rushcomments, 1234);
  assert.equal(await RushComment.countDocuments(), 0);
});

test('only admins can close a season: not brothers, bid committee or pledges', async () => {
  await setRushAudience('everyone');
  const brother = await makeUser('brother');
  const committee = await makeUser('brother');
  const pledge = await makeUser('pledge');
  const season = await makeSeason({ status: 'live', bidCommittee: [committee.id, pledge.id], votingFinalizedAt: new Date() });
  const id = season._id;

  assert.equal((await admin.get(`/seasons/${id}/close`)).status, 200);
  for (const user of [brother, committee, pledge]) {
    const client = as(app, user);
    assert.equal((await client.get(`/seasons/${id}/close`)).status, 403);
    assert.equal((await client.post(`/seasons/${id}/close/convert`, { pledgeClass: 'Spring 2027', emails: {} })).status, 403);
    assert.equal((await client.post(`/seasons/${id}/close/match`, { text: 'Pat Lee, pat@example.com' })).status, 403);
    assert.equal((await client.post(`/seasons/${id}/close/purge`, { confirm: 'Spring 2027', skipConvert: true })).status, 403);
  }
  assert.ok(await RushSeason.exists({ _id: id }));
});
