const { BIDCOM_STAGES, LEGACY_SECTIONS, defaultBidcomSections, defaultBidcomCriteria } = require('./defaults');
const { closedNightOf } = require('./nights');
const { meetingOf } = require('./meetingNight');
const { intake } = require('./intake');

const STAGE_KEYS = BIDCOM_STAGES.map((s) => s.key);

const stageLabel = (key) => BIDCOM_STAGES.find((s) => s.key === key)?.label || key;

const legacyOf = (key) => LEGACY_SECTIONS.find((s) => s.key === key);

const staged = (list) => list.length > 0 && list.every((s) => STAGE_KEYS.includes(s.stage));

const plain = (s) => ({ key: s.key, label: s.label, stage: s.stage, ...(s.invite && { invite: s.invite }) });

const sectionsOf = (season) => {
  const saved = season?.bidcomSections || [];
  if (staged(saved)) return saved.map(plain);
  const template = defaultBidcomSections();
  const taken = new Set(template.map((s) => s.key));
  const legacy = saved
    .filter((s) => !taken.has(s.key))
    .map((s) => ({ key: s.key, label: s.label, stage: legacyOf(s.key)?.stage || 'open', legacy: true }));
  return STAGE_KEYS.flatMap((stage) => [...template, ...legacy].filter((s) => s.stage === stage));
};

const stagedSections = (season) => (staged(season?.bidcomSections || []) ? sectionsOf(season) : null);

const textOf = (review, key) => String(review?.sections?.[key]?.value || '').trim();

const reviewSections = (season, review) => {
  const sections = sectionsOf(season);
  const known = new Set(sections.map((s) => s.key));
  const retired = Object.keys(review?.sections || {})
    .filter((key) => !known.has(key) && textOf(review, key))
    .map((key) => ({ key, label: legacyOf(key)?.label || key, stage: legacyOf(key)?.stage || 'open', retired: true }));
  return [...sections.filter((s) => !s.legacy || textOf(review, s.key)), ...retired];
};

const writable = (season, key) => sectionsOf(season).find((s) => s.key === key && !s.invite) || null;

const stageByDate = async (season, now = new Date()) => {
  const closed = closedNightOf(season);
  if (closed?.startsAt && now >= new Date(closed.startsAt)) return 'closed';
  const first = await intake().Slot.findOne({ seasonId: String(season._id) }).sort({ startsAt: 1 }).select('startsAt').lean();
  if (first && now >= new Date(first.startsAt)) return 'pis';
  return 'open';
};

const currentStage = async (season, now = new Date()) => meetingOf(season)?.stage || stageByDate(season, now);

const latestNotes = (season, review) => {
  const filled = reviewSections(season, review).filter((s) => !s.invite && textOf(review, s.key));
  const stage = [...STAGE_KEYS].reverse().find((key) => filled.some((s) => s.stage === key));
  if (!stage) return { stage: null, sections: [] };
  return {
    stage: { key: stage, label: stageLabel(stage) },
    sections: filled.filter((s) => s.stage === stage).map((s) => ({ key: s.key, label: s.label, value: review.sections[s.key].value })),
  };
};

const criteriaOf = (season) =>
  (season?.bidcomCriteria?.length ? season.bidcomCriteria : defaultBidcomCriteria()).map((c) => ({ key: c.key, label: c.label, points: [...(c.points || [])] }));

module.exports = {
  STAGE_KEYS,
  BIDCOM_STAGES,
  stageLabel,
  sectionsOf,
  stagedSections,
  reviewSections,
  writable,
  currentStage,
  latestNotes,
  criteriaOf,
};
