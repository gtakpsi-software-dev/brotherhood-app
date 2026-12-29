process.env.VOYAGE_API_KEY = 'test-key';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const mongoose = require('mongoose');
const { start, stop, makeUser, as } = require('../points/helpers');
const { Resume } = require('../../src/models');

const SIMILARITY = { tidy: 0.05, hello: 0.21, 'software engineering': 0.45, ava: 0.45 };
const realPost = axios.post;

let app;
let viewer;
let requests = [];

const search = async (q) => {
  const res = await as(app, viewer).get(`/resumes/search?group=brothers&q=${encodeURIComponent(q)}`);
  assert.equal(res.status, 200);
  return res.body.data.map((d) => ({ name: d.name, reasons: d.reasons }));
};

before(async () => {
  axios.post = async (url, body) => {
    requests.push(body);
    const cos = SIMILARITY[body.input];
    return { data: { data: [{ embedding: [cos, Math.sqrt(1 - cos * cos)] }] } };
  };
  app = await start();
  viewer = await makeUser('brother', { firstName: 'Viewer', lastName: 'One' });
  await makeUser('brother', { firstName: 'Ava', lastName: 'Lopez' });
  const owner = await makeUser('brother', { firstName: 'Sam', lastName: 'Park' });
  await Resume.create({
    name: 'Sam Park',
    major: 'Economics',
    graduationYear: '2027',
    owner: owner.id,
    uploadedBy: owner.id,
    fileId: new mongoose.Types.ObjectId(),
    embedding: [1, 0],
  });
});

after(async () => {
  axios.post = realPost;
  await stop();
});

test('unrelated searches return nobody', async () => {
  assert.deepEqual(await search('tidy'), []);
  assert.deepEqual(await search('hello'), []);
});

test('a related search still finds similar experience', async () => {
  requests = [];
  assert.deepEqual(await search('software engineering'), [{ name: 'Sam Park', reasons: ['Similar experience'] }]);
  assert.equal(requests[0].input_type, 'query');
});

test('searching a name only returns that person', async () => {
  requests = [];
  assert.deepEqual(await search('ava'), [{ name: 'Ava Lopez', reasons: [] }]);
  assert.equal(requests.length, 0);
});
