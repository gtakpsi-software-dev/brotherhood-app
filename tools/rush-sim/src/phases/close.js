const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { must } = require('../http');
const { addToState, oid } = require('../db');
const { SIM_EMAIL } = require('../world');

const brief = (data) => {
  if (!data || typeof data !== 'object') return String(data ?? '');
  return Object.entries(data)
    .map(([key, value]) => {
      if (Array.isArray(value)) return `${key} ${value.length}`;
      if (value && typeof value === 'object') return `${key} {${brief(value)}}`;
      return `${key} ${value}`;
    })
    .join(', ');
};

const missingRoute = (res) => res.status === 404 && (res.html || /Cannot (GET|POST)/.test(res.text));

const checkRoutes = async (world) => {
  const admin = await world.admin();
  const seasonId = await world.seasonId();
  const res = await world.api(admin).get(`/rush/seasons/${seasonId}/close`);
  if (missingRoute(res)) {
    world.notes.close = { exists: false, checkedAt: Date.now() };
    return 'season close is not in this brother API yet. Use "Seed pledges directly" instead.';
  }
  world.notes.close = { exists: true, checkedAt: Date.now(), preview: res.data?.data ?? res.data ?? null, status: res.status };
  if (!res.ok) return `the close route exists but answered ${res.status}: ${res.message}`;
  return `season close is available: ${brief(res.data?.data ?? res.data)}`;
};

const pledgeClassOf = (world) => ({ term: world.config.season.term, year: world.config.season.year });

const pledgeClassLabel = (world) => `${world.config.season.term} ${world.config.season.year}`;

const personalEmail = (gtEmail) => `personal.${gtEmail.slice(0, gtEmail.lastIndexOf('@'))}@sim.invalid`;

const tallyReasons = (skipped) =>
  Object.entries(skipped.reduce((all, s) => ({ ...all, [s.reason]: (all[s.reason] || 0) + 1 }), {}))
    .map(([reason, n]) => `${reason} ${n}`)
    .join(', ');

const convert = async (world) => {
  const admin = await world.admin();
  const seasonId = await world.seasonId();
  const api = world.api(admin);
  const preview = await api.get(`/rush/seasons/${seasonId}/close`);
  if (missingRoute(preview)) throw new Error('The convert route is not in this brother API yet. Use "Seed pledges directly".');
  const { bids } = must(preview, 'Loading the season close').data;
  const open = bids.filter((b) => !b.converted && !b.existingUserId && b.gtEmail && SIM_EMAIL.test(b.gtEmail));
  if (!open.length) return `nothing to convert: ${bids.length} bids, ${bids.filter((b) => b.converted).length} already pledges`;
  const emails = Object.fromEntries(open.map((b) => [b.rusheeId, personalEmail(b.gtEmail)]));
  const res = await api.post(`/rush/seasons/${seasonId}/close/convert`, { pledgeClass: pledgeClassLabel(world), emails });
  const data = must(res, 'Converting accepted rushees to pledges').data;
  const skipped = data.skipped.length ? `; skipped ${tallyReasons(data.skipped)}` : '';
  return `${data.created.length} pledge accounts created from ${bids.length} bids with @sim.invalid personal emails${skipped}; season total ${data.converted.created} created, ${data.converted.existing} existing. Claim the sim pledge accounts next so they can sign in.`;
};

const purge = async (world, { skipConvert = false } = {}) => {
  const admin = await world.admin();
  const seasonId = await world.seasonId();
  const season = await world.season();
  const res = await world.api(admin).post(`/rush/seasons/${seasonId}/close/purge`, { confirm: season.name, ...(skipConvert && { skipConvert: true }) });
  if (missingRoute(res)) throw new Error('The purge route is not in this brother API yet. Reset wipes rush data directly instead.');
  const data = must(res, 'Purging rush data');
  return brief(data.data ?? data);
};

const sharedHash = async () => bcrypt.hash(crypto.randomBytes(24).toString('base64url'), 10);

const seedPledges = async (world, { count = 25 } = {}) => {
  const seasonId = await world.seasonId();
  const rows = await world.db.resume.collection('rushees').find({ seasonId: oid(seasonId) }).toArray();
  const outcomes = rows.filter((r) => r.outcome === 'bid');
  const inCloud = rows.filter((r) => r.sort?.column === 'IN_CLOUD');
  const chosen = (outcomes.length ? outcomes : inCloud).slice(0, count);
  const roster = await world.roster();
  const byRushee = new Map(roster.map((r) => [r.rusheeId, r]));
  const picks = chosen.length ? chosen.map((r) => byRushee.get(String(r._id))).filter(Boolean) : [...roster].sort((a, b) => b.q - a.q).slice(0, count);
  const sim = picks.filter((p) => SIM_EMAIL.test(p.email));
  const users = world.users();
  const hash = await sharedHash();
  const now = new Date();
  let created = 0;
  for (const p of sim) {
    if (await users.findOne({ email: p.email })) continue;
    const { insertedId } = await users.insertOne({
      email: p.email,
      password: hash,
      firstName: p.firstName,
      lastName: p.lastName,
      role: 'pledge',
      alumniEditor: false,
      pledgeEd: false,
      owner: false,
      isActive: true,
      tokenVersion: 0,
      pledgeClass: pledgeClassOf(world),
      createdAt: now,
      updatedAt: now,
      __v: 0,
    });
    await addToState(world.db, 'pledgeIds', insertedId);
    created += 1;
  }
  const source = outcomes.length ? 'rushees with a bid' : inCloud.length ? 'the In cloud' : 'the highest-scoring rushees';
  return `${created} sim pledges created from ${source}`;
};

const claimAccounts = async (world) => {
  const hash = await sharedHash();
  const res = await world.users().updateMany({ email: SIM_EMAIL, role: 'pledge', password: { $exists: false } }, { $set: { password: hash, updatedAt: new Date() } });
  return `${res.modifiedCount} sim pledge accounts claimed (no email sent)`;
};

module.exports = { checkRoutes, convert, purge, seedPledges, claimAccounts, missingRoute };
