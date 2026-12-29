const { must } = require('../http');
const { log } = require('../log');
const { pool } = require('../tasks');
const { between, chance, gaussian, looksVague, looksInconsistent, average } = require('../fake');

const STAGES = ['open', 'pis', 'closed'];
const VOTE_TIMEOUT_MS = 25000;

const sigmoid = (x) => 1 / (1 + Math.exp(-x));

const fast = (world) => Boolean(world.toggles.fastBidcom);

const committee = async (world) => (await world.brothers()).filter((b) => b.bidcom);

const setupRooms = async (world, { stage }) => {
  if (!STAGES.includes(stage)) throw new Error('Pick open, pis or closed.');
  const admin = await world.admin();
  const members = await committee(world);
  if (members.length < 4) throw new Error('Run Setup first: the bid committee is too small.');
  const owner = await world.ownerBrother();
  const half = Math.ceil(members.length / 2);
  const one = members.slice(0, half).map((m) => String(m._id));
  const two = members.slice(half).map((m) => String(m._id));
  let lead1 = one[0];
  if (world.toggles.ownerLeadsGroup1 && owner) {
    one.unshift(String(owner._id));
    lead1 = String(owner._id);
  }
  const date = world.meetingDate();
  const body = {
    stage,
    groups: [
      { room: 'Room 1', leadId: lead1, memberIds: one, standbyIds: [] },
      { room: 'Room 2', leadId: two[0], memberIds: two, standbyIds: [] },
    ],
  };
  must(await world.api(admin).put(`/rush/bidcom/nights/${date}`, body), 'Setting up tonight\'s rooms');
  const leadName = lead1 === String(owner?._id) ? 'you (owner brother account)' : members[0].firstName;
  return `rooms set for ${date} (${stage}): Bid Comm 1 has ${one.length} led by ${leadName}, Bid Comm 2 has ${two.length} led by ${members[half].firstName} ${members[half].lastName}`;
};

const roomAs = async (world, user, since) => {
  const res = await world.api(user).get(`/rush/bidcom/room${since !== undefined ? `?since=${since}` : ''}`);
  return res.ok ? res.data.data : null;
};

const quickChoice = (kind, q) => {
  const noisy = q + gaussian() * 0.12;
  if (kind === 'move') return noisy >= 0.62 ? 'IN_CLOUD' : noisy >= 0.42 ? 'MID_CLOUD' : 'OUT_CLOUD';
  return chance(sigmoid((noisy - 0.45) * 9)) ? 'yes' : 'no';
};

const tonightsPeople = async (world) => {
  const admin = await world.admin();
  const room = await roomAs(world, admin);
  if (!room?.meeting) throw new Error("Set up tonight's rooms first.");
  const ids = new Set(room.meeting.groups.flatMap((g) => g.people.map((p) => p.id)));
  return { room, people: (await world.brothers()).filter((b) => ids.has(String(b._id))) };
};

const memberLoop = async (world, ctx, member) => {
  const api = world.api(member);
  const handled = new Set();
  let version;
  while (!ctx.stopped()) {
    const res = await api.get(`/rush/bidcom/room${version !== undefined ? `?since=${version}` : ''}`);
    const data = res.ok ? res.data.data : null;
    if (data && !data.unchanged) {
      version = data.version;
      for (const vote of data.votes || []) {
        if (!vote.canVote || vote.myVote || handled.has(vote.id)) continue;
        handled.add(vote.id);
        (async () => {
          await ctx.sleep(fast(world) ? between(200, 1000) : between(1200, 8000));
          const choice = quickChoice(vote.kind, await world.qualityOfCode(vote.code));
          await api.post(`/rush/bidcom/votes/${vote.id}/cast`, { choice });
        })().catch(() => {});
      }
    }
    await ctx.sleep(!res.ok ? 5000 : fast(world) ? between(250, 450) : between(1200, 1800));
  }
};

const membersService = async (world, ctx) => {
  const { people } = await tonightsPeople(world);
  log.info(`${people.length} sim bid committee members are watching their rooms for quick votes.`);
  ctx.progress(`${people.length} members polling`);
  await Promise.all(people.map((m) => memberLoop(world, ctx, m).catch((e) => (e.stopped ? null : log.warn(`${m.firstName}: ${e.message}`)))));
};

const summaryKey = (stage) => ({ open: 'openCloud', pis: 'pisCloud', closed: 'closedCloud' })[stage];

