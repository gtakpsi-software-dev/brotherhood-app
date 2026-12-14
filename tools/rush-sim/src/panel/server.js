const http = require('http');
const fs = require('fs');
const path = require('path');
const { bus, recentLines, log } = require('../log');
const tasks = require('../tasks');
const { overall, warningsFor, resetOverall } = require('../stats');
const { limitRows } = require('../limits');
const { checkSafety } = require('../safety');
const { ACTIONS } = require('../actions');
const { oid } = require('../db');

const PAGE = path.join(__dirname, 'page.html');
const BODY_MAX = 64 * 1024;
const PARAM_LIMITS = {
  rushees: [1, 2000],
  registrationWindowSec: [0, 3600],
  nightWindowSec: [30, 7200],
  voteDelayMaxSec: [2, 120],
  autoRunVoteSec: [5, 600],
};

const counts = { at: 0, value: { registered: 0, brothers: 0, pledges: 0, season: null } };

const worldCounts = async (world) => {
  if (Date.now() - counts.at < 4000) return counts.value;
  counts.at = Date.now();
  try {
    const state = await world.state();
    const [registered, brothers, pledges, season] = await Promise.all([
      state.seasonId ? world.db.intake.collection('registrations').countDocuments({ seasonId: state.seasonId }) : 0,
      world.users().countDocuments({ email: /@sim\.invalid$/, role: 'brother' }),
      world.users().countDocuments({ email: /@sim\.invalid$/, role: 'pledge' }),
      state.seasonId ? world.db.resume.collection('rushseasons').findOne({ _id: oid(state.seasonId) }, { projection: { name: 1, status: 1 } }) : null,
    ]);
    counts.value = { registered, brothers, pledges, season: season ? { name: season.name, status: season.status } : null };
  } catch (error) {
    counts.value = { ...counts.value, error: error.message };
  }
  return counts.value;
};

const status = async (world) => {
  const snapshot = overall.snapshot();
  const summary = await worldCounts(world);
  const { config } = world;
  return {
    target: {
      brotherApi: config.brotherApi,
      rushApi: config.rushApi,
      mongo: config.mongoUri.replace(/\/\/([^@/]+)@/, '//<credentials>@'),
      resumeDb: config.resumeDb,
      intakeDb: config.intakeDb,
      spoofIps: config.spoofIps,
      owner: { admin: config.owner.adminEmail, brother: config.owner.brotherEmail, rushee: config.owner.rusheeEmail },
    },
    safety: world.safety,
    toggles: world.toggles,
    params: world.params,
    tasks: tasks.list(),
    notes: world.notes,
    ownerCode: world.ownerCode && world.ownerCode.expiresAt > Date.now() ? world.ownerCode : null,
    stats: snapshot,
    warnings: warningsFor(snapshot),
    limits: limitRows(world, summary),
    world: summary,
  };
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > BODY_MAX) {
        reject(new Error('Body too large.'));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new Error('Bad JSON.'));
      }
    });
    req.on('error', reject);
  });

const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

const localHost = (port) => new Set([`localhost:${port}`, `127.0.0.1:${port}`]);

const startPanel = (world) => {
  const { port } = world.config;
  const hosts = localHost(port);

  const startAction = async (name, params = {}) => {
    const action = ACTIONS[name];
    if (!action) throw new Error('Unknown action.');
    const safety = await checkSafety(world);
    if (!safety.ok) throw new Error(`Safety check failed: ${safety.problems.join(' ')}`);
    tasks.start(name, action.label, (ctx) => action.run(world, ctx, params), { service: Boolean(action.service) });
  };

  const handlers = {
    'POST /api/action': async (body) => {
      await startAction(String(body.name), body.params || {});
      return { ok: true };
    },
    'POST /api/stop': async (body) => ({ ok: tasks.stop(String(body.name)) }),
    'POST /api/toggles': async (body) => {
      Object.entries(body).forEach(([key, value]) => {
        if (key in world.toggles) world.toggles[key] = Boolean(value);
      });
      log.info(`Toggles: ${Object.entries(world.toggles).map(([k, v]) => `${k} ${v ? 'on' : 'off'}`).join(', ')}`);
      return world.toggles;
    },
    'POST /api/params': async (body) => {
      Object.entries(body).forEach(([key, value]) => {
        const range = PARAM_LIMITS[key];
        const n = Number(value);
        if (range && Number.isFinite(n)) world.params[key] = Math.min(range[1], Math.max(range[0], Math.round(n)));
      });
      return world.params;
    },
    'POST /api/stats/reset': async () => {
      resetOverall();
      return { ok: true };
    },
    'POST /api/safety': async () => checkSafety(world),
  };

  const server = http.createServer(async (req, res) => {
    if (!hosts.has(req.headers.host)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    const route = `${req.method} ${req.url.split('?')[0]}`;
    try {
      if (route === 'GET /') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end(fs.readFileSync(PAGE));
        return;
      }
      if (route === 'GET /api/status') return json(res, 200, await status(world));
      if (route === 'GET /api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        recentLines().forEach((line) => send('log', line));
        const onLog = (entry) => send('log', entry);
        bus.on('log', onLog);
        const timer = setInterval(async () => send('status', await status(world).catch((e) => ({ error: e.message }))), 1000);
        send('status', await status(world));
        req.on('close', () => {
          bus.off('log', onLog);
          clearInterval(timer);
        });
        return;
      }
      const handler = handlers[route];
      if (!handler) return json(res, 404, { error: true, message: 'Not found.' });
      if (req.headers['x-rush-sim'] !== '1') return json(res, 403, { error: true, message: 'Missing panel header.' });
      const origin = req.headers.origin;
      if (origin && !hosts.has(origin.replace(/^https?:\/\//, ''))) return json(res, 403, { error: true, message: 'Bad origin.' });
      return json(res, 200, await handler(await readBody(req)));
    } catch (error) {
      return json(res, 400, { error: true, message: error.message });
    }
  });

  server.listen(port, '127.0.0.1', () => log.ok(`Control panel on http://localhost:${port}`));
  return server;
};

module.exports = { startPanel };
