const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('./helpers');

let app;

before(async () => {
  app = await h.start();
});
after(h.stop);
beforeEach(h.reset);

const cast = async () => {
  await h.openFeatures();
  await h.term();
  return {
    pledgeEd: await h.makeUser('brother', { pledgeEd: true }),
    a: await h.makeUser('pledge'),
    b: await h.makeUser('pledge'),
    c: await h.makeUser('pledge'),
    d: await h.makeUser('pledge'),
  };
};

const createTask = async (people, body) => {
  const res = await h.as(app, people.pledgeEd).post('/pledge-program/tasks', { title: 'Paddle task', ...body });
  assert.equal(res.status, 201, res.body.message);
  return res.body.data;
};

const submit = (who, task, fields, file) => h.as(app, who).upload(`/pledge-program/tasks/${task.id}/submission`, fields, file);

test('each submission type takes only what it asks for', async () => {
  const people = await cast();
  const link = await createTask(people, { submission: 'link' });
  const text = await createTask(people, { submission: 'text' });
  const file = await createTask(people, { submission: 'file' });
  const none = await createTask(people, { submission: 'none' });
  const any = await createTask(people, { submission: 'any' });

  assert.equal((await submit(people.a, link, { text: 'Not a link' })).status, 400);
  assert.equal((await submit(people.a, link, { link: 'http://example.com/deck' })).status, 400);
  assert.equal((await submit(people.a, link, { link: 'javascript:alert(1)' })).status, 400);
  assert.equal((await submit(people.a, link, { link: 'https://example.com/deck' })).status, 200);
  assert.equal((await submit(people.a, text, {}, h.files.pdf)).status, 400);
  assert.equal((await submit(people.a, text, { text: 'My reflection on the week.' })).status, 200);
  assert.equal((await submit(people.a, file, { link: 'https://example.com' })).status, 400);
  assert.equal((await submit(people.a, file, {})).status, 400);
  const sent = await submit(people.a, file, {}, h.files.pdf);
  assert.equal(sent.status, 200, sent.body.message);
  assert.equal(sent.body.data.mine.file.contentType, 'application/pdf');
  assert.equal((await submit(people.a, none, { text: 'done' })).status, 400);
  const done = await submit(people.a, none, {});
  assert.equal(done.body.data.mine.status, 'approved');
  assert.equal((await submit(people.a, any, {})).status, 400);
  assert.equal((await submit(people.a, any, { text: 'Notes' }, h.files.png)).status, 200);
});

test('files are checked by magic bytes and size, and served only with a valid signature', async () => {
  const people = await cast();
  const task = await createTask(people, { submission: 'file' });
  const fake = await submit(people.a, task, {}, h.files.fakePdf);
  assert.equal(fake.status, 400);
  const big = await submit(people.a, task, {}, h.files.big);
  assert.equal(big.status, 400);
  assert.match(big.body.message, /5 MB/);
  assert.equal(await h.PledgeTaskSubmission.countDocuments(), 0);

  const ok = await submit(people.a, task, {}, { ...h.files.png, name: '../../etc/passwd.pdf' });
  assert.equal(ok.status, 200);
  const { url, filename } = ok.body.data.mine.file;
  assert.equal(filename, 'passwd.png');
  const served = await request(app).get(`/api${url}`);
  assert.equal(served.status, 200);
  assert.equal(served.headers['content-type'], 'image/png');
  assert.match(served.headers['content-disposition'], /^attachment;/);
  assert.equal(served.headers['x-content-type-options'], 'nosniff');
  assert.equal((await request(app).get(`/api${url.replace(/sig=[^&]+/, 'sig=forged')}`)).status, 403);
  assert.equal((await request(app).get(`/api${url.replace(/exp=\d+/, 'exp=1')}`)).status, 403);

  const replaced = await submit(people.a, task, {}, h.files.pdf);
  assert.equal(replaced.body.data.mine.file.contentType, 'application/pdf');
  const mongoose = require('mongoose');
  assert.equal(await mongoose.connection.db.collection('pledgework.files').countDocuments(), 1);
});

