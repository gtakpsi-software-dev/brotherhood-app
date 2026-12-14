const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { must } = require('../http');
const { log } = require('../log');
const { addToState } = require('../db');
const { personName, simEmail, pickStable } = require('../fake');
const { dateIn } = require('../world');
const { assertSafe } = require('../safety');

const FEATURES = ['rush', 'points', 'events', 'pledgeProgram'];
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const RUBRIC = {
  min: 1,
  max: 5,
  allowNotSeen: true,
  categories: [
    { key: 'whyAkpsi', label: 'Why AKPsi', help: '' },
    { key: 'oneOnOne', label: '1:1 Interactions', help: '' },
    { key: 'group', label: 'Group Interactions', help: '' },
    { key: 'professionalism', label: 'Professionalism', help: '' },
  ],
};

const PIS_QUESTIONS = {
  fixed: [
    { id: 'thursdays', text: 'Are you available Thursdays at 7 PM for chapter?', type: 'mc', options: ['Yes', 'No', 'Most weeks'] },
    { id: 'whyNow', text: 'Why AKPsi, and why now?', type: 'long', options: [] },
    { id: 'setback', text: 'Tell us about a time you led a group through a setback.', type: 'long', options: [] },
  ],
  buckets: [
    {
      id: 'service',
      name: 'Service',
      questions: [
        { id: 'serv1', text: 'What does service mean to you outside of a resume line?' },
        { id: 'serv2', text: 'Describe a community you gave back to and what it taught you.' },
        { id: 'serv3', text: 'If you ran one philanthropy event for us, what would it be?' },
      ],
    },
    {
      id: 'dei',
      name: 'DEI',
      questions: [
        { id: 'dei1', text: 'Tell us about working with someone whose background was very different from yours.' },
        { id: 'dei2', text: 'How would you make a new member feel they belong?' },
      ],
    },
  ],
  verdict: [
    { id: 'bid', text: 'Would you extend this rushee a bid?', type: 'mc', options: ['Yes', 'No', 'Unsure'] },
    { id: 'why', text: 'Why or why not?', type: 'long', options: [] },
  ],
};

const iso = (ms) => new Date(ms).toISOString();

const atHour = (ms, hour) => {
  const d = new Date(ms);
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime() + hour * HOUR;
};

const baseUser = (fields, hash, now) => ({
  password: hash,
  role: 'brother',
  alumniEditor: false,
  pledgeEd: false,
  owner: false,
  isActive: true,
  tokenVersion: 0,
  createdAt: now,
  updatedAt: now,
  __v: 0,
  ...fields,
});

const ensureUsers = async (world) => {
  const { config } = world;
  const users = world.users();
  const now = new Date();
  const hash = await bcrypt.hash(crypto.randomBytes(24).toString('base64url'), 10);
  const state = await world.state();

  let admin = state.simAdminId ? await users.findOne({ _id: state.simAdminId }) : null;
  if (!admin) {
    const name = personName(3, 'chair');
    const email = simEmail(name.firstName, name.lastName, 'chair');
    admin = await users.findOne({ email });
    if (!admin) {
      const doc = baseUser({ ...name, email, role: 'admin', owner: true, pledgeClass: { term: 'Fall', year: 2023 }, directory: { status: 'Active' } }, hash, now);
      const { insertedId } = await users.insertOne(doc);
      admin = { ...doc, _id: insertedId };
    }
    await world.saveState({ simAdminId: admin._id });
  }

  const existing = await world.brothers();
  const taken = new Set(existing.map((b) => b.email));
  const docs = [];
  for (let i = 1; i <= config.counts.brothers; i += 1) {
    const name = personName(i, 'brother');
    const email = simEmail(name.firstName, name.lastName, `b${String(i).padStart(3, '0')}`);
    if (taken.has(email)) continue;
    docs.push(
      baseUser(
        {
          ...name,
          email,
          pledgeClass: { term: pickStable(['Spring', 'Fall'], email), year: 2022 + (i % 4) },
          directory: { status: pickStable(['Active', 'Active', 'Active', 'Experienced'], email) },
        },
        hash,
        now
      )
    );
  }
  if (docs.length) await users.insertMany(docs, { ordered: false });
  const tag = (u) => Number(u.email.match(/\.b(\d{3})@/)[1]);
  const ordered = (await world.users().find({ email: /\.b\d{3}@sim\.invalid$/ }).toArray()).sort((a, b) => tag(a) - tag(b));
  await world.saveState({ bidcomIds: ordered.slice(0, config.counts.bidcom).map((b) => b._id) });

  const owners = [
    { email: config.owner.adminEmail, role: 'admin', label: 'owner admin' },
    { email: config.owner.brotherEmail, role: 'brother', label: 'owner brother' },
  ].filter((o) => o.email);
  for (const owner of owners) {
    const found = await users.findOne({ email: owner.email });
    if (found) {
      if (found.role !== owner.role) log.warn(`The ${owner.label} account ${owner.email} already exists with role ${found.role}; leaving it as is.`);
      if (!found.password) log.warn(`The ${owner.label} account has no password yet, so you can't sign in with it.`);
      continue;
    }
    if (!config.owner.password) {
      log.warn(`SIM_OWNER_PASSWORD is not set, so the ${owner.label} account was not created.`);
      continue;
    }
    const ownerHash = await bcrypt.hash(config.owner.password, 12);
    const { insertedId } = await users.insertOne(
      baseUser(
        {
          email: owner.email,
          firstName: config.owner.firstName,
          lastName: config.owner.lastName,
          role: owner.role,
          pledgeClass: { term: 'Fall', year: 2024 },
          directory: { status: 'Active' },
        },
        ownerHash,
        now
      )
    );
    await addToState(world.db, 'ownerCreatedIds', insertedId);
    log.ok(`Created the ${owner.label} account ${owner.email}.`);
  }
  return { admin, created: docs.length, brothers: ordered.length };
};

