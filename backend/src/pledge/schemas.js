const mongoose = require('mongoose');
const { z } = require('zod');
const { AUDIENCES, SUBMISSION_TYPES, SESSION_KINDS, SESSION_STATUSES, QUESTION_TYPES } = require('./models');

const POINTS_MAX = 10000;
const KEY = /^[a-z][A-Za-z0-9]{0,23}$/;

const httpError = (status, message) => Object.assign(new Error(message), { status });

const objectId = z.string().refine((v) => mongoose.isObjectIdOrHexString(v), 'Not a valid id.');
const text = (max, label) => z.string().trim().max(max, `${label} must be ${max} characters or fewer.`);
const required = (max, label) => text(max, label).min(1, `${label} is required.`);
const instant = (label) => z.iso.datetime({ offset: true, error: `${label} must be a date and time.` });
const points = z.number({ error: 'Points must be a number.' }).int('Points must be a whole number.').min(0, 'Points cannot be negative.').max(POINTS_MAX, 'Points is too large.').nullable();
const ids = (max, label) => z.array(objectId, { error: `${label} must be a list.` }).max(max, `At most ${max} ${label.toLowerCase()}.`);

const isHttps = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const httpsUrl = z.string().trim().max(2000, 'Links must be 2000 characters or fewer.').refine(isHttps, 'Links must start with https://.');

const group = z.strictObject({
  id: objectId.optional(),
  name: required(60, 'Group name'),
  pledgeIds: ids(20, 'Pledges').min(1, 'Every group needs at least one pledge.'),
});

const taskBody = z
  .strictObject({
    title: required(120, 'Title'),
    brief: text(8000, 'Brief').default(''),
    links: z.array(z.strictObject({ label: text(80, 'Link label').default(''), url: httpsUrl })).max(10, 'At most 10 links.').default([]),
    audience: z.enum(AUDIENCES, { error: 'Pick who the task is for.' }).default('all'),
    pledgeIds: ids(300, 'Pledges').default([]),
    groups: z.array(group).max(150, 'At most 150 groups.').default([]),
    dueAt: instant('Due date').nullable().default(null),
    submission: z.enum(SUBMISSION_TYPES, { error: 'Pick how pledges hand this in.' }).default('none'),
    groupSubmission: z.boolean().default(false),
    points: points.default(null),
  })
  .superRefine((task, ctx) => {
    if (task.audience === 'selected' && !task.pledgeIds.length) ctx.addIssue({ code: 'custom', message: 'Pick at least one pledge.' });
    if (task.audience === 'groups' && !task.groups.length) ctx.addIssue({ code: 'custom', message: 'Add at least one group.' });
    if (task.groupSubmission && task.audience !== 'groups') ctx.addIssue({ code: 'custom', message: 'One hand-in per group needs the task to go to groups.' });
    const seen = new Set();
    task.groups.flatMap((g) => g.pledgeIds).forEach((id) => {
      if (seen.has(id)) ctx.addIssue({ code: 'custom', message: 'A pledge can be in only one group per task.' });
      seen.add(id);
    });
  });

const submissionBody = z.object({
  link: z.string().trim().max(2000, 'Links must be 2000 characters or fewer.').optional(),
  text: z.string().trim().max(4000, 'Write 4000 characters or fewer.').optional(),
});

const review = z
  .strictObject({
    decision: z.enum(['approve', 'return'], { error: 'Approve or return the hand-in.' }),
    comment: text(1000, 'Comment').default(''),
  })
  .refine((r) => r.decision === 'approve' || r.comment, 'Say what to fix when returning a hand-in.');

const archive = z.strictObject({ archived: z.boolean({ error: 'Say whether to archive the task.' }) });

const section = z.strictObject({ key: z.string().regex(KEY).optional(), label: required(60, 'Section name') });

const sessionFields = {
  title: required(120, 'Title'),
  kind: z.enum(SESSION_KINDS, { error: 'Pick a kind of session.' }),
  sections: z.array(section).min(1, 'Add at least one section.').max(8, 'At most 8 sections.'),
  pledgeIds: ids(300, 'Pledges'),
  scribeIds: ids(100, 'Scribes'),
  status: z.enum(SESSION_STATUSES, { error: 'Unknown status.' }),
  showNotes: z.boolean(),
};

