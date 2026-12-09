const { z } = require('zod');
const { objectId, anonCode, threshold, text } = require('./schemas');
const { TIMER_ACTIONS } = require('./voting');

const cast = z.strictObject({
  ballotId: objectId,
  choice: z.enum(['yes', 'no', 'abstain'], { error: 'Pick one of the choices.' }),
});

const floor = z
  .strictObject({ rusheeId: objectId, code: anonCode })
  .partial()
  .refine((body) => Boolean(body.rusheeId) !== Boolean(body.code), 'Send a rushee id or a code.');

const rushee = z.strictObject({ rusheeId: objectId });

const minutes = z.number().int().min(0, 'Discussion must be 0 to 30 minutes.').max(30, 'Discussion must be 0 to 30 minutes.');

const ballot = z.discriminatedUnion(
  'kind',
  [
    z.strictObject({ kind: z.literal('bid'), rusheeId: objectId }),
    z.strictObject({ kind: z.literal('inCloud') }),
    z.strictObject({
      kind: z.literal('custom'),
      motionText: text(300, 'Motion').min(1, 'Write the motion.'),
      threshold: threshold.optional(),
      discussionMinutes: minutes.default(0),
    }),
    z.strictObject({
      kind: z.literal('midterm'),
      userId: objectId,
      motion: z.enum(['openDiscussion', 'extendPip'], { error: 'Pick a motion.' }),
      stipulations: text(1000, 'Stipulations').default(''),
      parentBallotId: objectId.optional(),
      threshold: threshold.optional(),
      discussionMinutes: minutes.default(0),
    }),
  ],
  { error: 'Pick a kind of motion.' }
);

const timer = z
  .strictObject({
    action: z.enum(TIMER_ACTIONS, { error: 'Pick a timer action.' }),
    minutes: z.number().int().min(1, 'Add 1 to 10 minutes.').max(10, 'Add 1 to 10 minutes.').optional(),
    seconds: z.number().int('Use whole seconds.').min(-600, 'Change the time by at most 10 minutes.').max(3600, 'The timer can be at most 60 minutes.').optional(),
  })
  .refine((body) => (body.action === 'add') === (body.minutes !== undefined), 'Send minutes only when adding time.')
  .refine((body) => ['adjust', 'set'].includes(body.action) === (body.seconds !== undefined), 'Send seconds only when changing or setting the time.')
  .refine((body) => body.action !== 'adjust' || (body.seconds !== 0 && Math.abs(body.seconds) <= 600), 'Change the time by at most 10 minutes.')
  .refine((body) => body.action !== 'set' || body.seconds >= 0, "The time can't be negative.");

const headcount = z.strictObject({
  headcount: z
    .number({ error: 'Enter how many brothers are in the room.' })
    .int('Enter a whole number.')
    .min(0, 'Headcount must be 0 to 500.')
    .max(500, 'Headcount must be 0 to 500.')
    .nullable(),
});

const revealCursor = z.discriminatedUnion(
  'action',
  [
    z.strictObject({ action: z.literal('next') }),
    z.strictObject({ action: z.literal('back') }),
    z.strictObject({ action: z.literal('show') }),
    z.strictObject({ action: z.literal('jump'), step: z.number({ error: 'Pick a step.' }).int('Pick a step.').min(0, 'Pick a step.').max(1000, 'Pick a step.') }),
  ],
  { error: 'Pick next, back, show or jump.' }
);

const floorNotesQuery = z.strictObject({ since: z.string().regex(/^[a-f0-9]{16}$/).optional() });

const stateQuery = z.strictObject({ since: z.string().regex(/^\d{1,12}(\.\d{1,12}){0,3}$/).optional() });

module.exports = { cast, floor, rushee, ballot, timer, headcount, revealCursor, floorNotesQuery, stateQuery };
