const crypto = require('crypto');
const { must } = require('../http');
const { log } = require('../log');
const { addToState } = require('../db');
const { pool } = require('../tasks');
const { tinyPdf } = require('../avatar');
const { between, chance, intBetween, pick, sample, shuffle, scribeLine, clamp, gaussian } = require('../fake');
const { dateIn } = require('../world');

const DAY = 24 * 60 * 60 * 1000;
const OPEN_STATUSES = ['todo', 'missing', 'returned'];

const requirePledges = async (world) => {
  const pledges = await world.pledges();
  if (!pledges.length) throw new Error('There are no sim pledges yet. Convert the season or seed pledges first.');
  return pledges;
};

const setupProgram = async (world) => {
  const admin = await world.admin();
  const api = world.api(admin);
  const { term, year } = world.config.season;
  const notes = [];

  const terms = must(await api.get('/feedback/terms'), 'Loading 1:1 semesters').data;
  if (!terms.some((t) => t.active)) {
    const existing = terms.find((t) => t.term === term && t.year === year);
    if (existing) must(await api.post(`/feedback/terms/${existing.id}/activate`), 'Activating the semester');
    else {
      const created = must(await api.post('/feedback/terms', { term, year }), 'Creating the pledge semester').data;
      await addToState(world.db, 'termIds', created.id);
    }
    notes.push(`pledge semester ${term} ${year}`);
  }
  const week = must(await api.get('/feedback/week'), 'Loading the 1:1 week').data;
  if (!week) {
    const created = must(
      await api.post('/feedback/weeks', {
        label: 'Week 1',
        chapterDate: dateIn(world.tz),
        deadline: new Date(Date.now() + 6 * DAY).toISOString(),
        quota: { networking: 1, brotherhood: 1, alumni: 0 },
        note: '',
      }),
      'Adding a 1:1 week'
    ).data;
    await addToState(world.db, 'weekIds', created.id);
    notes.push('a 1:1 week ending in 6 days');
  }

  const semesters = must(await api.get('/points/semesters'), 'Loading points semesters').data.semesters;
  let active = semesters.find((s) => s.status === 'active');
  if (!active) {
    active = semesters.find((s) => s.term === term && s.year === year);
    if (active) must(await api.put(`/points/semesters/${active.id}`, { status: 'active' }), 'Activating the points semester');
    else {
      active = must(await api.post('/points/semesters', { term, year }), 'Creating the points semester').data;
      await addToState(world.db, 'pointsSemesterIds', active.id);
    }
    notes.push(`points semester ${term} ${year}`);
  }
  const categories = must(await api.get(`/points/semesters/${active.id}/categories`), 'Loading categories').data;
  const list = categories.categories || categories;
  if (!list.length) {
    must(
      await api.put(`/points/semesters/${active.id}/categories`, {
        categories: [
          { name: 'Chapter', type: 'Attendance', defaultPoints: 100, cap: null, notes: '' },
          { name: 'Workshops', type: 'Professional', defaultPoints: 50, cap: null, notes: '' },
          { name: 'Philanthropy', type: 'Philanthropy', defaultPoints: 50, cap: 300, notes: '' },
        ],
      }),
      'Adding point categories'
    );
    notes.push('three point categories');
  }
  return notes.length ? `added ${notes.join(', ')}` : 'pledge semester, 1:1 week and points semester already set up';
};

const submissionFor = (task, pledge) => {
  const slug = task.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30);
  if (task.submission === 'none') return { body: {} };
  if (task.submission === 'link') return { body: { link: `https://docs.example.com/${slug}/${pledge.lastName.toLowerCase()}` } };
  if (task.submission === 'text') return { body: { text: `${pledge.firstName}'s reflection: ${pick(['I learned to structure my thoughts before speaking.', 'Working with my pledge partner showed me how to split work fairly.', 'The hardest part was cold emailing, but it got easier.'])}` } };
  const form = new FormData();
  form.append('file', new Blob([tinyPdf(`${task.title} - ${pledge.firstName} ${pledge.lastName}`)], { type: 'application/pdf' }), `${slug}.pdf`);
  return { form };
};

