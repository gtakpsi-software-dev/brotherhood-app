const { defaultVoting } = require('./defaults');

const COLUMNS = { IN: 'IN_CLOUD', MID: 'MID_CLOUD', OUT: 'OUT_CLOUD', VOTED: 'VOTED_ON' };
const QUEUE = [COLUMNS.IN, COLUMNS.MID, COLUMNS.OUT];
const BID_COLUMNS = [COLUMNS.MID, COLUMNS.OUT];
const VOTER_ROLES = ['brother', 'admin'];

const MINUTE_MS = 60 * 1000;
const TIMER_ACTIONS = ['start', 'pause', 'resume', 'add', 'adjust', 'set', 'reset'];

const MAJORITY = { num: 1, den: 2, strict: true };
const TWO_THIRDS = { num: 2, den: 3, strict: false };

const votingOf = (season) => {
  const base = defaultVoting();
  const saved = season?.voting || {};
  return {
    discussionMinutes: saved.discussionMinutes ?? base.discussionMinutes,
    bidThreshold: { ...base.bidThreshold, ...(saved.bidThreshold || {}) },
    inCloudThreshold: { ...base.inCloudThreshold, ...(saved.inCloudThreshold || {}) },
    allowChangeWhileOpen: saved.allowChangeWhileOpen ?? base.allowChangeWhileOpen,
    sealedResults: saved.sealedResults ?? base.sealedResults,
    anonymousMid: saved.anonymousMid ?? base.anonymousMid,
  };
};

const passes = ({ yes, no }, { num, den, strict }) => {
  const cast = yes + no;
  if (!cast) return false;
  return strict ? yes * den > num * cast : yes * den >= num * cast;
};

const tally = (counts, threshold) => {
  const yes = counts.yes || 0;
  const no = counts.no || 0;
  const abstain = counts.abstain || 0;
  return { yes, no, abstain, passed: passes({ yes, no }, threshold) };
};

const choices = (yes, no) => [
  { key: 'yes', label: yes },
  { key: 'no', label: no },
  { key: 'abstain', label: 'Abstain' },
];

const bidMotion = (rushee) => ({
  motionText: `Motion to extend ${rushee.firstName} ${rushee.lastName} a bid`,
  choices: choices(`Extend ${rushee.firstName} a bid`, "Don't extend"),
});

const inCloudMotion = (count) => ({
  motionText: `Motion to place the In cloud (${count} ${count === 1 ? 'rushee' : 'rushees'}) into the pledge class`,
  choices: choices('Place the In cloud in the pledge class', "Don't place them"),
});

const MIDTERM = {
  openDiscussion: {
    threshold: MAJORITY,
    text: (name) => `Motion to open discussion on why ${name} should get a PIP`,
    choices: () => choices('Open the discussion', "Don't open"),
  },
  extendPip: {
    threshold: TWO_THIRDS,
    text: (name, stipulations) => `Motion to extend ${name} a PIP on the stipulations: ${stipulations}`,
    choices: (first) => choices(`Extend ${first} a PIP`, "Don't extend"),
  },
};

const timerFor = (minutes) => ({ durationMs: minutes * MINUTE_MS, remainingMs: minutes * MINUTE_MS, runningSince: null, paused: false });

const timeLeft = (timer, now) => {
  if (!timer.runningSince) return timer.remainingMs;
  return Math.max(0, timer.remainingMs - (now - new Date(timer.runningSince)));
};

const nextTimer = (timer, { action, minutes, seconds }, now) => {
  const running = Boolean(timer.runningSince);
  const left = timeLeft(timer, now);
  if (action === 'start') return running || timer.paused ? null : { ...timer, runningSince: now };
  if (action === 'pause') return running ? { ...timer, remainingMs: left, runningSince: null, paused: true } : null;
  if (action === 'resume') return timer.paused ? { ...timer, runningSince: now, paused: false } : null;
  if (action === 'add') return { ...timer, remainingMs: left + minutes * MINUTE_MS, runningSince: running ? now : null };
  if (action === 'adjust') return { ...timer, remainingMs: Math.max(0, left + seconds * 1000), runningSince: running ? now : null };
  if (action === 'set') return running ? null : { ...timer, remainingMs: seconds * 1000 };
  return { ...timer, remainingMs: timer.durationMs, runningSince: null, paused: false };
};

module.exports = {
  COLUMNS,
  QUEUE,
  BID_COLUMNS,
  VOTER_ROLES,
  MAJORITY,
  TWO_THIRDS,
  MIDTERM,
  MINUTE_MS,
  TIMER_ACTIONS,
  timerFor,
  timeLeft,
  nextTimer,
  votingOf,
  passes,
  tally,
  choices,
  bidMotion,
  inCloudMotion,
};
