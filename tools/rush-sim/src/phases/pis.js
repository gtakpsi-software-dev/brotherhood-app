const { must } = require('../http');
const { log } = require('../log');
const { pool } = require('../tasks');
const { sample, chance, intBetween, between, pisAnswer, gaussian, toneOf } = require('../fake');

const rusheeAvailability = async (world, ctx, { windowSec = 60 } = {}) => {
  const invited = (await world.roster({ withRows: false })).filter((r) => r.sim && r.invites?.pis && !r.pisAssigned);
  if (!invited.length) throw new Error('No sim rushee has a published PIS invite yet. Publish PIS invites first.');
  let saved = 0;
  let failed = 0;
  await Promise.all(
    invited.map(async (r) => {
      await ctx.sleep(Math.random() * windowSec * 1000);
      try {
        const api = await world.rushee(r.email);
        const slots = must(await api.get('/pis/slots'), 'Loading PIS slots').slots.filter((s) => s.available);
        const regular = slots.filter((s) => !s.fallback);
        const picks = sample(regular, intBetween(2, 6)).map((s) => s.id);
        if (chance(0.1)) picks.push(...sample(slots.filter((s) => s.fallback), 1).map((s) => s.id));
        must(await api.put('/me/pis/availability', { slotIds: picks, flexWindow: chance(0.4) }), 'Saving availability');
        saved += 1;
      } catch (error) {
        failed += 1;
        if (failed <= 5) log.warn(`${r.firstName} ${r.lastName}: ${error.message}`);
      }
      ctx.progress(`${saved} rushees picked times`);
    })
  );
  return `${saved} invited sim rushees picked PIS times${failed ? `, ${failed} failed` : ''}`;
};

const brotherAvailability = async (world, ctx) => {
  const brothers = await world.brothers();
  let saved = 0;
  await pool(brothers, 16, async (b) => {
    const api = world.api(b);
    const mine = await api.get('/rush/pis/availability');
    if (!mine.ok) return;
    const slots = mine.data.data.slots.filter((s) => !s.closed);
    let picks = slots.filter(() => chance(0.45)).map((s) => s.id);
    if (picks.length < 2) picks = sample(slots, 2).map((s) => s.id);
    const res = await api.put('/rush/pis/availability', { slotIds: picks });
    if (res.ok) saved += 1;
    ctx.progress(`${saved} brothers`);
    await ctx.sleep(between(50, 300));
  }, ctx);
  return `${saved} sim brothers entered PIS availability`;
};

const buildAndPublish = async (world, { force = false } = {}) => {
  if (!world.toggles.simBuildsPisSchedule && !force) {
    return 'left to you: build and publish the schedule from the PIS admin tab (or turn on "sim builds the PIS schedule")';
  }
  const admin = await world.admin();
  const api = world.api(admin);
  const built = must(await api.post('/rush/pis/schedule/build', {}), 'Building the PIS schedule').data;
  const { placed, unplaced, understaffed } = built.report;
  const published = must(await api.post('/rush/pis/schedule/publish'), 'Publishing the PIS schedule').data;
  return `placed ${placed}, unplaced ${unplaced.length}, understaffed ${understaffed.length}; published to ${published.updated} rushees`;
};

const mcChoice = (question, q) => {
  if (question.options.includes('Yes') && question.options.includes('No')) return chance(0.85) ? 'Yes' : question.options[question.options.length - 1];
  return question.options[Math.floor(Math.random() * question.options.length)];
};

const verdictAnswer = (question, q) => {
  if (question.type === 'mc') {
    const noisy = q + gaussian() * 0.1;
    if (question.options.includes('Yes')) return noisy >= 0.58 ? 'Yes' : noisy >= 0.45 ? (question.options.includes('Unsure') ? 'Unsure' : 'No') : 'No';
    return question.options[0];
  }
  const tone = toneOf(q);
  return { pos: 'Clear fit. Specific examples and real interest in the chapter.', mix: 'Some good moments but answers stayed general. Could go either way.', neg: 'Not ready yet. Struggled to give examples or say why AKPsi.' }[tone];
};

const typeAnswer = async (world, ctx, api, interviewId, question, q) => {
  const lease = await api.post(`/rush/pis/interviews/${interviewId}/lease/${question.key}`);
  if (!lease.ok) return false;
  let rev = lease.data.data.questions.find((x) => x.key === question.key)?.rev || 0;
  let value = '';
  const parts = [pisAnswer(q), chance(0.6) ? pisAnswer(q) : ''].filter(Boolean);
  for (const part of parts) {
    value = value ? `${value} ${part}` : part;
    const saved = await api.put(`/rush/pis/interviews/${interviewId}/answers/${question.key}`, { value, rev });
    if (!saved.ok) break;
    rev = saved.data.data.questions.find((x) => x.key === question.key)?.rev ?? rev + 1;
    await ctx.sleep(between(600, 1500));
  }
  await api.del(`/rush/pis/interviews/${interviewId}/lease/${question.key}`);
  return true;
};

const fillInterview = async (world, ctx, brother, interview, simIds) => {
  const api = world.api(brother);
  const detail = must(await api.get(`/rush/pis/interviews/${interview.id}`), 'Loading the interview').data;
  if (Object.keys(detail.verdict.mine || {}).length) return false;
  const q = await world.qualityOf(detail.rushee?.id);
  for (const question of detail.questions) {
    if (ctx.stopped()) return;
    if (question.value) continue;
    if (question.type === 'mc') {
      await api.put(`/rush/pis/interviews/${interview.id}/answers/${question.key}`, { value: mcChoice(question, q), rev: question.rev });
    } else {
      await typeAnswer(world, ctx, api, interview.id, question, q);
    }
    await ctx.sleep(between(300, 1200));
  }
  const answers = Object.fromEntries(detail.verdict.questions.map((vq) => [vq.id, verdictAnswer(vq, q)]));
  await api.put(`/rush/pis/interviews/${interview.id}/verdict`, { answers });
  const firstSim = detail.interviewers.find((p) => simIds.has(String(p.id)));
  if (firstSim?.me && detail.status === 'scheduled') await api.put(`/rush/pis/interviews/${interview.id}/status`, { status: chance(0.03) ? 'noShow' : 'completed' });
  return true;
};

const fillInterviews = async (world, ctx) => {
  const brothers = await world.brothers();
  const simIds = new Set(brothers.map((b) => String(b._id)));
  let sheets = 0;
  let interviewers = 0;
  await pool(brothers, 24, async (b) => {
    const mine = await world.api(b).get('/rush/pis/mine');
    if (!mine.ok) return;
    const todo = mine.data.data.interviews.filter((i) => i.status !== 'noShow');
    if (todo.length) interviewers += 1;
    for (const interview of todo) {
      if (ctx.stopped()) return;
      try {
        if (await fillInterview(world, ctx, b, interview, simIds)) sheets += 1;
        ctx.progress(`${sheets} sheets filled`);
      } catch (error) {
        if (!error.stopped) log.warn(`${b.firstName}'s PIS sheet: ${error.message}`);
      }
    }
  }, ctx);
  return `${interviewers} sim interviewers filled ${sheets} sheets with notes and verdicts`;
};

module.exports = { rusheeAvailability, brotherAvailability, buildAndPublish, fillInterviews };
