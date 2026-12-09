const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { start, stop, reset, makeUser, as, intake } = require('./helpers');
const { defaultForm } = require('../../src/rush/defaults');

let app;
let admin;

before(async () => {
  app = await start();
});
after(stop);
beforeEach(async () => {
  await reset();
  admin = as(app, await makeUser('admin'));
});

const SETTINGS = {
  name: 'Spring 2027',
  timezone: 'America/New_York',
  registrationOpensAt: '2027-01-11T14:00:00.000Z',
  registrationClosesAt: '2027-02-01T04:59:00.000Z',
  nights: [
    { name: 'Night 1', startsAt: '2027-02-01T22:00:00.000Z', endsAt: '2027-02-02T01:00:00.000Z', location: 'Student Center', details: 'Business casual' },
    { name: 'Night 2', startsAt: '2027-02-02T22:00:00.000Z', endsAt: '2027-02-03T01:00:00.000Z', location: 'Scheller', details: '' },
  ],
  pis: { intro: 'Pick a time.', locationText: 'Scheller 100', rescheduleCutoffHours: 12, flexWindowMinutes: 30 },
  contactEmail: 'Rush@Example.com',
};

const readySeason = async (term = 'Spring', year = 2027, extra = {}) => {
  const created = await admin.post('/seasons', { term, year });
  assert.equal(created.status, 201);
  const saved = await admin.put(`/seasons/${created.body.data.id}`, { ...SETTINGS, name: `${term} ${year}`, ...extra });
  assert.equal(saved.status, 200, saved.body.message);
  return saved.body.data;
};

test('new seasons are drafts seeded with the contract form lists', async () => {
  const res = await admin.post('/seasons', { term: 'Spring', year: 2027 });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.name, 'Spring 2027');
  assert.equal(res.body.data.status, 'draft');
  assert.deepEqual(res.body.data.form, defaultForm());
  assert.equal(res.body.data.form.majors.length, 33);
  assert.equal(res.body.data.form.exposure.length, 20);
  assert.deepEqual(res.body.data.pis, { intro: '', locationText: '', rescheduleCutoffHours: 12, flexWindowMinutes: 30, availabilityClosesAt: null, interviewersPerSlot: 2, revealLeadMinutes: 10 });
});

test('one season per term and year', async () => {
  await admin.post('/seasons', { term: 'Spring', year: 2027 });
  const again = await admin.post('/seasons', { term: 'Spring', year: 2027 });
  assert.equal(again.status, 409);
});

test('bodies are strict and validated', async () => {
  const { id } = (await admin.post('/seasons', { term: 'Spring', year: 2027 })).body.data;
  assert.equal((await admin.put(`/seasons/${id}`, { status: 'live' })).status, 400);
  assert.equal((await admin.put(`/seasons/${id}`, { timezone: 'Mars/Olympus' })).status, 400);
  assert.equal((await admin.put(`/seasons/${id}`, { form: { majors: [] } })).status, 400);
  const backwards = await admin.put(`/seasons/${id}`, {
    registrationOpensAt: '2027-02-01T00:00:00.000Z',
    registrationClosesAt: '2027-01-01T00:00:00.000Z',
  });
  assert.equal(backwards.status, 400);
  assert.equal((await admin.post('/seasons', { term: 'Winter', year: 2027 })).status, 400);
});

