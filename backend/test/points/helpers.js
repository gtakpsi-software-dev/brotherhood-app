process.env.JWT_SECRET = 'points-test-secret-that-is-at-least-32-characters';
process.env.RUSH_DB_NAME = 'rush_public_points_test';

const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { User, Feature } = require('../../src/models');
const { generateToken } = require('../../src/utils/jwt');
const { clearFeatureCache } = require('../../src/utils/features');
const { PermissionGroup, PermissionAudit } = require('../../src/permissions/models');
const { clearPermissionCache } = require('../../src/permissions/resolver');
const models = require('../../src/points/models');
const routes = require('../../src/routes');

const { PointsSemester, PointsCategory, ChapterEvent, EventAttendance, PointsEntry } = models;

let server;

const start = async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: 'points_test' });
  await Promise.all([PermissionGroup.init(), PointsSemester.init(), PointsCategory.init(), ChapterEvent.init(), EventAttendance.init(), PointsEntry.init()]);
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
    PermissionGroup.deleteMany({}),
    PermissionAudit.deleteMany({}),
    PointsSemester.deleteMany({}),
    PointsCategory.deleteMany({}),
    ChapterEvent.deleteMany({}),
    EventAttendance.deleteMany({}),
    PointsEntry.deleteMany({}),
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
  return { id: String(user._id), token: generateToken({ id: String(user._id), email: user.email, role, tokenVersion: user.tokenVersion }) };
};

const makeOwner = () => makeUser('admin', { owner: true });

const as = (app, user) => {
  const auth = (req) => (user ? req.set('Authorization', `Bearer ${user.token}`) : req);
  return {
    get: (path) => auth(request(app).get(`/api${path}`)),
    post: (path, body = {}) => auth(request(app).post(`/api${path}`)).send(body),
    put: (path, body = {}) => auth(request(app).put(`/api${path}`)).send(body),
    delete: (path) => auth(request(app).delete(`/api${path}`)),
  };
};

const openFeatures = async () => {
  await Feature.insertMany([
    { key: 'points', audience: 'everyone' },
    { key: 'events', audience: 'everyone' },
  ]);
  clearFeatureCache();
};

const grant = async (app, owner, name, permissions, members) => {
  const res = await as(app, owner).post('/permissions/groups', { name, permissions, members: members.map((m) => m.id) });
  if (res.status !== 201) throw new Error(res.body.message);
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

const semester = (extra = {}) => PointsSemester.create({ term: 'Spring', year: 2027, status: 'active', ...extra });

const category = (semesterId, extra = {}) => PointsCategory.create({ semesterId, name: 'Chapter', type: 'Attendance', defaultPoints: 10, ...extra });

const event = (semesterId, extra = {}) => {
  const now = Date.now();
  return ChapterEvent.create({
    semesterId,
    name: 'Sample meeting',
    points: 10,
    startsAt: new Date(now - 10 * MINUTE),
    endsAt: new Date(now + HOUR),
    checkInOpensAt: new Date(now - 40 * MINUTE),
    checkInClosesAt: new Date(now + HOUR),
    ...extra,
  });
};

let batch = 0;
const batchId = () => {
  batch += 1;
  return `batch-${Date.now()}-${batch}`;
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
  semester,
  category,
  event,
  batchId,
  MINUTE,
  HOUR,
  User,
  ...models,
};
