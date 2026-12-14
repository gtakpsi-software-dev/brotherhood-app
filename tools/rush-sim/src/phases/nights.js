const { must } = require('../http');
const { log } = require('../log');
const { commentFor, sample, shuffle, chance, intBetween, between, brotherBias, revisionFor } = require('../fake');
const { pool } = require('../tasks');
const { oid } = require('../db');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const ATTEND = { n1: 0.82, n2: 0.72 };
const NIGHT_LABEL = { n1: 'Night 1', n2: 'Night 2', closed: 'Closed Night' };
const DOOR_RATE_PER_MIN = 45;

const iso = (value) => (value ? new Date(value).toISOString() : null);

const nightBody = (n) => ({
  id: n.id,
  name: n.name,
  kind: n.kind,
  startsAt: iso(n.startsAt),
  endsAt: iso(n.endsAt),
  location: n.location || '',
  details: n.details || '',
  commentOpensAt: iso(n.commentOpensAt),
  commentClosesAt: iso(n.commentClosesAt),
});

const nightIdFor = async (world, key) => {
  const state = await world.state();
  const id = state.nightIds?.[key];
  if (!id) throw new Error('The sim season has no nights. Run Setup first.');
  return id;
};

const retime = async (world, key) => {
  const admin = await world.admin();
  const api = world.api(admin);
  const seasonId = await world.seasonId();
  const targetId = await nightIdFor(world, key);
  const season = must(await api.get(`/rush/seasons/${seasonId}`), 'Loading the season').data;
  const now = Date.now();
  const nights = season.nights.map((n) => {
    const body = nightBody(n);
    if (n.id === targetId) return { ...body, startsAt: iso(now - 5 * MINUTE), endsAt: iso(now + 3 * HOUR), commentOpensAt: null, commentClosesAt: null };
    const started = n.startsAt && new Date(n.startsAt).getTime() < now;
    if (n.kind !== 'event' && started) {
      const ends = new Date(n.endsAt).getTime();
      return { ...body, endsAt: iso(Math.min(ends, now - 2 * MINUTE)), commentClosesAt: iso(now - MINUTE) };
    }
    return body;
  });
  must(await api.put(`/rush/seasons/${seasonId}`, { nights }), `Moving ${NIGHT_LABEL[key]} to now`);
  must(await api.post(`/rush/seasons/${seasonId}/publish`), 'Republishing the season');
  log.ok(`${NIGHT_LABEL[key]} is happening now (check-in and comments open). Earlier nights are closed for comments.`);
  return targetId;
};

const doorsFor = (attending, checkinSec) => Math.min(12, Math.max(3, Math.ceil(attending / Math.max(1, (checkinSec / 60) * DOOR_RATE_PER_MIN))));

const checkInOne = async (world, door, rushee) => {
  const api = world.api(door);
  if (chance(0.8)) {
    const found = await api.get(`/rush/checkin/token/${rushee.checkinToken}`);
    if (!found.ok) return { ok: false, message: found.message };
    const res = await api.post('/rush/checkin', { rusheeId: found.data.data.rushee.id, method: 'qr' });
    return { ok: res.ok, message: res.message, notInvited: res.data?.data?.notInvited };
  }
  const search = await api.get(`/rush/checkin/search?q=${encodeURIComponent(`${rushee.firstName} ${rushee.lastName}`)}`);
  if (!search.ok) return { ok: false, message: search.message };
  const match = search.data.data.results.find((r) => r.firstName === rushee.firstName && r.lastName === rushee.lastName && !r.checkedIn) || search.data.data.results[0];
  if (!match) return { ok: false, message: 'no search match' };
  const res = await api.post('/rush/checkin', { rusheeId: match.id, method: 'search' });
  return { ok: res.ok, message: res.message, notInvited: res.data?.data?.notInvited };
};

const checkIns = async (world, ctx, { attending, doors, windowMs, label }) => {
  let done = 0;
  let failed = 0;
  let warned = 0;
  const offsets = attending.map(() => Math.random() * windowMs);
  await Promise.all(
    attending.map(async (rushee, i) => {
      await ctx.sleep(offsets[i]);
      const result = await checkInOne(world, doors[i % doors.length], rushee);
      if (result.ok) done += 1;
      else {
        failed += 1;
        if (failed <= 5) log.warn(`Check-in for ${rushee.firstName} ${rushee.lastName} failed: ${result.message}`);
      }
      if (result.notInvited) warned += 1;
      ctx.progress(`${label}: ${done} checked in`);
    })
  );
  return { done, failed, warned };
};