test('publish writes the exact contract shape to the intake season', async () => {
  const season = await readySeason();
  const res = await admin.post(`/seasons/${season.id}/publish`);
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.status, 'live');
  assert.equal(res.body.data.publishedVersion, 1);

  const doc = await intake().db.collection('season').findOne({ _id: 'current' });
  assert.deepEqual(Object.keys(doc).sort(), [
    '_id', 'contactEmail', 'form', 'name', 'nights', 'pis', 'publishedAt', 'registrationClosesAt',
    'registrationOpensAt', 'seasonId', 'status', 'timezone', 'version',
  ]);
  assert.equal(doc.seasonId, String(season.id));
  assert.equal(doc.name, 'Spring 2027');
  assert.equal(doc.status, 'open');
  assert.equal(doc.timezone, 'America/New_York');
  assert.equal(doc.version, 1);
  assert.equal(doc.contactEmail, 'rush@example.com');
  assert.ok(doc.publishedAt instanceof Date);
  assert.deepEqual(doc.registrationOpensAt, new Date(SETTINGS.registrationOpensAt));
  assert.deepEqual(doc.registrationClosesAt, new Date(SETTINGS.registrationClosesAt));
  assert.equal(doc.nights.length, 2);
  doc.nights.forEach((night) => {
    assert.deepEqual(Object.keys(night).sort(), ['details', 'endsAt', 'id', 'kind', 'location', 'name', 'startsAt']);
    assert.equal(typeof night.id, 'string');
    assert.ok(night.startsAt instanceof Date);
  });
  assert.deepEqual(doc.nights[0].startsAt, new Date(SETTINGS.nights[0].startsAt));
  assert.equal(doc.nights[0].location, 'Student Center');
  assert.deepEqual(doc.form, defaultForm());
  assert.deepEqual(doc.pis, { ...SETTINGS.pis, availabilityClosesAt: null, schedulePublishedAt: null });

  const again = await admin.post(`/seasons/${season.id}/publish`);
  assert.equal(again.body.data.publishedVersion, 2);
  assert.equal((await intake().Season.findById('current').lean()).version, 2);
});

test('edits after publishing show as unpublished changes', async () => {
  const season = await readySeason();
  await admin.post(`/seasons/${season.id}/publish`);
  const edited = await admin.put(`/seasons/${season.id}`, { pis: { flexWindowMinutes: 15 } });
  assert.equal(edited.body.data.hasUnpublishedChanges, true);
  assert.equal(edited.body.data.pis.intro, 'Pick a time.');
  assert.equal((await intake().Season.findById('current').lean()).pis.flexWindowMinutes, 30);
});

test('publish needs a registration window and dated nights', async () => {
  const { id } = (await admin.post('/seasons', { term: 'Spring', year: 2027 })).body.data;
  const res = await admin.post(`/seasons/${id}/publish`);
  assert.equal(res.status, 400);
  assert.match(res.body.message, /registration/);
  assert.equal(await intake().Season.countDocuments(), 0);
});

test('publish refuses while another season is live; close frees it', async () => {
  const spring = await readySeason('Spring', 2027);
  const fall = await readySeason('Fall', 2027);
  assert.equal((await admin.post(`/seasons/${spring.id}/publish`)).status, 200);

  const blocked = await admin.post(`/seasons/${fall.id}/publish`);
  assert.equal(blocked.status, 409);
  assert.equal((await intake().Season.findById('current').lean()).seasonId, String(spring.id));

  const closed = await admin.post(`/seasons/${spring.id}/unpublish`);
  assert.equal(closed.status, 200);
  assert.equal(closed.body.data.status, 'closed');
  assert.equal((await intake().Season.findById('current').lean()).status, 'closed');

  const published = await admin.post(`/seasons/${fall.id}/publish`);
  assert.equal(published.status, 200);
  const doc = await intake().Season.findById('current').lean();
  assert.equal(doc.seasonId, String(fall.id));
  assert.equal(doc.status, 'open');
  assert.equal(doc.version, 2);
});

test('publish refuses when the intake shows another season open', async () => {
  const season = await readySeason();
  await intake().Season.create({ _id: 'current', seasonId: 'someone-else', status: 'open', version: 4 });
  assert.equal((await admin.post(`/seasons/${season.id}/publish`)).status, 409);
});

test('closing a season that is not live is refused', async () => {
  const season = await readySeason();
  assert.equal((await admin.post(`/seasons/${season.id}/unpublish`)).status, 409);
});

