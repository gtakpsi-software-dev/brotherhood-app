process.env.JWT_SECRET = 'rush-test-secret-that-is-at-least-32-characters';
process.env.RUSH_DB_NAME = 'rush_public_test';

const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { User, Feature } = require('../../src/models');
const { generateToken } = require('../../src/utils/jwt');
const { clearFeatureCache } = require('../../src/utils/features');
const RushSeason = require('../../src/rush/models/RushSeason');
const Rushee = require('../../src/rush/models/Rushee');
const RushComment = require('../../src/rush/models/RushComment');
const RushAttendance = require('../../src/rush/models/RushAttendance');
const RushCommentFlag = require('../../src/rush/models/RushCommentFlag');
const RushBidcomReview = require('../../src/rush/models/RushBidcomReview');
const RushBallot = require('../../src/rush/models/RushBallot');
const RushVote = require('../../src/rush/models/RushVote');
const RushQuickVote = require('../../src/rush/models/RushQuickVote');
const RushBidcomPresence = require('../../src/rush/models/RushBidcomPresence');
const RushAudit = require('../../src/rush/models/RushAudit');
const { forgetLive } = require('../../src/rush/liveCache');
const { intake } = require('../../src/rush/intake');
const rushRoutes = require('../../src/rush/routes');

let server;

const buildApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/api/rush', rushRoutes);
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.status(500).json({ error: true, message: err.message });
  });
  return app;
};

const start = async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: 'resume_db_test' });
  await Promise.all([
    RushSeason.init(),
    Rushee.init(),
    RushComment.init(),
    RushAttendance.init(),
    RushCommentFlag.init(),
    RushBidcomReview.init(),
    RushBallot.init(),
    RushVote.init(),
    RushQuickVote.init(),
    RushBidcomPresence.init(),
    intake().Slot.init(),
  ]);
  return buildApp();
};

const stop = async () => {
  await mongoose.disconnect();
  await server?.stop();
};

const reset = async () => {
  await Promise.all([
    User.deleteMany({}),
    Feature.deleteMany({}),
    RushSeason.deleteMany({}),
    Rushee.deleteMany({}),
    RushComment.deleteMany({}),
    RushAttendance.deleteMany({}),
    RushCommentFlag.deleteMany({}),
    RushBidcomReview.deleteMany({}),
    RushBallot.deleteMany({}),
    RushVote.deleteMany({}),
    RushQuickVote.deleteMany({}),
    RushBidcomPresence.deleteMany({}),
    RushAudit.deleteMany({}),
    intake().Season.deleteMany({}),
    intake().Slot.deleteMany({}),
    intake().Registration.collection.deleteMany({}),
  ]);
  clearFeatureCache();
  forgetLive();
};

let counter = 0;

const makeUser = async (role, extra = {}) => {
  counter += 1;
  const user = await User.create({
    email: `test${counter}@example.com`,
    firstName: 'Test',
    lastName: `Person${counter}`,
    password: 'not-a-real-password-1',
    role,
    ...extra,
  });
  return { id: String(user._id), token: generateToken({ id: String(user._id), email: user.email, role, tokenVersion: user.tokenVersion }) };
};

const makeUsers = async (role, count) => {
  const docs = Array.from({ length: count }, () => {
    counter += 1;
    return {
      _id: new mongoose.Types.ObjectId(),
      email: `test${counter}@example.com`,
      firstName: 'Test',
      lastName: `Person${counter}`,
      password: 'not-a-real-hash',
      role,
      isActive: true,
      tokenVersion: 0,
    };
  });
  await User.collection.insertMany(docs);
  return docs.map((d) => ({ id: String(d._id), token: generateToken({ id: String(d._id), email: d.email, role, tokenVersion: 0 }) }));
};

const setRushAudience = async (audience) => {
  await Feature.findOneAndUpdate({ key: 'rush' }, { $set: { audience } }, { upsert: true });
  clearFeatureCache();
};

const as = (app, user) => {
  const auth = (req) => req.set('Authorization', `Bearer ${user.token}`);
  return {
    get: (path) => auth(request(app).get(`/api/rush${path}`)),
    post: (path, body = {}) => auth(request(app).post(`/api/rush${path}`)).send(body),
    put: (path, body = {}) => auth(request(app).put(`/api/rush${path}`)).send(body),
    patch: (path, body = {}) => auth(request(app).patch(`/api/rush${path}`)).send(body),
    delete: (path) => auth(request(app).delete(`/api/rush${path}`)),
  };
};

const HOUR = 60 * 60 * 1000;
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

const liveSeason = (extra = {}) => {
  const now = Date.now();
  return RushSeason.create({
    name: 'Spring 2027',
    term: 'Spring',
    year: 2027,
    status: 'live',
    nights: [
      { id: 'night1', name: 'Night 1', startsAt: new Date(now - HOUR), endsAt: new Date(now + 2 * HOUR) },
      { id: 'night2', name: 'Night 2', startsAt: new Date(now + 24 * HOUR), endsAt: new Date(now + 27 * HOUR) },
    ],
    ...extra,
  });
};

const savePhoto = () =>
  new Promise((resolve, reject) => {
    const upload = intake().photos().openUploadStream('photo', { contentType: 'image/png' });
    upload.on('finish', () => resolve(upload.id));
    upload.on('error', reject);
    upload.end(PNG);
  });

let rusheeCounter = 0;

const register = async (seasonId, extra = {}) => {
  rusheeCounter += 1;
  const doc = {
    seasonId: String(seasonId),
    email: `rushee${rusheeCounter}@example.com`,
    firstName: 'Sample',
    lastName: `Rushee${rusheeCounter}`,
    pronouns: 'they/them',
    phone: '4045550100',
    housing: 'North Ave',
    major: 'Computer Science',
    classYear: 'First',
    exposure: 'Instagram Ad',
    photo: null,
    pis: null,
    checkinToken: `tok${String(rusheeCounter).padStart(19, '0')}`,
    createdAt: new Date(Date.now() + rusheeCounter),
    updatedAt: new Date(),
    ...extra,
  };
  const { insertedId } = await intake().Registration.collection.insertOne(doc);
  return { ...doc, _id: insertedId };
};

const binary = (req) =>
  req.buffer(true).parse((r, cb) => {
    const chunks = [];
    r.on('data', (c) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });

module.exports = {
  start,
  stop,
  reset,
  makeUser,
  makeUsers,
  setRushAudience,
  as,
  liveSeason,
  savePhoto,
  register,
  binary,
  PNG,
  HOUR,
  RushSeason,
  Rushee,
  RushComment,
  RushAttendance,
  RushCommentFlag,
  RushBidcomReview,
  RushBallot,
  RushVote,
  RushQuickVote,
  RushBidcomPresence,
  RushAudit,
  forgetLive,
  intake,
};
