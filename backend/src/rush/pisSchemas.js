const mongoose = require('mongoose');
const { z } = require('zod');
const { STATUSES } = require('./models/RushPisInterview');

const KEY = /^[A-Za-z0-9_-]{1,24}$/;

const key = z.string().regex(KEY, 'Question ids are letters, numbers, dashes and underscores.');
const objectId = z.string().refine((v) => mongoose.isObjectIdOrHexString(v), 'Not a valid id.');
const text = (max, label) => z.string().trim().max(max, `${label} must be ${max} characters or fewer.`);
const required = (max, label) => text(max, label).min(1, `${label} is required.`);

const question = z
  .strictObject({
    id: key,
    text: required(500, 'Question'),
    type: z.enum(['long', 'mc'], { error: 'Pick long answer or multiple choice.' }),
    options: z.array(required(100, 'Each option')).max(12, 'At most 12 options.').default([]),
  })
  .transform((q) => ({ ...q, options: q.type === 'mc' ? [...new Set(q.options)] : [] }))
  .refine((q) => q.type !== 'mc' || q.options.length >= 2, 'Multiple choice questions need at least two options.');

const bucket = z.strictObject({
  id: key,
  name: required(60, 'Bucket name'),
  questions: z
    .array(z.strictObject({ id: key, text: required(500, 'Question') }))
    .min(1, 'Each bucket needs at least one question.')
    .max(40, 'At most 40 questions in a bucket.'),
});

const ids = (q) => [...q.fixed.map((x) => x.id), ...q.buckets.flatMap((b) => [b.id, ...b.questions.map((x) => x.id)]), ...q.verdict.map((x) => x.id)];

const questions = z
  .strictObject({
    fixed: z.array(question).max(30, 'At most 30 fixed questions.'),
    buckets: z.array(bucket).max(12, 'At most 12 buckets.'),
    verdict: z.array(question).max(6, 'At most 6 verdict questions.'),
  })
  .refine((q) => new Set(ids(q)).size === ids(q).length, 'Two questions or buckets have the same id.');

const pisSettings = z
  .strictObject({
    intro: text(2000, 'PIS intro'),
    locationText: text(300, 'PIS location'),
    rescheduleCutoffHours: z.number().int().min(0, 'Cutoff must be 0 to 168 hours.').max(168, 'Cutoff must be 0 to 168 hours.'),
    flexWindowMinutes: z.number().int().min(0, 'Flex window must be 0 to 120 minutes.').max(120, 'Flex window must be 0 to 120 minutes.'),
    interviewersPerSlot: z.number().int().min(1, 'Interviewers must be 1 to 4.').max(4, 'Interviewers must be 1 to 4.'),
    revealLeadMinutes: z.number().int().min(0, 'Reveal lead must be 0 to 120 minutes.').max(120, 'Reveal lead must be 0 to 120 minutes.'),
    availabilityClosesAt: z.iso.datetime({ offset: true, error: 'Availability close must be a date and time.' }).nullable(),
    questions,
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to change.');

const availability = z.strictObject({
  slotIds: z.array(objectId).max(200, 'Too many slots.').transform((items) => [...new Set(items)]),
});

const answer = z.strictObject({
  value: z.string().max(5000, 'Answers must be 5000 characters or fewer.'),
  rev: z.number().int().min(0),
});

const verdict = z.strictObject({
  answers: z.record(key, z.string().max(2000, 'Verdict answers must be 2000 characters or fewer.')),
});

const status = z.strictObject({ status: z.enum(STATUSES, { error: 'Pick scheduled, completed or no-show.' }) });

const place = z.strictObject({ rusheeId: objectId, slotId: objectId });

const patchInterview = z
  .strictObject({
    slotId: objectId,
    interviewerIds: z.array(objectId).max(6, 'At most 6 interviewers.').transform((items) => [...new Set(items)]),
    manual: z.literal(false),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to change.');

const build = z.strictObject({ seed: z.number().int().min(0).max(2 ** 31).optional() });

const since = z.strictObject({ since: z.coerce.number().int().min(0).optional() });

module.exports = { KEY, key, pisSettings, availability, answer, verdict, status, place, patchInterview, build, since };