test('copy keeps settings, clears dates and the bid committee', async () => {
  const brother = await makeUser('brother');
  const source = await readySeason('Spring', 2027, { form: { pronouns: ['she/her', 'he/him'] } });
  await admin.put(`/seasons/${source.id}/bid-committee`, { members: [brother.id] });
  const res = await admin.post('/seasons', { term: 'Fall', year: 2027, copyFrom: source.id });
  assert.equal(res.status, 201, res.body.message);
  const copy = res.body.data;
  assert.equal(copy.name, 'Fall 2027');
  assert.equal(copy.status, 'draft');
  assert.equal(copy.publishedAt, null);
  assert.equal(copy.registrationOpensAt, null);
  assert.equal(copy.registrationClosesAt, null);
  assert.deepEqual(copy.bidCommittee, []);
  assert.deepEqual(copy.form.pronouns, ['she/her', 'he/him']);
  assert.deepEqual(copy.pis, { ...SETTINGS.pis, availabilityClosesAt: null, interviewersPerSlot: 2, revealLeadMinutes: 10 });
  assert.equal(copy.contactEmail, 'rush@example.com');
  assert.deepEqual(copy.nights.map((n) => [n.name, n.location, n.startsAt, n.endsAt]), [
    ['Night 1', 'Student Center', null, null],
    ['Night 2', 'Scheller', null, null],
  ]);
  assert.notEqual(copy.nights[0].id, source.nights[0].id);
});

test('bid committee members must be active brothers or admins', async () => {
  const pledge = await makeUser('pledge');
  const gone = await makeUser('brother', { isActive: false });
  const { id } = (await admin.post('/seasons', { term: 'Spring', year: 2027 })).body.data;
  assert.equal((await admin.put(`/seasons/${id}/bid-committee`, { members: [pledge.id] })).status, 400);
  assert.equal((await admin.put(`/seasons/${id}/bid-committee`, { members: [gone.id] })).status, 400);
});

test('only never-published drafts can be deleted, with their slots', async () => {
  const draft = (await admin.post('/seasons', { term: 'Spring', year: 2027 })).body.data;
  await admin.post(`/seasons/${draft.id}/slots/generate`, { date: '2027-02-05', startTime: '12:00', endTime: '13:00', lengthMinutes: 30, capacity: 4 });
  assert.equal(await intake().Slot.countDocuments({ seasonId: String(draft.id) }), 2);
  assert.equal((await admin.delete(`/seasons/${draft.id}`)).status, 200);
  assert.equal(await intake().Slot.countDocuments({ seasonId: String(draft.id) }), 0);
  assert.equal((await admin.get(`/seasons/${draft.id}`)).status, 404);

  const live = await readySeason('Fall', 2027);
  await admin.post(`/seasons/${live.id}/publish`);
  assert.equal((await admin.delete(`/seasons/${live.id}`)).status, 409);
  await admin.post(`/seasons/${live.id}/unpublish`);
  assert.equal((await admin.delete(`/seasons/${live.id}`)).status, 409);
});

const RUBRIC = {
  min: 1,
  max: 4,
  allowNotSeen: false,
  categories: [
    { key: 'whyAkpsi', label: 'Why AKPsi', help: '' },
    { key: 'polish', label: 'Polish', help: 'Handshake, eye contact' },
  ],
};

test('new seasons get the default rubric and own-only comments', async () => {
  const { data } = (await admin.post('/seasons', { term: 'Spring', year: 2027 })).body;
  assert.equal(data.commentVisibility, 'afterOwn');
  assert.deepEqual(data.rubric, {
    min: 1,
    max: 5,
    allowNotSeen: true,
    categories: [
      { key: 'whyAkpsi', label: 'Why AKPsi', help: '' },
      { key: 'oneOnOne', label: '1:1 Interactions', help: '' },
      { key: 'group', label: 'Group Interactions', help: '' },
      { key: 'professionalism', label: 'Professionalism', help: '' },
    ],
  });
  assert.deepEqual(data.bidCommittee, []);
});