test('late is set on the first hand-in after the due date and kept', async () => {
  const people = await cast();
  const past = await createTask(people, { submission: 'text', dueAt: new Date(Date.now() - h.HOUR).toISOString() });
  const future = await createTask(people, { submission: 'text', dueAt: new Date(Date.now() + h.DAY).toISOString() });
  assert.equal((await submit(people.a, past, { text: 'Sorry this is late.' })).body.data.mine.late, true);
  assert.equal((await submit(people.a, future, { text: 'On time.' })).body.data.mine.late, false);
  await h.PledgeTask.updateOne({ _id: future.id }, { $set: { dueAt: new Date(Date.now() - h.HOUR) } });
  assert.equal((await submit(people.a, future, { text: 'Edited after the due date.' })).body.data.mine.late, false);
  const home = (await h.as(app, people.b).get('/pledge-program/me')).body.data;
  assert.deepEqual(home.tasks.map((t) => t.bucket).sort(), ['overdue', 'overdue']);
});

test('group tasks take one hand-in per group and show the partner', async () => {
  const people = await cast();
  const task = await createTask(people, {
    submission: 'link',
    audience: 'groups',
    groupSubmission: true,
    points: 25,
    groups: [
      { name: 'Pair 1', pledgeIds: [people.a.id, people.b.id] },
      { name: 'Pair 2', pledgeIds: [people.c.id] },
    ],
  });
  await h.pointsSemester();
  const view = (await h.as(app, people.a).get(`/pledge-program/tasks/${task.id}`)).body.data;
  assert.equal(view.group.name, 'Pair 1');
  assert.deepEqual(view.group.members.map((m) => m.id), [people.b.id]);
  assert.equal((await h.as(app, people.d).get(`/pledge-program/tasks/${task.id}`)).status, 404);

  await submit(people.a, task, { link: 'https://example.com/v1' });
  const partner = await submit(people.b, task, { link: 'https://example.com/v2' });
  assert.equal(partner.body.data.mine.link, 'https://example.com/v2');
  assert.equal(await h.PledgeTaskSubmission.countDocuments({ taskId: task.id }), 1);

  const review = (await h.as(app, people.pledgeEd).get(`/pledge-program/tasks/${task.id}`)).body.data;
  assert.equal(review.submissions.length, 1);
  assert.equal(review.submissions[0].group.name, 'Pair 1');
  assert.deepEqual(review.waiting.map((w) => w.group.name), ['Pair 2']);
  assert.equal(review.counts.submitted, 2);

  const approve = await h.as(app, people.pledgeEd).post(`/pledge-program/submissions/${review.submissions[0].id}/review`, { decision: 'approve' });
  assert.equal(approve.status, 200);
  const entries = await h.PointsEntry.find({ source: 'task' }).lean();
  assert.deepEqual(entries.map((e) => String(e.userId)).sort(), [people.a.id, people.b.id].sort());
  assert.ok(entries.every((e) => e.points === 25));
});

test('review returns with a comment, approval locks the hand-in and awards points once', async () => {
  const people = await cast();
  await h.pointsSemester();
  const task = await createTask(people, { submission: 'text', points: 10 });
  const pledgeEd = h.as(app, people.pledgeEd);
  await submit(people.a, task, { text: 'First try.' });
  const id = (await pledgeEd.get(`/pledge-program/tasks/${task.id}`)).body.data.submissions[0].id;

  assert.equal((await pledgeEd.post(`/pledge-program/submissions/${id}/review`, { decision: 'return' })).status, 400);
  const returned = await pledgeEd.post(`/pledge-program/submissions/${id}/review`, { decision: 'return', comment: 'Add your takeaways.' });
  assert.equal(returned.body.data.status, 'returned');
  const seen = (await h.as(app, people.a).get(`/pledge-program/tasks/${task.id}`)).body.data;
  assert.equal(seen.mine.reviewComment, 'Add your takeaways.');
  assert.equal(seen.status, 'returned');
  assert.equal(await h.PointsEntry.countDocuments(), 0);

  await submit(people.a, task, { text: 'Second try with takeaways.' });
  await pledgeEd.post(`/pledge-program/submissions/${id}/review`, { decision: 'approve' });
  await pledgeEd.post(`/pledge-program/submissions/${id}/review`, { decision: 'approve' });
  assert.equal((await submit(people.a, task, { text: 'Third try.' })).status, 409);
  await pledgeEd.post(`/pledge-program/submissions/${id}/review`, { decision: 'return', comment: 'One more thing.' });
  await pledgeEd.post(`/pledge-program/submissions/${id}/review`, { decision: 'approve' });
  const entries = await h.PointsEntry.find({}).lean();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].points, 10);
  assert.equal(entries[0].source, 'task');
  assert.equal(String(entries[0].userId), people.a.id);
});

