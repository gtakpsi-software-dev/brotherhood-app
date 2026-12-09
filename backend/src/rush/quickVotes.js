const { sortingOf } = require('./board');
const { httpError } = require('./schemas');

const YES_NO = [
  { key: 'yes', label: 'Yes' },
  { key: 'no', label: 'No' },
];

const MOVE_COLUMNS = [
  { key: 'IN_CLOUD', label: 'In' },
  { key: 'MID_CLOUD', label: 'Mid' },
  { key: 'OUT_CLOUD', label: 'Out' },
];

const INVITE_KINDS = { pisInvite: 'pis', closedInvite: 'closedNight' };

const STAGE_KINDS = { open: ['move', 'pisInvite'], pis: ['move', 'closedInvite'], closed: ['move'] };

const KIND_LABELS = { move: 'a move vote', pisInvite: 'a PIS invite vote', closedInvite: 'a closed night invite vote' };

const kindsFor = (stage) => STAGE_KINDS[stage] || [];

const motionFor = (season, body, stage, stageName = stage) => {
  if (!kindsFor(stage).includes(body.kind)) {
    const allowed = kindsFor(stage).map((k) => KIND_LABELS[k]).join(' or ');
    throw httpError(409, `Tonight is ${stageName}: start ${allowed}.`);
  }
  if (body.kind === 'move') {
    const columns = new Set(sortingOf(season).columns.map((c) => c.key));
    const missing = MOVE_COLUMNS.find((c) => !columns.has(c.key));
    if (missing) throw httpError(409, `The sorting board has no ${missing.label} cloud column.`);
    return { question: 'Move to In / Mid / Out', choices: MOVE_COLUMNS };
  }
  if (body.kind === 'pisInvite') return { question: 'PIS invite', choices: YES_NO };
  return { question: 'Closed night invite', choices: YES_NO };
};

const scoreline = (numbers) => {
  const shown = numbers.filter((n, i) => n > 0 || i < 2);
  return shown.join('–');
};

const tallyQuick = (vote) => {
  const counts = Object.fromEntries(vote.choices.map((c) => [c.key, 0]));
  (vote.ballots || []).forEach((b) => {
    if (b.choice in counts) counts[b.choice] += 1;
  });
  const cast = Object.values(counts).reduce((sum, n) => sum + n, 0);
  if (vote.kind !== 'move') {
    const passed = counts.yes > counts.no;
    const text = cast ? `${vote.question} ${passed ? 'passed' : 'failed'}: ${counts.yes}–${counts.no}` : `${vote.question}: no votes`;
    return { counts, cast, outcome: cast ? (passed ? 'yes' : 'no') : null, passed, text };
  }
  const ranked = [...vote.choices].sort((a, b) => counts[b.key] - counts[a.key]);
  const line = scoreline(ranked.map((c) => counts[c.key]));
  const tied = counts[ranked[0].key] === counts[ranked[1].key];
  if (!cast) return { counts, cast, outcome: null, text: 'Move vote: no votes' };
  if (tied) return { counts, cast, outcome: null, text: `Move vote tied: ${line}` };
  return { counts, cast, outcome: ranked[0].key, text: `Move to ${ranked[0].label}: ${line}` };
};

module.exports = { MOVE_COLUMNS, INVITE_KINDS, STAGE_KINDS, kindsFor, motionFor, tallyQuick };
