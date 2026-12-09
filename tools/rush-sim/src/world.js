const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { client, must } = require('./http');
const { stateOf, setState, oid } = require('./db');
const { quality, hashInt } = require('./fake');

const SIM_EMAIL = /@sim\.invalid$/i;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const CODE_TTL_MS = 10 * 60 * 1000;
const ROLLOVER_MS = 6 * 60 * 60 * 1000;
const TOKENS = 'rushsim_tokens';

const dateIn = (timezone, at = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

const timeIn = (timezone, at = new Date()) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);

const DEFAULT_TOGGLES = {
  ownerLeadsGroup1: true,
  simPublishesInvites: false,
  simBuildsPisSchedule: false,
  autoRunVote: false,
  simMovesSessionPledge: false,
  fastBidcom: false,
};

const DEFAULT_PARAMS = {
  rushees: 200,
  registrationWindowSec: 120,
  nightWindowSec: 150,
  voteDelayMaxSec: 15,
  autoRunVoteSec: 25,
};

class World {
  constructor(config, db) {
    this.config = config;
    this.db = db;
    this.toggles = { ...DEFAULT_TOGGLES, ownerLeadsGroup1: Boolean(config.owner.brotherEmail) };
    this.params = { ...DEFAULT_PARAMS, rushees: config.counts.rushees };
    this.safety = { ok: false, problems: [], checkedAt: null };
    this.tokens = new Map();
    this.rusheeTokens = new Map();
    this.ownerCode = null;
    this.notes = {};
  }

  get tz() {
    return this.config.season.timezone;
  }

  meetingDate(now = new Date()) {
    return dateIn(this.tz, new Date(now.getTime() - ROLLOVER_MS));
  }

  ipFor(key) {
    if (!this.config.spoofIps) return undefined;
    const n = hashInt(`ip:${key}`);
    return `10.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${(n & 254) + 1}`;
  }

  tokenFor(user) {
    const key = String(user._id);
    const cached = this.tokens.get(key);
    if (cached && cached.expires > Date.now()) return cached.token;
    const token = jwt.sign({ id: key, email: user.email, role: user.role, v: user.tokenVersion || 0 }, this.config.jwtSecret, {
      algorithm: 'HS256',
      expiresIn: '24h',
    });
    this.tokens.set(key, { token, expires: Date.now() + TOKEN_TTL_MS });
    return token;
  }

  forgetToken(user) {
    this.tokens.delete(String(user._id));
  }

  api(user) {
    return client('brother', this.config.brotherApi, '/api', { token: this.tokenFor(user), ip: this.ipFor(String(user._id)) });
  }

  publicRush(ipKey) {
    return client('rush', this.config.rushApi, '/v1', { ip: this.ipFor(ipKey) });
  }

  rushAs(email, token) {
    return client('rush', this.config.rushApi, '/v1', { token, ip: this.ipFor(email) });
  }

  async state() {
    return stateOf(this.db);
  }

  async saveState(fields) {
    await setState(this.db, fields);
  }

  users() {
    return this.db.resume.collection('users');
  }

  async simUsers(filter = {}) {
    return this.users().find({ email: SIM_EMAIL, ...filter }).toArray();
  }

  async admin() {
    const state = await this.state();
    const user = state.simAdminId ? await this.users().findOne({ _id: state.simAdminId }) : null;
    if (!user) throw new Error('Run Setup first: the sim admin account is missing.');
    return user;
  }

  async brothers() {
    const state = await this.state();
    const committee = new Set((state.bidcomIds || []).map(String));
    const rows = await this.users().find({ email: SIM_EMAIL, role: 'brother', isActive: true }).sort({ _id: 1 }).toArray();
    return rows.map((u) => ({ ...u, bidcom: committee.has(String(u._id)) }));
  }

  async pledges() {
    return this.users().find({ email: SIM_EMAIL, role: 'pledge', isActive: true }).sort({ _id: 1 }).toArray();
  }

  async ownerBrother() {
    const email = this.config.owner.brotherEmail;
    return email ? this.users().findOne({ email }) : null;
  }

  async seasonId() {
    const state = await this.state();
    if (!state.seasonId) throw new Error('Run Setup first: there is no sim season.');
    return state.seasonId;
  }

  async season() {
    const admin = await this.admin();
    const id = await this.seasonId();
    return must(await this.api(admin).get(`/rush/seasons/${id}`), 'Loading the season').data;
  }