const checkPairing = async (world, admin) => {
  const me = await world.api(admin).get('/auth/me');
  if (me.status === 401) {
    throw new Error('The brother API rejected a token for a user in this database. Either SIM_JWT_SECRET differs from the API\'s JWT_SECRET or the API runs on a different database.');
  }
  must(me, 'Checking the brother API');
  const probe = 'pairing.probe@sim.invalid';
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  await world.writeCode(probe, code);
  const verify = await world.publicRush(probe).post('/auth/verify', { email: probe, code });
  if (!verify.ok) {
    throw new Error(`rush-public would not accept a code written to ${world.config.intakeDb}.emailcodes (${verify.status} ${verify.message}). Check SIM_RUSH_CODE_KEY and that rush-public uses this intake database.`);
  }
  log.ok('Brother API and rush-public both accept the sim\'s tokens and codes.');
};

const enableFeatures = async (world, admin) => {
  const state = await world.state();
  if (!state.featuresBefore) {
    const saved = await world.db.resume.collection('features').find({ key: { $in: FEATURES } }).toArray();
    const before = Object.fromEntries(FEATURES.map((key) => [key, saved.find((f) => f.key === key)?.audience || null]));
    await world.saveState({ featuresBefore: before });
  }
  const api = world.api(admin);
  for (const key of FEATURES) must(await api.patch(`/features/${key}`, { audience: 'everyone' }), `Turning on ${key}`);
  log.ok(`Feature switches on for everyone: ${FEATURES.join(', ')}.`);
};

const nightsFor = (now) => {
  const day = (n, hour) => atHour(now + n * DAY, hour);
  return [
    { name: 'Cookie Decorating', kind: 'event', startsAt: iso(day(1, 22)), endsAt: iso(day(1, 24)), location: 'Student Center Ballroom', details: 'Pre-rush event. Come meet brothers.' },
    { name: 'Night 1', kind: 'open', startsAt: iso(day(2, 22)), endsAt: iso(day(3, 1)), location: 'Scheller College of Business, Room 100', details: 'Business casual.' },
    { name: 'Night 2', kind: 'open', startsAt: iso(day(3, 22)), endsAt: iso(day(4, 1)), location: 'Scheller College of Business, Room 100', details: 'Business casual.' },
    { name: 'Closed Night', kind: 'closed', startsAt: iso(day(7, 22)), endsAt: iso(day(8, 1)), location: 'Scheller College of Business, Room 200', details: 'Business professional. Invite only.' },
  ];
};