const pledgeLoop = async (world, ctx, pledge, tally) => {
  const api = world.api(pledge);
  const planned = new Set();
  await ctx.sleep(between(0, 15000));
  while (!ctx.stopped()) {
    const home = await api.get('/pledge-program/me');
    if (home.ok) {
      for (const task of home.data.data.tasks || []) {
        const key = `${task.id}:${task.status}`;
        if (!OPEN_STATUSES.includes(task.status) || planned.has(key) || !chance(0.75)) continue;
        planned.add(key);
        (async () => {
          await ctx.sleep(between(4000, 40000));
          const { body, form } = submissionFor(task, pledge);
          const res = await api.put(`/pledge-program/tasks/${task.id}/submission`, form ? undefined : body, form ? { form } : {});
          if (res.ok) tally.submitted += 1;
          else if (res.status !== 409) log.warn(`${pledge.firstName} couldn't hand in "${task.title}": ${res.message}`);
        })().catch(() => {});
      }
    }
    if (chance(0.3)) await api.get('/feedback/me');
    if (chance(0.2)) await api.get('/points/me');
    await ctx.sleep(between(15000, 25000));
  }
};

const pledgesService = async (world, ctx) => {
  const pledges = await requirePledges(world);
  const tally = { submitted: 0 };
  log.info(`${pledges.length} sim pledges check their pledge home every ~20 s and hand in open tasks.`);
  const report = setInterval(() => ctx.progress(`${pledges.length} pledges · ${tally.submitted} hand-ins`), 1000);
  try {
    await Promise.all(pledges.map((p) => pledgeLoop(world, ctx, p, tally).catch((e) => (e.stopped ? null : log.warn(`${p.firstName}: ${e.message}`)))));
  } finally {
    clearInterval(report);
  }
};

const sampleTasks = async (world) => {
  const admin = await world.admin();
  const api = world.api(admin);
  const due = (days) => new Date(Date.now() + days * DAY).toISOString();
  const tasks = [
    { title: 'Paddle task: brother interviews', brief: 'Interview two brothers about their career path and link your notes.', submission: 'link', dueAt: due(3), points: 20 },
    { title: 'Reflection: first week', brief: 'Write a short reflection on your first week.', submission: 'text', dueAt: due(4), points: null },
    { title: 'Resume (PDF)', brief: 'Upload your current resume as a PDF.', submission: 'file', dueAt: due(5), points: 10 },
    { title: 'Read the chapter bylaws', brief: 'Mark done once you have read them.', submission: 'none', dueAt: due(2), points: null },
  ];
  for (const task of tasks) must(await api.post('/pledge-program/tasks', { ...task, audience: 'all' }), `Creating "${task.title}"`);
  return `${tasks.length} sample tasks created (link, text, PDF and check-off)`;
};

const RATING = () => clamp(Math.round(3.4 + gaussian() * 0.9), 1, 5);

const oneOnOnes = async (world, ctx) => {
  const pledges = await requirePledges(world);
  const brothers = await world.brothers();
  const admin = await world.admin();
  const rubric = must(await world.api(admin).get('/feedback/rubric'), 'Loading the 1:1 rubric').data.sections;
  let logged = 0;
  await pool(brothers.filter(() => chance(0.6)), 12, async (b) => {
    const pledge = pick(pledges);
    const networking = chance(0.55);
    const body = {
      type: networking ? 'networking' : 'brotherhood',
      pledgeId: String(pledge._id),
      onTime: chance(0.9),
      longEnough: chance(0.85),
      mode: chance(0.85) ? 'in_person' : 'virtual',
      additional: chance(0.3) ? 'Good conversation overall.' : '',
    };
    if (networking) {
      body.ratings = Object.fromEntries(rubric.map((s) => [s.key, Object.fromEntries(s.metrics.map((m) => [m.key, RATING()]))]));
      body.notes = Object.fromEntries(rubric.map((s) => [s.key, `${pick(['Clear and organized.', 'Good questions, could be more specific.', 'Strong follow-up on my answers.', 'A bit rushed at the end.'])} ${s.label} was ${pick(['solid', 'decent', 'strong', 'okay'])}.`]));
      body.resumeReviewed = chance(0.5);
      body.coldCall = chance(0.4);
    } else {
      body.emailAppropriate = chance(0.9) ? 'yes' : 'no';
    }
    const res = await world.api(b).post('/feedback', body);
    if (res.ok) logged += 1;
    else if (res.status !== 409) log.warn(`${b.firstName}'s 1:1: ${res.message}`);
    await ctx.sleep(between(100, 600));
  }, ctx);
  return `${logged} 1:1s logged by sim brothers`;
};

const startSession = async (world) => {
  const admin = await world.admin();
  const scribes = sample(await world.brothers(), 4);
  await requirePledges(world);
  const session = must(
    await world.api(admin).post('/pledge-program/sessions', {
      title: 'Presentation feedback',
      kind: 'presentation',
      scribeIds: scribes.map((s) => String(s._id)),
      status: 'live',
      showNotes: false,
    }),
    'Creating the feedback session'
  ).data;
  await addToState(world.db, 'sessionIds', session.id);
  return `live session "${session.title}" with scribes ${scribes.map((s) => s.firstName).join(', ')}. Pick the current pledge in your tab, or turn on "sim moves the session's pledge".`;
};