const sessionCreate = z.strictObject({
  ...sessionFields,
  kind: sessionFields.kind.default('other'),
  sections: sessionFields.sections.optional(),
  pledgeIds: sessionFields.pledgeIds.optional(),
  scribeIds: sessionFields.scribeIds.default([]),
  status: sessionFields.status.default('draft'),
  showNotes: sessionFields.showNotes.default(false),
});

const sessionUpdate = z.strictObject(Object.fromEntries(Object.entries(sessionFields).map(([k, v]) => [k, v.optional()])));

const sectionSave = z.strictObject({
  value: z.string().max(5000, 'Notes must be 5000 characters or fewer.'),
  rev: z.number().int().min(0),
});

const summary = z.strictObject({ text: text(4000, 'Summary') });

const release = z.strictObject({ released: z.boolean().default(true) });

const current = z.strictObject({ pledgeId: objectId.nullable() });

const question = z
  .strictObject({
    key: z.string().regex(KEY, 'Question keys are short letters and numbers.'),
    label: required(120, 'Question'),
    type: z.enum(QUESTION_TYPES, { error: 'Unknown question type.' }),
    options: z.array(required(60, 'Choice')).max(8).optional(),
    required: z.boolean().default(false),
  })
  .refine((q) => q.type !== 'choice' || (q.options || []).length >= 2, 'Choice questions need at least two choices.');

const questions = z
  .array(question)
  .min(1, 'Ask at least one question.')
  .max(15, 'At most 15 questions.')
  .refine((qs) => new Set(qs.map((q) => q.key)).size === qs.length, 'Two questions have the same key.');

const roundCreate = z.strictObject({
  title: required(120, 'Title'),
  dueAt: instant('Due date').nullable().default(null),
  points: points.default(null),
  formQuestions: questions.optional(),
});

const roundUpdate = z.strictObject({
  title: required(120, 'Title').optional(),
  dueAt: instant('Due date').nullable().optional(),
  points: points.optional(),
  formQuestions: questions.optional(),
});

const pairCreate = z.strictObject({ pledgeId: objectId, brotherId: objectId, notes: text(500, 'Notes').default('') });

const pairUpdate = z.strictObject({
  brotherId: objectId.optional(),
  notes: text(500, 'Notes').optional(),
  status: z.enum(['assigned', 'scheduled'], { error: 'Status must be assigned or scheduled.' }).optional(),
});

const pairStatus = z.strictObject({ status: z.enum(['assigned', 'scheduled'], { error: 'Status must be assigned or scheduled.' }) });

const bulkMatch = z.strictObject({ text: required(20000, 'Pairs') });

const bulkPairs = z.strictObject({ pairs: z.array(pairCreate).min(1, 'Add at least one pair.').max(300, 'At most 300 pairs at once.') });

const feedback = z.strictObject({ answers: z.record(z.string(), z.union([z.string().max(4000), z.number(), z.boolean(), z.null()])) });

const readable = (issue) => {
  if (issue.code === 'unrecognized_keys') return `Unknown field: ${issue.keys.join(', ')}.`;
  if (issue.code === 'invalid_type' && issue.input === undefined) return `${issue.path.join('.') || 'A field'} is required.`;
  return issue.message;
};

const parse = (schema, body) => {
  const result = schema.safeParse(body ?? {});
  if (!result.success) throw httpError(400, readable(result.error.issues[0]));
  return result.data;
};

module.exports = {
  KEY,
  httpError,
  parse,
  isHttps,
  taskBody,
  submissionBody,
  review,
  archive,
  sessionCreate,
  sessionUpdate,
  sectionSave,
  summary,
  release,
  current,
  roundCreate,
  roundUpdate,
  pairCreate,
  pairUpdate,
  pairStatus,
  bulkMatch,
  bulkPairs,
  feedback,
};