const commentsBy = async (world, ctx, { brother, nightId, rubricKeys, began, startAt, endAt, perBrother }) => {
  await ctx.sleep(between(startAt, endAt * 0.6));
  const api = world.api(brother);
  await api.get('/rush/live');
  let tonight = [];
  for (let attempt = 0; attempt < 3 && !tonight.length; attempt += 1) {
    if (attempt) await ctx.sleep(10000);
    const roster = must(await api.get('/rush/rushees'), 'Loading the roster').data;
    tonight = roster.filter((r) => r.attendedNights.includes(nightId) && !r.myCommentNights.includes(nightId));
  }
  const picks = sample(tonight, perBrother);
  let posted = 0;
  for (const r of picks) {
    if (ctx.stopped()) break;
    const q = await world.qualityOf(r.id);
    const { text, ratings } = commentFor({ q, bias: brotherBias(brother._id), firstName: r.firstName, major: r.major, categories: rubricKeys });
    const res = await api.post(`/rush/rushees/${r.id}/comments`, { text, ratings });
    if (res.ok) posted += 1;
    else if (res.status !== 409) log.warn(`${brother.firstName} couldn't comment: ${res.status} ${res.message}`);
    const left = Math.max(0, endAt - (Date.now() - began));
    await ctx.sleep(Math.min(left / Math.max(1, picks.length), between(3000, 12000)));
  }
  return posted;
};

const runNight = async (world, ctx, key, { attendance, retimed = null } = {}) => {
  const windowMs = world.params.nightWindowSec * 1000;
  const nightId = retimed || (await retime(world, key));
  const admin = await world.admin();
  const season = await world.season();
  const rubricKeys = season.rubric.categories.map((c) => c.key);
  const roster = (await world.roster({ withRows: false })).filter((r) => r.checkinToken);
  const attending = attendance ? attendance(roster) : roster.filter((r) => !r.sim || chance(ATTEND[key] ?? 0.8));
  const brothers = await world.brothers();
  const checkinMs = windowMs * 0.45;
  const doorCount = doorsFor(attending.length, checkinMs / 1000);
  const doors = shuffle(brothers.filter((b) => !b.bidcom)).slice(0, doorCount);
  log.info(`${NIGHT_LABEL[key]}: ${attending.length} rushees arriving over ${Math.round(checkinMs / 1000)} s, ${doors.length} door brothers, ${brothers.length} brothers commenting over ${Math.round(windowMs / 1000)} s.`);
  const began = Date.now();
  const comments = Promise.all(
    brothers.map((brother) =>
      commentsBy(world, ctx, {
        brother,
        nightId,
        rubricKeys,
        began,
        startAt: checkinMs * 0.6,
        endAt: windowMs,
        perBrother: Math.max(2, Math.round((attending.length * between(3.5, 4.5)) / brothers.length) + intBetween(-2, 2)),
      }).catch((error) => {
        if (!error.stopped) log.warn(`${brother.firstName} ${brother.lastName}: ${error.message}`);
        return 0;
      })
    )
  );
  const checked = await checkIns(world, ctx, { attending, doors, windowMs: checkinMs, label: NIGHT_LABEL[key] });
  const posted = (await comments).reduce((a, b) => a + b, 0);
  must(await world.api(admin).post(`/rush/seasons/${season.id}/nights/${nightId}/release`), 'Releasing comments to bid committee');
  return `${checked.done} checked in${checked.failed ? ` (${checked.failed} failed)` : ''}${checked.warned ? `, ${checked.warned} flagged not invited` : ''}, ${posted} comments, released to bid committee`;
};

const flagsOf = (body) => {
  if (Array.isArray(body?.data)) return body.data;
  if (Array.isArray(body?.data?.flags)) return body.data.flags;
  return null;
};

const reviseFlagged = async (world, ctx) => {
  const brothers = await world.brothers();
  const seasonId = await world.seasonId();
  const authors = brothers.map((b) => b._id);
  const open = await world.db.resume.collection('rushcommentflags').countDocuments({ seasonId: oid(seasonId), status: 'open', authorId: { $in: authors } });
  let revised = 0;
  let found = 0;
  const failures = new Map();
  const fail = (what, res) => {
    const key = `${what}: ${res.status || 'no response'}${res.message ? ` ${res.message}` : ''}`;
    failures.set(key, (failures.get(key) || 0) + 1);
  };
  await pool(brothers, 10, async (brother) => {
    const api = world.api(brother);
    const res = await api.get('/rush/me/flags');
    if (!res.ok) return fail('GET /rush/me/flags', res);
    const flags = flagsOf(res.data);
    if (!flags) return fail('GET /rush/me/flags', { status: res.status, message: 'unexpected response shape' });
    found += flags.length;
    for (const flag of flags) {
      await ctx.sleep(between(500, 2500));
      const q = await world.qualityOf(flag.rushee.id);
      const saved = await api.patch(`/rush/comments/${flag.comment.id}`, { text: revisionFor(flag.rushee.firstName, q) });
      if (saved.ok) revised += 1;
      else fail('PATCH /rush/comments/:id', saved);
    }
  }, ctx);
  failures.forEach((n, key) => log.warn(`Revising flagged comments: ${key} (${n} ${n === 1 ? 'time' : 'times'})`));
  if (found < open) log.warn(`${open} open flags on sim comments, but their authors were only shown ${found}.`);
  const failed = [...failures.values()].reduce((sum, n) => sum + n, 0);
  return `${revised} of ${found} flagged comments revised by their authors${failed ? `, ${failed} requests failed (see warnings)` : ''}`;
};

module.exports = { runNight, retime, reviseFlagged, nightIdFor, nightBody, NIGHT_LABEL };
