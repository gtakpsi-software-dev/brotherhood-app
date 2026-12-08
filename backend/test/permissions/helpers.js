process.env.JWT_SECRET = 'permissions-test-secret-at-least-32-characters';
process.env.RUSH_DB_NAME = 'rush_public_permissions_test';

const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { User, Feature, FeedbackTerm } = require('../../src/models');
const { generateToken } = require('../../src/utils/jwt');
const { clearFeatureCache } = require('../../src/utils/features');
const { PermissionGroup, PermissionAudit } = require('../../src/permissions/models');
const { clearPermissionCache } = require('../../src/permissions/resolver');
const RushSeason = require('../../src/rush/models/RushSeason');
const { forgetLive } = require('../../src/rush/liveCache');
const { intake } = require('../../src/rush/intake');
const routes = require('../../src/routes');

let server;

const start = async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: 'permissions_test' });
  await Promise.all([PermissionGroup.init(), PermissionAudit.init(), RushSeason.init(), intake().Slot.init()]);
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
    RushSeason.deleteMany({}),
    intake().Season.deleteMany({}),
    intake().Slot.deleteMany({}),
  ]);
  clearFeatureCache();
  clearPermissionCache();
  forgetLive();
};

let counter = 0;

const makeUser = async (role, extra = {}) => {
  counter += 1;
  const user = await User.create({
    email: `person${counter}@example.com`,
    firstName: 'Sample',
    lastName: `Member${counter}`,
    password: 'not-a-real-password-1',
    role,
    ...extra,
  });
  return { id: String(user._id), token: generateToken({ id: String(user._id), email: user.email, role, tokenVersion: user.tokenVersion }) };
};

const makeOwner = () => makeUser('admin', { owner: true });

const as = (app, user, prefix = '/api/permissions') => {
  const auth = (req) => req.set('Authorization', `Bearer ${user.token}`);
  return {
    get: (path) => auth(request(app).get(`${prefix}${path}`)),
    post: (path, body = {}) => auth(request(app).post(`${prefix}${path}`)).send(body),
    put: (path, body = {}) => auth(request(app).put(`${prefix}${path}`)).send(body),
    patch: (path, body = {}) => auth(request(app).patch(`${prefix}${path}`)).send(body),
    delete: (path) => auth(request(app).delete(`${prefix}${path}`)),
  };
};

const api = (app, user) => as(app, user, '/api');

const myPermissions = async (app, user) => (await as(app, user).get('/me')).body.data.permissions;

const setRushAudience = async (audience) => {
  await Feature.findOneAndUpdate({ key: 'rush' }, { $set: { audience } }, { upsert: true });
  clearFeatureCache();
};

module.exports = {
  start,
  stop,
  reset,
  makeUser,
  makeOwner,
  as,
  api,
  myPermissions,
  setRushAudience,
  User,
  PermissionGroup,
  PermissionAudit,
  RushSeason,
  clearPermissionCache,
};
