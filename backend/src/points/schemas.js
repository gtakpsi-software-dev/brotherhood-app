const mongoose = require('mongoose');
const { z } = require('zod');
const { TERMS, SEMESTER_STATUSES, REQUIREMENT_KEYS, CATEGORY_TYPES, AUDIENCES } = require('./models');

const POINTS_MAX = 100000;
const MEMBERS_MAX = 500;
const LINES_MAX = 500;

const httpError = (status, message) => Object.assign(new Error(message), { status });

const objectId = z.string().refine((v) => mongoose.isObjectIdOrHexString(v), 'Not a valid id.');
const text = (max, label) => z.string().trim().max(max, `${label} must be ${max} characters or fewer.`);
const required = (max, label) => text(max, label).min(1, `${label} is required.`);
const instant = (label) => z.iso.datetime({ offset: true, error: `${label} must be a date and time.` });
const amount = (label) =>
  z.number({ error: `${label} must be a number.` }).finite().min(-POINTS_MAX, `${label} is too large.`).max(POINTS_MAX, `${label} is too large.`);
const batchId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'Bad request id.');

const semesterCreate = z.strictObject({
  term: z.enum(TERMS, { error: 'Term must be Spring or Fall.' }),
  year: z.number({ error: 'Year must be a number.' }).int().min(2000, 'Year looks wrong.').max(2100, 'Year looks wrong.'),
});

const semesterUpdate = z.strictObject({
  status: z.enum(SEMESTER_STATUSES, { error: 'Status must be active or closed.' }).optional(),
  finesNote: text(1000, 'Fines note').optional(),
  requirements: z
    .array(
      z.strictObject({
        status: z.enum(REQUIREMENT_KEYS, { error: 'Unknown status.' }),
        pointsNeeded: z.number({ error: 'Points needed must be a number.' }).min(0, 'Points needed cannot be negative.').max(POINTS_MAX, 'Points needed is too large.'),
      })
    )
    .max(REQUIREMENT_KEYS.length)
    .refine((rows) => new Set(rows.map((r) => r.status)).size === rows.length, 'Each status can have one requirement.')
    .optional(),
});

const category = z.strictObject({
  id: objectId.optional(),
  name: required(60, 'Category name'),
  type: z.enum(CATEGORY_TYPES, { error: 'Unknown category type.' }).default('Other'),
  defaultPoints: amount('Default points').default(0),
  cap: z.number({ error: 'Cap must be a number.' }).min(0, 'Cap cannot be negative.').max(POINTS_MAX, 'Cap is too large.').nullable().default(null),
  notes: text(300, 'Notes').default(''),
});

const categories = z.strictObject({
  categories: z
    .array(category, { error: 'Categories must be a list.' })
    .max(80, 'At most 80 categories.')
    .refine((rows) => new Set(rows.map((r) => r.name.toLowerCase())).size === rows.length, 'Two categories have the same name.'),
});

const directorship = z.strictObject({
  title: required(60, 'Title'),
  multiplier: z.number({ error: 'Multiplier must be a number.' }).min(0, 'Multiplier cannot be negative.').max(100, 'Multiplier is too large.'),
  base: amount('Base points'),
});

const entries = z
  .strictObject({
    semesterId: objectId,
    batchId,
    kind: z.enum(['manual', 'bulk', 'directorship']).default('manual'),
    userIds: z.array(objectId, { error: 'Members must be a list.' }).min(1, 'Pick at least one member.').max(MEMBERS_MAX, `At most ${MEMBERS_MAX} members at once.`),
    categoryId: objectId.nullable().default(null),
    points: amount('Points').optional(),
    reason: text(300, 'Reason').default(''),
    directorship: directorship.optional(),
  })
  .refine((v) => (v.kind === 'directorship' ? Boolean(v.directorship) : v.points !== undefined), 'Points are required.')
  .refine((v) => v.kind === 'directorship' || v.reason, 'Add a reason.')
  .refine((v) => v.kind === 'directorship' || v.points !== 0, 'Points cannot be zero.');

const setTotal = z.strictObject({
  semesterId: objectId,
  userId: objectId,
  total: amount('Total'),
  reason: required(300, 'Reason'),
  batchId,
});

const voidEntry = z.strictObject({ reason: required(300, 'Reason') });

const bulkMatch = z.strictObject({
  text: z.string().max(40000, 'That list is too long.').refine((t) => t.split(/\r?\n/).length <= LINES_MAX, `Paste at most ${LINES_MAX} lines.`),
});

const eventBody = z
  .strictObject({
    semesterId: objectId.optional(),
    name: required(100, 'Event name'),
    categoryId: objectId.nullable().default(null),
    points: z.number({ error: 'Points must be a number.' }).min(0, 'Points cannot be negative.').max(POINTS_MAX, 'Points are too large.').optional(),
    startsAt: instant('Start'),
    endsAt: instant('End'),
    location: text(200, 'Location').default(''),
    audience: z.enum(AUDIENCES, { error: 'Audience must be brothers, pledges or everyone.' }).default('everyone'),
    checkInOpensAt: instant('Check-in opens').nullable().optional(),
    checkInClosesAt: instant('Check-in closes').nullable().optional(),
    hosts: z.array(objectId).max(20, 'At most 20 hosts.').default([]),
  })
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), 'The event has to end after it starts.');

const mark = z.strictObject({ late: z.boolean().default(false) });

const pass = z.strictObject({ e: objectId, t: z.string().max(64) });

const checkin = z.strictObject({ pass: z.string().max(64) });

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

module.exports = { parse, httpError, semesterCreate, semesterUpdate, categories, entries, setTotal, voidEntry, bulkMatch, eventBody, mark, pass, checkin };