test('check-off tasks award points when marked done, and tasks without points award none', async () => {
  const people = await cast();
  await h.pointsSemester();
  const paid = await createTask(people, { submission: 'none', points: 5 });
  const free = await createTask(people, { submission: 'none' });
  await submit(people.a, paid, {});
  await submit(people.a, free, {});
  assert.equal((await submit(people.a, paid, {})).status, 409);
  const entries = await h.PointsEntry.find({}).lean();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].points, 5);
});

test('task validation, duplicate, archive and the completion grid', async () => {
  const people = await cast();
  const pledgeEd = h.as(app, people.pledgeEd);
  assert.equal((await pledgeEd.post('/pledge-program/tasks', { title: 'Pairs', audience: 'groups', groups: [{ name: 'A', pledgeIds: [people.a.id] }, { name: 'B', pledgeIds: [people.a.id] }] })).status, 400);
  assert.equal((await pledgeEd.post('/pledge-program/tasks', { title: 'Pairs', groupSubmission: true })).status, 400);
  assert.equal((await pledgeEd.post('/pledge-program/tasks', { title: 'Links', links: [{ url: 'http://example.com' }] })).status, 400);
  assert.equal((await pledgeEd.post('/pledge-program/tasks', { title: 'Brothers', audience: 'selected', pledgeIds: [people.pledgeEd.id] })).status, 400);

  const task = await createTask(people, { submission: 'text', audience: 'selected', pledgeIds: [people.a.id, people.b.id], dueAt: new Date(Date.now() - h.HOUR).toISOString() });
  const attached = await pledgeEd.upload(`/pledge-program/tasks/${task.id}/attachment`, {}, h.files.pdf);
  assert.equal(attached.status, 200, attached.body.message);
  assert.equal((await pledgeEd.upload(`/pledge-program/tasks/${task.id}/attachment`, {}, h.files.fakePdf)).status, 400);
  await submit(people.a, task, { text: 'Done.' });

  const copy = (await pledgeEd.post(`/pledge-program/tasks/${task.id}/duplicate`)).body.data;
  assert.equal(copy.title, 'Paddle task (copy)');
  assert.equal(new Date(copy.dueAt) - new Date(task.dueAt), 7 * h.DAY);
  assert.ok(copy.attachment.url);
  assert.equal(copy.counts, undefined);

  const grid = (await pledgeEd.get('/pledge-program/tasks/grid')).body.data;
  const row = (id) => grid.rows.find((r) => r.pledge.id === id).cells;
  assert.deepEqual(row(people.a.id).map((c) => c?.status), ['submitted', 'todo']);
  assert.deepEqual(row(people.b.id).map((c) => c?.status), ['missing', 'todo']);
  assert.deepEqual(row(people.c.id), [null, null]);

  await pledgeEd.post(`/pledge-program/tasks/${copy.id}/archive`, { archived: true });
  assert.equal((await pledgeEd.get('/pledge-program/tasks')).body.data.tasks.length, 1);
  assert.equal((await h.as(app, people.a).get(`/pledge-program/tasks/${copy.id}`)).status, 404);
  const list = (await pledgeEd.get('/pledge-program/tasks')).body.data;
  assert.equal(list.toReview, 1);
  assert.deepEqual(list.tasks[0].counts, { assigned: 2, todo: 0, missing: 1, submitted: 1, approved: 0, returned: 0, late: 1 });
});