const summaryText = (q, stage) => {
  const where = q >= 0.62 ? 'IN' : q >= 0.42 ? 'MID' : 'OUT';
  const why = { IN: 'consistent 4s, strong 1:1s, clear why AKPsi', MID: 'mixed scores, good in 1:1s but quiet in groups', OUT: 'low scores across nights, vague why AKPsi' }[where];
  return `${where}: ${why}. Discussed at ${stage === 'open' ? 'open nights' : stage} review.`;
};

const writeSummary = async (world, api, code, stage) => {
  const key = summaryKey(stage);
  const taken = await api.post(`/rush/bidcom/reviews/${code}/lease/${key}`);
  if (!taken.ok) return false;
  const section = taken.data.data.sections.find((s) => s.key === key);
  const q = await world.qualityOfCode(code);
  const saved = await api.put(`/rush/bidcom/reviews/${code}/sections/${key}`, { value: summaryText(q, stage), rev: section?.rev || 0 });
  await api.del(`/rush/bidcom/reviews/${code}/lease/${key}`);
  return saved.ok;
};

const runQuickVote = async (world, ctx, api, { code, kind, group }) => {
  let started = null;
  for (let attempt = 0; attempt < 4 && !started; attempt += 1) {
    const res = await api.post('/rush/bidcom/votes', { code, kind });
    if (res.ok) started = res.data.data.votes.find((v) => v.group === group && v.code === code && v.status === 'open');
    else if (res.status === 409 && /already has a vote open/.test(res.message)) await ctx.sleep(3000);
    else {
      log.warn(`Bid Comm ${group} couldn't start a ${kind} vote on ${code}: ${res.message}`);
      return null;
    }
  }
  if (!started) return null;
  const deadline = Date.now() + VOTE_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await ctx.sleep(fast(world) ? 300 : 1000);
    const room = await api.get('/rush/bidcom/room');
    const vote = room.ok ? room.data.data.votes.find((v) => v.id === started.id) : null;
    if (vote?.status === 'closed') return vote;
  }
  const ended = await api.post(`/rush/bidcom/votes/${started.id}/end`);
  return ended.ok ? ended.data.data.votes.find((v) => v.id === started.id) : null;
};

const leadWork = async (world, ctx, { group, limit }) => {
  const admin = await world.admin();
  const room = await roomAs(world, admin);
  const meeting = room?.meeting;
  if (!meeting) throw new Error("Set up tonight's rooms first.");
  const g = meeting.groups.find((x) => x.n === group);
  if (!g?.lead) throw new Error(`Bid Comm ${group} has no lead tonight.`);
  const owner = await world.ownerBrother();
  if (owner && g.lead.id === String(owner._id)) throw new Error(`You lead Bid Comm ${group}. Run it from your brother tab; the sim members will vote.`);
  const lead = (await world.brothers()).find((b) => String(b._id) === g.lead.id);
  if (!lead) throw new Error(`Bid Comm ${group}'s lead isn't a sim brother.`);
  const api = world.api(lead);
  const stage = room.stage;
  const list = must(await api.get('/rush/bidcom/rushees'), 'Loading the bid committee list').data.rushees;
  const order = [...list].sort((a, b) => (group === 1 ? a.boardIndex - b.boardIndex : b.boardIndex - a.boardIndex));
  let discussed = 0;
  const kinds = { open: ['pisInvite'], pis: ['closedInvite'], closed: ['move'] }[stage] || ['custom'];
  for (const rushee of order) {
    if (ctx.stopped() || discussed >= limit) break;
    if (rushee.discussed) continue;
    const marked = await api.post(`/rush/bidcom/rushees/${rushee.code}/discussed`, {});
    if (!marked.ok) continue;
    discussed += 1;
    ctx.progress(`Bid Comm ${group}: ${discussed} discussed`);
    if (!fast(world)) await ctx.sleep(between(1500, 4000));
    await writeSummary(world, api, rushee.code, stage);
    const plan = stage !== 'closed' && discussed % 3 === 0 ? ['move', ...kinds] : kinds;
    for (const kind of plan) {
      const vote = await runQuickVote(world, ctx, api, { code: rushee.code, kind, group });
      if (vote?.kind === 'move' && vote.result?.outcome && vote.card) {
        await api.patch(`/rush/sorting/${rushee.code}`, { column: vote.result.outcome, version: vote.card.version });
      }
      if (vote) log.info(`Bid Comm ${group} · ${rushee.code}: ${vote.result?.text || vote.status}`);
    }
    if (!fast(world)) await ctx.sleep(between(2000, 5000));
  }
  return `Bid Comm ${group} discussed ${discussed} rushees`;
};

