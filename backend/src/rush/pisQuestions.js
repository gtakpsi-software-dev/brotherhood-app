const crypto = require('crypto');

const MINUTE_MS = 60 * 1000;
const CLOSED_NIGHT = /\bclosed\b/i;

const defaultVerdict = () => [
  { id: 'bid', text: 'Would you extend this rushee a bid?', type: 'mc', options: ['Yes', 'No', 'Unsure'] },
  { id: 'why', text: 'Why or why not?', type: 'long', options: [] },
];

const defaultPisSettings = () => ({
  interviewersPerSlot: 2,
  revealLeadMinutes: 10,
  availabilityClosesAt: null,
  questions: { fixed: [], buckets: [], verdict: defaultVerdict() },
});

const question = (q) => ({ id: q.id, text: q.text, type: q.type === 'mc' ? 'mc' : 'long', options: q.type === 'mc' ? [...(q.options || [])] : [] });

const questionsOf = (season) => {
  const saved = season?.pis?.questions || {};
  return {
    fixed: (saved.fixed || []).map(question),
    buckets: (saved.buckets || []).map((b) => ({ id: b.id, name: b.name, questions: (b.questions || []).map((q) => ({ id: q.id, text: q.text })) })),
    verdict: (saved.verdict === undefined || saved.verdict === null ? defaultVerdict() : saved.verdict).map(question),
  };
};

const pisSettingsOf = (season) => {
  const pis = season?.pis || {};
  const defaults = defaultPisSettings();
  return {
    interviewersPerSlot: pis.interviewersPerSlot ?? defaults.interviewersPerSlot,
    revealLeadMinutes: pis.revealLeadMinutes ?? defaults.revealLeadMinutes,
    availabilityClosesAt: pis.availabilityClosesAt || null,
  };
};

const drawQuestions = (season, pick = crypto.randomInt) =>
  questionsOf(season)
    .buckets.filter((b) => b.questions.length)
    .map((b) => {
      const q = b.questions[pick(b.questions.length)];
      return { bucketId: b.id, bucketName: b.name, questionId: q.id, text: q.text };
    });

const revealAt = (season, interview) => new Date(new Date(interview.startsAt).getTime() - pisSettingsOf(season).revealLeadMinutes * MINUTE_MS);

const isOpenNight = (night) => (typeof night.isOpenNight === 'boolean' ? night.isOpenNight : !CLOSED_NIGHT.test(night.name || ''));

module.exports = { defaultVerdict, defaultPisSettings, questionsOf, pisSettingsOf, drawQuestions, revealAt, isOpenNight };