const typeSection = async (ctx, api, base, key, rev) => {
  let value = '';
  let current = rev;
  const taken = await api.post(`${base}/lease/${key}`);
  if (!taken.ok) return false;
  const section = taken.data.data.sections.find((s) => s.key === key);
  value = section?.value || '';
  current = section?.rev ?? current;
  for (let i = 0; i < intBetween(1, 3); i += 1) {
    value = value ? `${value}\n- ${scribeLine(key)}` : `- ${scribeLine(key)}`;
    const saved = await api.put(`${base}/sections/${key}`, { value, rev: current });
    if (!saved.ok) break;
    current = saved.data.data.sections.find((s) => s.key === key)?.rev ?? current + 1;
    await ctx.sleep(between(1200, 2500));
  }
  await api.del(`${base}/lease/${key}`);
  return true;
};

const scribeLoop = async (world, ctx, scribe, tally) => {
  const api = world.api(scribe);
  while (!ctx.stopped()) {
    const home = await api.get('/pledge-program/brother');
    const live = home.ok ? (home.data.data.sessions || []).filter((s) => s.status === 'live') : [];
    for (const session of live) {
      const detail = await api.get(`/pledge-program/sessions/${session.id}`);
      const current = detail.ok ? detail.data.data.currentPledgeId : null;
      if (!current) continue;
      const base = `/pledge-program/sessions/${session.id}/sheets/${current}`;
      const sheet = await api.get(base);
      if (!sheet.ok) continue;
      const free = shuffle(sheet.data.data.sections.filter((s) => !s.holder || s.holder.mine));
      if (free.length && (await typeSection(ctx, api, base, free[0].key, free[0].rev))) tally.notes += 1;
    }
    await ctx.sleep(between(2500, 6000));
  }
};

const moverLoop = async (world, ctx) => {
  const admin = await world.admin();
  const api = world.api(admin);
  while (!ctx.stopped()) {
    if (world.toggles.simMovesSessionPledge) {
      const sessions = must(await api.get('/pledge-program/sessions'), 'Loading sessions').data.filter((s) => s.status === 'live');
      for (const s of sessions) {
        const detail = must(await api.get(`/pledge-program/sessions/${s.id}`), 'Loading the session').data;
        const ids = detail.pledges.map((p) => p.id);
        const at = ids.indexOf(detail.currentPledgeId);
        await api.put(`/pledge-program/sessions/${s.id}/current`, { pledgeId: ids[(at + 1) % ids.length] || null });
      }
    }
    await ctx.sleep(45000);
  }
};

const scribesService = async (world, ctx) => {
  const admin = await world.admin();
  const sessions = must(await world.api(admin).get('/pledge-program/sessions'), 'Loading sessions').data.filter((s) => s.status === 'live');
  if (!sessions.length) throw new Error('No live feedback session. Start one first.');
  const brothers = await world.brothers();
  const scribeIds = new Set();
  for (const s of sessions) {
    const detail = must(await world.api(admin).get(`/pledge-program/sessions/${s.id}`), 'Loading the session').data;
    detail.scribes.forEach((p) => scribeIds.add(p.id));
  }
  const scribes = brothers.filter((b) => scribeIds.has(String(b._id)));
  if (!scribes.length) throw new Error('None of the live sessions have sim scribes.');
  const tally = { notes: 0 };
  log.info(`${scribes.length} sim scribes are typing notes on the current pledge, one section at a time under the lease protocol.`);
  const report = setInterval(() => ctx.progress(`${scribes.length} scribes · ${tally.notes} sections written`), 1000);
  try {
    await Promise.all([moverLoop(world, ctx), ...scribes.map((s) => scribeLoop(world, ctx, s, tally))].map((p) => p.catch((e) => (e.stopped ? null : log.warn(e.message)))));
  } finally {
    clearInterval(report);
  }
};

const mockRound = async (world) => {
  const admin = await world.admin();
  const api = world.api(admin);
  const pledges = await requirePledges(world);
  const brothers = shuffle(await world.brothers());
  const round = must(await api.post('/pledge-program/mock/rounds', { title: 'Mock interviews', dueAt: new Date(Date.now() + 7 * DAY).toISOString(), points: 25 }), 'Creating the round').data;
  await addToState(world.db, 'mockRoundIds', round.id);
  const pairs = pledges.map((p, i) => ({ pledgeId: String(p._id), brotherId: String(brothers[i % brothers.length]._id), notes: '' }));
  must(await api.post(`/pledge-program/mock/rounds/${round.id}/pairs/bulk`, { pairs }), 'Adding pairings');
  return `round "${round.title}" with ${pairs.length} random pairings`;
};