const flagComments = async (world, ctx) => {
  const members = (await committee(world)).slice(0, 6);
  const list = must(await world.api(members[0]).get('/rush/bidcom/rushees'), 'Loading the bid committee list').data.rushees;
  const codes = list.map((r) => r.code);
  let flagged = 0;
  let looked = 0;
  await pool(codes, members.length, async (code) => {
    const member = members[looked % members.length];
    looked += 1;
    const api = world.api(member);
    const detail = await api.get(`/rush/bidcom/rushees/${code}`);
    if (!detail.ok) return;
    for (const c of detail.data.data.comments) {
      if (c.flags.length) continue;
      const reason = looksVague(c.text) ? 'vague' : looksInconsistent(c.text, c.ratings) ? 'inconsistent' : null;
      if (!reason) continue;
      const note = reason === 'vague' ? 'Can you add what you talked about?' : "The text and the scores don't match. Which is right?";
      const res = await api.post(`/rush/bidcom/comments/${c.id}/flag`, { reason, note });
      if (res.ok) flagged += 1;
    }
    await ctx.sleep(between(200, 800));
  }, ctx);
  return `${flagged} comments flagged across ${codes.length} rushees`;
};

const scoreOf = (row) => average(Object.values(row.averages || {}));

const decide = (stage, row, reg) => {
  const score = scoreOf(row);
  if (score === null) return null;
  if (stage === 'pis') {
    if (!row.eligible?.openNight) return { invited: false, reason: "Didn't attend an open night." };
    if (score >= 3.15) return { invited: true, reason: `Average ${score.toFixed(1)} across open nights.` };
    if (score < 2.85) return { invited: false, reason: `Average ${score.toFixed(1)}; below the bar.` };
    return null;
  }
  if (!reg?.invites?.pis) return { invited: false, reason: 'No PIS invite.' };
  if (!row.eligible?.pis) return { invited: false, reason: 'No completed PIS.' };
  if (score >= 3.3) return { invited: true, reason: `Strong PIS and average ${score.toFixed(1)}.` };
  if (score < 3.0) return { invited: false, reason: `Average ${score.toFixed(1)}.` };
  return null;
};

const inviteWriters = async (world) => {
  const admin = await world.admin();
  const room = await roomAs(world, admin);
  const leadIds = new Set((room?.meeting?.groups || []).map((g) => g.lead?.id));
  const leads = (await world.brothers()).filter((b) => leadIds.has(String(b._id)));
  return leads.length ? leads : [admin];
};

const markInvites = async (world, ctx, { stage }) => {
  if (!['pis', 'closedNight'].includes(stage)) throw new Error('Pick pis or closedNight.');
  const members = await committee(world);
  const list = must(await world.api(members[0]).get('/rush/bidcom/rushees'), 'Loading the bid committee list').data.rushees;
  const roster = await world.roster();
  const byCode = new Map(roster.filter((r) => r.anonCode).map((r) => [r.anonCode, r]));
  let yes = 0;
  let no = 0;
  let left = 0;
  let kept = 0;
  const work = [];
  list.forEach((row) => {
    const reg = byCode.get(row.code);
    if (reg?.marks?.[stage]) {
      kept += 1;
      return;
    }
    const decision = decide(stage, row, reg);
    if (!decision) left += 1;
    else work.push({ code: row.code, ...decision });
  });
  const writers = await inviteWriters(world);
  let i = 0;
  await pool(work, writers.length, async (item) => {
    const writer = writers[i % writers.length];
    i += 1;
    const res = await world.api(writer).put(`/rush/bidcom/invites/${stage}/${item.code}`, { invited: item.invited, reason: item.reason });
    if (res.ok) item.invited ? (yes += 1) : (no += 1);
    await ctx.sleep(between(1100, 1400));
  }, ctx);
  let published = '';
  if (world.toggles.simPublishesInvites) {
    const admin = await world.admin();
    const res = must(await world.api(admin).post(`/rush/bidcom/invites/${stage}/publish`), 'Publishing invites');
    published = `; published (${res.data.updated} registrations updated)`;
  } else {
    log.info(`Invite marks are in. Publish them from your admin tab (Bid committee → Invites), or turn on "sim publishes invites".`);
  }
  return `${stage} invites: ${yes} yes, ${no} no, ${left} borderline left for you, ${kept} already marked${published}`;
};

const publishInvites = async (world, { stage }) => {
  const admin = await world.admin();
  const res = must(await world.api(admin).post(`/rush/bidcom/invites/${stage}/publish`), 'Publishing invites');
  return `${stage} invites published (${res.data.updated} registrations updated)`;
};

module.exports = { setupRooms, membersService, leadWork, flagComments, markInvites, publishInvites, committee, quickChoice, STAGES };
