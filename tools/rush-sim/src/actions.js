const setup = require('./phases/setup');
const registration = require('./phases/registration');
const nights = require('./phases/nights');
const bidcom = require('./phases/bidcom');
const pis = require('./phases/pis');
const closed = require('./phases/closed');
const sorting = require('./phases/sorting');
const vote = require('./phases/vote');
const close = require('./phases/close');
const pledge = require('./phases/pledge');
const bursts = require('./phases/bursts');
const { reset } = require('./phases/reset');

const num = (value, fallback, min, max) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

const ACTIONS = {
  setup: { label: 'Setup', run: (w, c) => setup.run(w, c) },
  'owner-code': { label: 'Code for your rushee tab', run: (w) => setup.ownerCode(w) },
  register: {
    label: 'Registration wave',
    run: (w, c, p) =>
      registration.wave(w, c, { count: num(p.count, w.params.rushees, 1, 2000), windowSec: num(p.windowSec, w.params.registrationWindowSec, 0, 3600) }),
  },
  night1: { label: 'Night 1', run: (w, c) => nights.runNight(w, c, 'n1') },
  night2: { label: 'Night 2', run: (w, c) => nights.runNight(w, c, 'n2') },
  revise: { label: 'Authors revise flagged comments', run: (w, c) => nights.reviseFlagged(w, c) },
  rooms: { label: 'Set up bid committee rooms', run: (w, c, p) => bidcom.setupRooms(w, { stage: bidcom.STAGES.includes(p.stage) ? p.stage : 'open' }) },
  members: { label: 'Bid committee members watch their rooms', service: true, run: (w, c) => bidcom.membersService(w, c) },
  lead1: { label: 'Sim Bid Comm 1 lead works the list', run: (w, c, p) => bidcom.leadWork(w, c, { group: 1, limit: num(p.limit, 15, 1, 500) }) },
  lead2: { label: 'Sim Bid Comm 2 lead works the list', run: (w, c, p) => bidcom.leadWork(w, c, { group: 2, limit: num(p.limit, 15, 1, 500) }) },
  flags: { label: 'Bid committee flags vague or inconsistent comments', run: (w, c) => bidcom.flagComments(w, c) },
  'invites-pis': { label: 'Mark PIS invites', run: (w, c) => bidcom.markInvites(w, c, { stage: 'pis' }) },
  'publish-pis': { label: 'Publish PIS invites', run: (w) => bidcom.publishInvites(w, { stage: 'pis' }) },
  'pis-rushees': { label: 'Invited rushees pick PIS times', run: (w, c) => pis.rusheeAvailability(w, c) },
  'pis-brothers': { label: 'Brothers enter PIS availability', run: (w, c) => pis.brotherAvailability(w, c) },
  'pis-schedule': { label: 'Build and publish the PIS schedule', run: (w) => pis.buildAndPublish(w) },
  'pis-interviews': { label: 'Interviewers fill PIS sheets', run: (w, c) => pis.fillInterviews(w, c) },
  'invites-closed': { label: 'Mark closed night invites', run: (w, c) => bidcom.markInvites(w, c, { stage: 'closedNight' }) },
  'publish-closed': { label: 'Publish closed night invites', run: (w) => bidcom.publishInvites(w, { stage: 'closedNight' }) },
  'closed-night': { label: 'Closed Night', run: (w, c) => closed.runClosed(w, c) },
  sorting: { label: 'Place cards by score bands', run: (w, c) => sorting.placeCards(w, c) },
  voters: { label: 'Brothers poll and vote', service: true, run: (w, c) => vote.votersService(w, c) },
  headcount: { label: 'Set the vote headcount', run: (w) => vote.setHeadcount(w) },
  autorun: {
    label: 'Auto-run bid votes',
    service: true,
    run: (w, c) => {
      if (!w.toggles.autoRunVote) throw new Error('Turn on "auto-run" first. Without it the sim never opens or closes ballots.');
      return vote.autoRun(w, c);
    },
  },
  'close-check': { label: 'Check for season close', run: (w) => close.checkRoutes(w) },
  convert: { label: 'Convert accepted rushees to pledges', run: (w) => close.convert(w) },
  purge: { label: 'Purge rush data', run: (w, c, p) => close.purge(w, { skipConvert: p.skipConvert === true || p.skipConvert === 'true' }) },
  'seed-pledges': { label: 'Seed pledges directly', run: (w, c, p) => close.seedPledges(w, { count: num(p.count, 25, 1, 300) }) },
  claim: { label: 'Claim sim pledge accounts', run: (w) => close.claimAccounts(w) },
  'program-setup': { label: 'Set up pledge semester, 1:1 week and points', run: (w) => pledge.setupProgram(w) },
  pledges: { label: 'Pledges work on tasks', service: true, run: (w, c) => pledge.pledgesService(w, c) },
  'sample-tasks': { label: 'Create sample tasks', run: (w) => pledge.sampleTasks(w) },
  'one-on-ones': { label: 'Brothers log 1:1s', run: (w, c) => pledge.oneOnOnes(w, c) },
  session: { label: 'Start a feedback session with sim scribes', run: (w) => pledge.startSession(w) },
  scribes: { label: 'Scribes type notes', service: true, run: (w, c) => pledge.scribesService(w, c) },
  'mock-round': { label: 'Mock interview round with random pairings', run: (w) => pledge.mockRound(w) },
  'mock-feedback': { label: 'Brothers send mock interview feedback', run: (w, c) => pledge.mockFeedback(w, c) },
  event: { label: 'Chapter event with QR check-in', run: (w, c) => pledge.chapterEvent(w, c) },
  adjust: { label: 'Manual point adjustments', run: (w) => pledge.adjustments(w) },
  'burst-vote': { label: 'Burst: all brothers vote within 10 s', run: (w, c) => bursts.voteBurst(w, c) },
  'burst-register': { label: 'Burst: rushees register within 2 min', run: (w, c) => bursts.registerBurst(w, c) },
  'burst-home': { label: 'Burst: everyone opens the rush home', run: (w, c) => bursts.homeBurst(w, c) },
  'burst-bidcom': { label: 'Burst: bid committee polls', run: (w, c, p) => bursts.bidcomPollBurst(w, c, { minutes: num(p.minutes, 5, 1, 30) }) },
  reset: { label: 'Reset everything the sim created', run: (w, c) => reset(w, c) },
};

module.exports = { ACTIONS };