const answerFor = (q) => {
  if (q.type === 'rating') return RATING();
  if (q.type === 'choice') return pick(q.options);
  if (q.type === 'yesno') return chance(0.7);
  if (q.key === 'improve') return pick(['Slow down and pause before answering.', 'Prepare two more STAR stories.', 'Research the company before the interview.']);
  return pick(['Strong opening and clear examples.', 'Good energy, answered follow-ups well.', 'Knew their resume inside out.']);
};

const mockFeedback = async (world, ctx) => {
  const brothers = await world.brothers();
  let sent = 0;
  await pool(brothers, 12, async (b) => {
    const api = world.api(b);
    const home = await api.get('/pledge-program/brother');
    if (!home.ok) return;
    for (const pair of (home.data.data.mock || []).filter((p) => p.status !== 'done')) {
      await api.put(`/pledge-program/mock/pairs/${pair.id}/status`, { status: 'scheduled' });
      await ctx.sleep(between(300, 1500));
      const detail = await api.get(`/pledge-program/mock/pairs/${pair.id}`);
      if (!detail.ok || detail.data.data.locked) continue;
      const answers = Object.fromEntries(detail.data.data.round.questions.map((q) => [q.key, answerFor(q)]));
      const res = await api.put(`/pledge-program/mock/pairs/${pair.id}/feedback`, { answers });
      if (res.ok) sent += 1;
      else log.warn(`${b.firstName}'s mock feedback: ${res.message}`);
    }
  }, ctx);
  return `${sent} mock interview feedback forms sent`;
};

const chapterEvent = async (world, ctx) => {
  const admin = await world.admin();
  const api = world.api(admin);
  const created = must(
    await api.post('/events', {
      name: 'Chapter meeting',
      startsAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      location: 'Scheller 100',
      audience: 'everyone',
      points: 100,
    }),
    'Creating the chapter event'
  ).data;
  await addToState(world.db, 'eventIds', created.id);
  const attendees = [...(await world.brothers()).filter(() => chance(0.75)), ...(await world.pledges()).filter(() => chance(0.85))];
  let screen = must(await api.get(`/events/${created.id}/screen`), 'Loading the check-in screen').data;
  const refresher = setInterval(async () => {
    const fresh = await api.get(`/events/${created.id}/screen`);
    if (fresh.ok) screen = fresh.data.data;
  }, 20000);
  let checked = 0;
  try {
    await Promise.all(
      attendees.map(async (person) => {
        await ctx.sleep(Math.random() * 60000);
        const client = world.api(person);
        const pass = await client.post('/events/checkin/pass', { e: created.id, t: screen.token });
        if (!pass.ok) return;
        const res = await client.post(`/events/${created.id}/checkin`, { pass: pass.data.data.pass });
        if (res.ok) checked += 1;
        ctx.progress(`${checked} checked in`);
      })
    );
  } finally {
    clearInterval(refresher);
  }
  return `${checked} of ${attendees.length} sim members scanned the QR for "Chapter meeting" (100 points each)`;
};

const adjustments = async (world) => {
  const admin = await world.admin();
  const api = world.api(admin);
  const semesters = must(await api.get('/points/semesters'), 'Loading points semesters').data.semesters;
  const active = semesters.find((s) => s.status === 'active');
  if (!active) throw new Error('No active points semester. Run "Set up pledge program" first.');
  const people = [...(await world.brothers()), ...(await world.pledges())];
  const entries = [
    { userIds: sample(people, 6), points: 50, reason: 'Helped at tabling' },
    { userIds: sample(people, 3), points: 100, reason: 'Ran a workshop' },
    { userIds: sample(people, 2), points: -25, reason: 'Missed chapter without excuse' },
  ];
  for (const e of entries) {
    must(
      await api.post('/points/entries', {
        semesterId: active.id,
        batchId: crypto.randomBytes(9).toString('base64url'),
        kind: 'manual',
        userIds: e.userIds.map((u) => String(u._id)),
        points: e.points,
        reason: e.reason,
      }),
      `Adding "${e.reason}"`
    );
  }
  return `${entries.length} manual point adjustments added`;
};

module.exports = { setupProgram, pledgesService, sampleTasks, oneOnOnes, startSession, scribesService, mockRound, mockFeedback, chapterEvent, adjustments };