test('rubric and visibility save and are validated', async () => {
  const { id } = (await admin.post('/seasons', { term: 'Spring', year: 2027 })).body.data;
  const saved = await admin.put(`/seasons/${id}`, { rubric: RUBRIC, commentVisibility: 'afterOwn' });
  assert.equal(saved.status, 200, saved.body.message);
  assert.deepEqual(saved.body.data.rubric, RUBRIC);
  assert.equal(saved.body.data.commentVisibility, 'afterOwn');

  assert.equal((await admin.put(`/seasons/${id}`, { commentVisibility: 'everyone' })).status, 400);
  assert.equal((await admin.put(`/seasons/${id}`, { rubric: { ...RUBRIC, min: 4 } })).status, 400);
  assert.equal((await admin.put(`/seasons/${id}`, { rubric: { ...RUBRIC, categories: [] } })).status, 400);
  const twice = { ...RUBRIC, categories: [RUBRIC.categories[0], RUBRIC.categories[0]] };
  assert.equal((await admin.put(`/seasons/${id}`, { rubric: twice })).status, 400);
  const badKey = { ...RUBRIC, categories: [{ key: '$where', label: 'Bad' }] };
  assert.equal((await admin.put(`/seasons/${id}`, { rubric: badKey })).status, 400);
});

test('comment windows save per night and survive edits that leave them out', async () => {
  const season = await readySeason();
  const [n1, n2] = season.nights;
  const opens = '2027-02-01T21:00:00.000Z';
  const closes = '2027-02-02T12:00:00.000Z';
  const withWindow = await admin.put(`/seasons/${season.id}`, { nights: [{ ...n1, commentOpensAt: opens, commentClosesAt: closes }, n2] });
  assert.equal(withWindow.status, 200, withWindow.body.message);
  assert.equal(withWindow.body.data.nights[0].commentOpensAt, opens);
  assert.equal(withWindow.body.data.nights[1].commentOpensAt, null);

  const plain = ({ id, name, startsAt, endsAt, location, details }) => ({ id, name, startsAt, endsAt, location, details });
  const renamed = await admin.put(`/seasons/${season.id}`, { nights: [{ ...plain(n1), name: 'Opening Night' }, plain(n2)] });
  assert.equal(renamed.body.data.nights[0].name, 'Opening Night');
  assert.equal(renamed.body.data.nights[0].commentClosesAt, closes);

  const cleared = await admin.put(`/seasons/${season.id}`, { nights: [{ ...plain(n1), commentOpensAt: null, commentClosesAt: null }, plain(n2)] });
  assert.equal(cleared.body.data.nights[0].commentClosesAt, null);

  const backwards = await admin.put(`/seasons/${season.id}`, { nights: [{ ...plain(n1), commentOpensAt: closes, commentClosesAt: opens }] });
  assert.equal(backwards.status, 400);

  await admin.put(`/seasons/${season.id}`, { nights: [{ ...plain(n1), commentOpensAt: opens, commentClosesAt: closes }, plain(n2)] });
  await admin.post(`/seasons/${season.id}/publish`);
  const doc = await intake().db.collection('season').findOne({ _id: 'current' });
  doc.nights.forEach((night) => assert.deepEqual(Object.keys(night).sort(), ['details', 'endsAt', 'id', 'kind', 'location', 'name', 'startsAt']));
});

test('copy keeps the rubric and visibility, clears comment windows', async () => {
  const source = await readySeason('Spring', 2027, { rubric: RUBRIC, commentVisibility: 'all' });
  await admin.put(`/seasons/${source.id}`, {
    nights: source.nights.map(({ id, name, startsAt, endsAt, location, details }) => ({
      id, name, startsAt, endsAt, location, details, commentClosesAt: '2027-02-02T12:00:00.000Z',
    })),
  });
  const copy = (await admin.post('/seasons', { term: 'Fall', year: 2027, copyFrom: source.id })).body.data;
  assert.deepEqual(copy.rubric, RUBRIC);
  assert.equal(copy.commentVisibility, 'all');
  assert.ok(copy.nights.every((n) => n.commentOpensAt === null && n.commentClosesAt === null));
});
