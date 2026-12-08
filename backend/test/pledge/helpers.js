process.env.JWT_SECRET = 'pledge-test-secret-that-is-at-least-32-characters';
process.env.RUSH_DB_NAME = 'rush_public_pledge_test';
delete process.env.ANTHROPIC_API_KEY;
delete process.env.CLAUDE_VERTEX_PROJECT;

const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { User, Feature, FeedbackTerm } = require('../../src/models');
const { generateToken } = require('../../src/utils/jwt');
const { clearFeatureCache } = require('../../src/utils/features');
const { PermissionGroup, PermissionAudit } = require('../../src/permissions/models');
const { clearPermissionCache } = require('../../src/permissions/resolver');
const { PointsSemester, PointsEntry } = require('../../src/points/models');
const models = require('../../src/pledge/models');
const routes = require('../../src/routes');

const PLEDGE_MODELS = [models.PledgeTask, models.PledgeTaskSubmission, models.FeedbackSession, models.FeedbackSessionSheet, models.MockInterviewRound, models.MockInterviewPair];

let server;

const start = async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: 'pledge_test' });
  await Promise.all([PermissionGroup.init(), FeedbackTerm.init(), PointsSemester.init(), PointsEntry.init(), ...PLEDGE_MODELS.map((M) => M.init())]);
  const app = express();
  app.use(express.json());
  app.use('/api', routes);
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.status(500).json({ error: true, message: err.message });
  });
  return app;
};

const stop = async () => {
  await mongoose.disconnect();
  await server?.stop();
};

const reset = async () => {
  await Promise.all([
    User.deleteMany({}),
    Feature.deleteMany({}),
    FeedbackTerm.deleteMany({}),
    PermissionGroup.deleteMany({}),
    PermissionAudit.deleteMany({}),
    PointsSemester.deleteMany({}),
    PointsEntry.deleteMany({}),
    mongoose.connection.db.collection('pledgework.files').deleteMany({}),
    mongoose.connection.db.collection('pledgework.chunks').deleteMany({}),
    ...PLEDGE_MODELS.map((M) => M.deleteMany({})),
  ]);
  clearFeatureCache();
  clearPermissionCache();
};

let counter = 0;

const makeUser = async (role, extra = {}) => {
  counter += 1;
  const user = await User.create({
    email: `member${counter}@example.com`,
    firstName: 'Sample',
    lastName: `Member${counter}`,
    password: 'not-a-real-password-1',
    role,
    ...extra,
  });
  return {
    id: String(user._id),
    name: `${user.firstName} ${user.lastName}`,
    token: generateToken({ id: String(user._id), email: user.email, role, tokenVersion: user.tokenVersion }),
  };
};

const makeOwner = () => makeUser('admin', { owner: true });

const as = (app, user) => {
  const auth = (req) => (user ? req.set('Authorization', `Bearer ${user.token}`) : req);
  return {
    get: (path) => auth(request(app).get(`/api${path}`)),
    post: (path, body = {}) => auth(request(app).post(`/api${path}`)).send(body),
    put: (path, body = {}) => auth(request(app).put(`/api${path}`)).send(body),
    delete: (path) => auth(request(app).delete(`/api${path}`)),
    upload: (path, fields = {}, file = null) => {
      const req = auth(request(app).put(`/api${path}`));
      Object.entries(fields).forEach(([k, v]) => req.field(k, v));
      if (file) req.attach('file', file.buffer, { filename: file.name, contentType: file.type });
      else req.field('_', '');
      return req;
    },
  };
};

const openFeatures = async (keys = ['pledgeProgram', 'aiSummaries']) => {
  await Feature.insertMany(keys.map((key) => ({ key, audience: 'everyone' })));
  clearFeatureCache();
};

const grant = async (app, owner, name, permissions, members) => {
  const res = await as(app, owner).post('/permissions/groups', { name, permissions, members: members.map((m) => m.id) });
  if (res.status !== 201) throw new Error(res.body.message);
};

const term = () => FeedbackTerm.create({ term: 'Spring', year: 2027, active: true });

const pointsSemester = () => PointsSemester.create({ term: 'Spring', year: 2027, status: 'active' });

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200, 0x20), Buffer.from('\n%%EOF\n')]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const files = {
  pdf: { buffer: PDF, name: 'brief.pdf', type: 'application/pdf' },
  png: { buffer: PNG, name: 'slide.png', type: 'image/png' },
  fakePdf: { buffer: Buffer.from('<html><script>alert(1)</script></html>'), name: 'sneaky.pdf', type: 'application/pdf' },
  big: { buffer: Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]), name: 'big.pdf', type: 'application/pdf' },
};

module.exports = {
  start,
  stop,
  reset,
  makeUser,
  makeOwner,
  as,
  openFeatures,
  grant,
  term,
  pointsSemester,
  files,
  HOUR,
  DAY,
  User,
  Feature,
  PointsEntry,
  ...models,
};