const ensureSeason = async (world, admin) => {
  const { config } = world;
  const api = world.api(admin);
  const state = await world.state();
  const seasons = must(await api.get('/rush/seasons'), 'Listing seasons').data;
  let season = state.seasonId ? seasons.find((s) => String(s.id) === String(state.seasonId)) : null;
  if (!season) {
    const clash = seasons.find((s) => s.term === config.season.term && s.year === config.season.year);
    if (clash) throw new Error(`${clash.name} already exists and the sim didn't create it. Set SIM_SEASON_YEAR to a free year.`);
    const live = seasons.find((s) => s.status === 'live');
    if (live) throw new Error(`${live.name} is live and the sim didn't create it. Close it first or use another database.`);
    season = must(
      await api.post('/rush/seasons', { term: config.season.term, year: config.season.year, name: `${config.season.term} ${config.season.year}`, timezone: config.season.timezone }),
      'Creating the season'
    ).data;
    await world.saveState({ seasonId: String(season.id) });
    log.ok(`Created season ${season.name}.`);
  }
  const id = String(season.id);
  const full = must(await api.get(`/rush/seasons/${id}`), 'Loading the season').data;
  const now = Date.now();
  if (!full.nights.length) {
    const body = {
      registrationOpensAt: iso(now - HOUR),
      registrationClosesAt: iso(now + 30 * DAY),
      nights: nightsFor(now),
      rubric: RUBRIC,
      commentVisibility: 'afterOwn',
      contactEmail: '',
      pis: { intro: 'Pick every time you can make. We will send you one interview time.', locationText: 'Scheller College of Business, 3rd floor', rescheduleCutoffHours: 0, flexWindowMinutes: 30 },
    };
    const saved = must(await api.put(`/rush/seasons/${id}`, body), 'Saving nights, rubric and form').data;
    const byName = Object.fromEntries(saved.nights.map((n) => [n.name, n.id]));
    await world.saveState({ nightIds: { event: byName['Cookie Decorating'], n1: byName['Night 1'], n2: byName['Night 2'], closed: byName['Closed Night'] } });
    log.ok('Saved nights (pre-rush event, Night 1, Night 2, Closed Night), the rubric and the default form.');
  }
  must(
    await api.put(`/rush/pis/seasons/${id}/settings`, { interviewersPerSlot: 2, revealLeadMinutes: 10, availabilityClosesAt: null, questions: PIS_QUESTIONS }),
    'Saving PIS questions'
  );
  const slots = must(await api.get(`/rush/seasons/${id}/slots`), 'Listing PIS slots').data;
  if (!slots.length) {
    const tz = config.season.timezone;
    const pisDay = dateIn(tz, new Date(now + 5 * DAY));
    const fallbackDay = dateIn(tz, new Date(now + 6 * DAY));
    must(await api.post(`/rush/seasons/${id}/slots/generate`, { date: pisDay, startTime: '12:00', endTime: '18:00', lengthMinutes: 30, capacity: 12, fallback: false }), 'Generating PIS slots');
    must(await api.post(`/rush/seasons/${id}/slots/generate`, { date: fallbackDay, startTime: '18:00', endTime: '20:00', lengthMinutes: 30, capacity: 4, fallback: true }), 'Generating fallback slots');
    log.ok(`Generated the PIS window: 12 slots on ${pisDay} and 4 fallback slots on ${fallbackDay}.`);
  }
  const fresh = await world.state();
  const ownerBrother = await world.ownerBrother();
  const members = [...(fresh.bidcomIds || []), ...(ownerBrother ? [ownerBrother._id] : [])].map(String);
  must(await api.put(`/rush/seasons/${id}/bid-committee`, { members }), 'Saving the bid committee');
  const published = must(await api.post(`/rush/seasons/${id}/publish`), 'Publishing the season').data;
  log.ok(`Published ${published.name} (version ${published.publishedVersion}). Bid committee: ${members.length}.`);
  return published;
};

const run = async (world, ctx) => {
  await assertSafe(world);
  ctx.progress('accounts');
  const { admin, created, brothers } = await ensureUsers(world);
  log.ok(`Accounts ready: ${brothers} sim brothers (${created} new), ${world.config.counts.bidcom} on bid committee, sim admin ${admin.email}.`);
  ctx.progress('pairing check');
  await checkPairing(world, admin);
  ctx.progress('feature switches');
  await enableFeatures(world, admin);
  ctx.progress('season');
  const season = await ensureSeason(world, admin);
  const view = await world.publicRush('setup').get('/season');
  if (view.ok && view.data?.season?.name !== season.name) {
    log.warn(`rush-public shows "${view.data?.season?.name || 'no season'}" (it caches for 30 s). If it still differs, the brother API publishes to a different intake database than rush-public reads.`);
  }
  return `season ${season.name} is live`;
};

const ownerCode = async (world) => {
  const email = world.config.owner.rusheeEmail;
  if (!email) throw new Error('Set SIM_OWNER_RUSHEE_EMAIL to get a code for your rushee tab.');
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  await world.writeCode(email, code);
  world.ownerCode = { email, code, expiresAt: Date.now() + 10 * 60 * 1000 };
  log.ok(`Code for ${email}: ${code} (valid 10 minutes, no email sent).`);
  return code;
};

module.exports = { run, ownerCode, ensureUsers, RUBRIC, PIS_QUESTIONS, FEATURES };
