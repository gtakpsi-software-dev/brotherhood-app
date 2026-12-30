const http = require('http');
const mongoose = require('mongoose');
const request = require('supertest');
const sharp = require('sharp');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createApp } = require('../src/app');
const models = require('../src/models');

const JWT_SECRET = 'test-jwt-secret-0123456789abcdef0123456789';
const CODE_KEY = 'test-code-key-0123456789abcdef0123456789ab';
const ORIGIN = 'https://rush.example.test';
const SEASON_ID = '65f000000000000000000001';
const HOUR = 60 * 60 * 1000;

const FORM = {
  majors: ['Computer Science', 'Economics'],
  classYears: ['First', 'Second', 'Third', 'Fourth', 'Fifth+'],
  pronouns: ['he/him', 'she/her', 'they/them'],
  exposure: ['Instagram Account', 'Flyer Found on Campus', 'Interest Night'],
};

const PROFILE = {
  firstName: 'Test',
  lastName: 'Rushee',
  pronouns: 'they/them',
  phone: '(404) 555-0134',
  housing: 'North Avenue East',
  major: 'Computer Science',
  classYear: 'Second',
  exposure: 'Interest Night',
};

const picture = (width = 120, height = 160) => sharp({ create: { width, height, channels: 3, background: '#2f6fb3' } });

const loadImages = async () => {
  const [JPEG, PNG, WEBP] = await Promise.all([picture().jpeg().toBuffer(), picture().png().toBuffer(), picture().webp().toBuffer()]);
  Object.assign(module.exports, { JPEG, PNG, WEBP });
};

let mongo;
let ipCounter = 0;

const nextIp = () => {
  ipCounter += 1;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

const startDb = async () => {
  [mongo] = await Promise.all([MongoMemoryServer.create(), loadImages()]);
  await mongoose.connect(mongo.getUri(), { dbName: 'rush_public' });
  await Promise.all(Object.values(models).map((model) => model.init()));
};

const stopDb = async () => {
  await mongoose.disconnect();
  await mongo.stop();
};

const clearDb = async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
};

const createHarness = (config = {}) => {
  const sent = [];
  const mailer = { sendCode: async (email, code) => sent.push({ email, code }) };
  const app = createApp({
    config: { jwtSecret: JWT_SECRET, codeKey: CODE_KEY, webOrigins: [ORIGIN], seasonCacheMs: 0, ...config },
    mailer,
  });
  const server = http.createServer(app).listen(0);
  const api = () => request(server);

  const lastCode = (email) => [...sent].reverse().find((item) => item.email === email)?.code;

  const signIn = async (email) => {
    await api().post('/v1/auth/code').set('X-Forwarded-For', nextIp()).send({ email }).expect(202);
    const code = lastCode(email);
    const res = await api().post('/v1/auth/verify').set('X-Forwarded-For', nextIp()).send({ email, code }).expect(200);
    return res.body.token;
  };

  const as = (token) => ({
    get: (path) => api().get(path).set('Authorization', `Bearer ${token}`),
    post: (path) => api().post(path).set('Authorization', `Bearer ${token}`),
    patch: (path) => api().patch(path).set('Authorization', `Bearer ${token}`),
    put: (path) => api().put(path).set('Authorization', `Bearer ${token}`),
    delete: (path) => api().delete(path).set('Authorization', `Bearer ${token}`),
  });

  const register = async (email, profile = {}) => {
    const token = await signIn(email);
    await as(token).post('/v1/me').send({ ...PROFILE, ...profile }).expect(201);
    return token;
  };

  const close = () => new Promise((resolve) => server.close(resolve));

  return { api, as, sent, lastCode, signIn, register, close, server };
};

const seasonDoc = (overrides = {}) => ({
  _id: 'current',
  seasonId: SEASON_ID,
  name: 'Spring 2027',
  status: 'open',
  timezone: 'America/New_York',
  registrationOpensAt: new Date(Date.now() - 24 * HOUR),
  registrationClosesAt: new Date(Date.now() + 7 * 24 * HOUR),
  nights: [
    {
      id: 'night-1',
      name: 'Night 1',
      startsAt: new Date(Date.now() + 2 * 24 * HOUR),
      endsAt: new Date(Date.now() + 2 * 24 * HOUR + 2 * HOUR),
      location: 'Student Center',
      details: 'Business casual',
    },
  ],
  form: FORM,
  pis: { intro: 'Sign up for a time.', locationText: 'Room 100', rescheduleCutoffHours: 12, flexWindowMinutes: 30 },
  contactEmail: 'rush@example.test',
  version: 1,
  publishedAt: new Date(),
  ...overrides,
});

const seedSeason = async (overrides) => {
  const doc = seasonDoc(overrides);
  await mongoose.connection.db.collection('season').replaceOne({ _id: 'current' }, doc, { upsert: true });
  return doc;
};

const setSeason = (changes) => mongoose.connection.db.collection('season').updateOne({ _id: 'current' }, { $set: changes });

const createSlot = async ({ startsInHours = 48, capacity = 3, booked = 0, closed = false, fallback = false, seasonId = SEASON_ID } = {}) => {
  const startsAt = new Date(Date.now() + startsInHours * HOUR + Math.floor(Math.random() * 1000) * 1000);
  const slot = await models.PisSlot.create({
    seasonId,
    startsAt,
    endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
    capacity,
    booked,
    closed,
    fallback,
  });
  return slot.toObject();
};

const invite = (email, invites) => models.Registration.collection.updateOne({ email }, { $set: { invites } });

const invitePis = (email) => invite(email, { pis: { publishedAt: new Date() } });

const photoFiles = () => mongoose.connection.db.collection('rushphotos.files').find().toArray();
const photoChunks = () => mongoose.connection.db.collection('rushphotos.chunks').countDocuments();

module.exports = {
  picture,
  JWT_SECRET,
  CODE_KEY,
  ORIGIN,
  SEASON_ID,
  HOUR,
  FORM,
  PROFILE,
  nextIp,
  startDb,
  stopDb,
  clearDb,
  createHarness,
  seedSeason,
  setSeason,
  createSlot,
  invite,
  invitePis,
  photoFiles,
  photoChunks,
  models,
};