  async roster({ withRows = true } = {}) {
    const seasonId = await this.seasonId();
    const registrations = await this.db.intake.collection('registrations').find({ seasonId }).sort({ createdAt: 1 }).toArray();
    const rows = withRows ? await this.db.resume.collection('rushees').find({ seasonId: oid(seasonId) }).toArray() : [];
    const byIntake = new Map(rows.map((r) => [String(r.intakeId), r]));
    return registrations.map((reg) => {
      const row = byIntake.get(String(reg._id));
      return {
        regId: String(reg._id),
        email: reg.email,
        firstName: reg.firstName,
        lastName: reg.lastName,
        major: reg.major,
        checkinToken: reg.checkinToken,
        invites: reg.invites || null,
        pis: reg.pis || null,
        pisAssigned: reg.pisAssigned || null,
        sim: SIM_EMAIL.test(reg.email),
        rusheeId: row ? String(row._id) : null,
        anonCode: row?.anonCode || null,
        column: row?.sort?.column || null,
        version: row?.sort?.version || 0,
        marks: row?.invites || {},
        q: quality(reg.email),
      };
    });
  }

  async qualityMaps(force = false) {
    if (!force && this.qualityCache && this.qualityCache.expires > Date.now()) return this.qualityCache;
    if (this.qualityLoading) return this.qualityLoading;
    this.qualityLoading = (async () => {
      const roster = await this.roster();
      const byId = new Map();
      const byCode = new Map();
      roster.forEach((r) => {
        if (r.rusheeId) byId.set(r.rusheeId, r.q);
        if (r.anonCode) byCode.set(r.anonCode, r.q);
      });
      this.qualityCache = { byId, byCode, expires: Date.now() + 15000 };
      return this.qualityCache;
    })().finally(() => {
      this.qualityLoading = null;
    });
    return this.qualityLoading;
  }

  async qualityOf(rusheeId) {
    let maps = await this.qualityMaps();
    if (!maps.byId.has(String(rusheeId)) && Date.now() - (this.qualityRefreshedAt || 0) > 2000) {
      this.qualityRefreshedAt = Date.now();
      maps = await this.qualityMaps(true);
    }
    return maps.byId.get(String(rusheeId)) ?? 0.5;
  }

  async qualityOfCode(code) {
    let maps = await this.qualityMaps();
    if (!maps.byCode.has(code) && Date.now() - (this.qualityRefreshedAt || 0) > 2000) {
      this.qualityRefreshedAt = Date.now();
      maps = await this.qualityMaps(true);
    }
    return maps.byCode.get(code) ?? 0.5;
  }

  codeHash(email, code) {
    return crypto.createHmac('sha256', this.config.rushCodeKey).update(`${email}:${code}`).digest('hex');
  }

  async writeCode(email, code) {
    const now = Date.now();
    await this.db.intake.collection('emailcodes').updateOne(
      { email },
      { $set: { codeHash: this.codeHash(email, code), expiresAt: new Date(now + CODE_TTL_MS), attempts: 0, lastSentAt: new Date(now) } },
      { upsert: true }
    );
  }

  async loadRusheeTokens() {
    const rows = await this.db.resume.collection(TOKENS).find({}).toArray();
    rows.forEach((r) => this.rusheeTokens.set(r._id, r.token));
  }

  async rememberRusheeToken(email, token) {
    this.rusheeTokens.set(email, token);
    await this.db.resume.collection(TOKENS).updateOne({ _id: email }, { $set: { token } }, { upsert: true });
  }

  async rusheeToken(email) {
    if (this.rusheeTokens.has(email)) return this.rusheeTokens.get(email);
    let token;
    if (this.config.rushJwtSecret) {
      token = jwt.sign({}, this.config.rushJwtSecret, { algorithm: 'HS256', audience: 'rush', issuer: 'rush-public', subject: email, expiresIn: '14d' });
    } else {
      const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
      await this.writeCode(email, code);
      const res = await this.publicRush(email).post('/auth/verify', { email, code });
      token = must(res, `Signing in ${email}`).token;
    }
    await this.rememberRusheeToken(email, token);
    return token;
  }

  async rushee(email) {
    return this.rushAs(email, await this.rusheeToken(email));
  }
}

module.exports = { World, SIM_EMAIL, TOKENS, dateIn, timeIn };
