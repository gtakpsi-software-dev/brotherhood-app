const { handle } = require('../controllers/alumniEditController');
const { isEnabled } = require('../utils/features');
const { PledgeTask, FeedbackSession } = require('./models');
const { canManage, canScribeAll, isPledge, isBrotherUp } = require('./permissions');
const { activeTerm, activePledges, activeBrothers, personOf, send } = require('./common');
const { tasksForPledge, reviewCount } = require('./tasks');
const { releasedFor, scribingFor } = require('./sessions');
const { mineFor, pledgeSide, pendingCount } = require('./mock');

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

const termLabel = (term) => term && { id: String(term._id), label: `${term.term} ${term.year}` };

const access = handle('Loading pledge program access', async (req, res) => {
  send(res, {
    term: termLabel(await activeTerm()),
    canManage: canManage(req),
    canScribe: canScribeAll(req),
    isPledge: isPledge(req),
    isBrother: isBrotherUp(req),
    aiSummaries: canManage(req) && (await isEnabled('aiSummaries', req.user)),
  });
});

const bucketOf = (task, now) => {
  if (task.status === 'submitted' || task.status === 'approved') return 'done';
  if (task.status === 'missing') return 'overdue';
  if (task.dueAt && new Date(task.dueAt).getTime() - now.getTime() <= WEEK_MS) return 'week';
  return 'later';
};

const pledgeHome = handle('Loading your pledge program', async (req, res) => {
  const term = await activeTerm();
  if (!term) return send(res, { term: null, tasks: [], mock: [], feedback: [] });
  const now = new Date();
  const [tasks, mock, feedback] = await Promise.all([tasksForPledge(term, req.user.id, now), pledgeSide(term, req.user.id), releasedFor(term, req.user.id)]);
  send(res, { term: termLabel(term), tasks: tasks.map((t) => ({ ...t, bucket: bucketOf(t, now) })), mock, feedback });
});

const brotherHome = handle('Loading your pledge program', async (req, res) => {
  const term = await activeTerm();
  if (!term) return send(res, { term: null, mock: [], sessions: [] });
  const [mock, sessions] = await Promise.all([mineFor(term, req.user.id), scribingFor(req, term)]);
  send(res, { term: termLabel(term), mock, sessions });
});

const overview = handle('Loading pledge program overview', async (req, res) => {
  const term = await activeTerm();
  if (!term) return send(res, { term: null });
  const [toReview, tasks, live, sessions, mock] = await Promise.all([
    reviewCount(term._id),
    PledgeTask.countDocuments({ termId: term._id, archived: false }),
    FeedbackSession.countDocuments({ termId: term._id, status: 'live' }),
    FeedbackSession.countDocuments({ termId: term._id }),
    pendingCount(term._id),
  ]);
  send(res, { term: termLabel(term), tasks: { count: tasks, toReview }, sessions: { count: sessions, live }, mock });
});

const people = handle('Loading people', async (req, res) => {
  const [pledges, brothers] = await Promise.all([activePledges(), activeBrothers()]);
  const all = new Map([...pledges, ...brothers].map((u) => [String(u._id), u]));
  const who = personOf(all);
  send(res, { pledges: pledges.map((p) => who(p._id)), brothers: brothers.map((b) => who(b._id)) });
});

module.exports = { access, pledgeHome, brotherHome, overview, people };
