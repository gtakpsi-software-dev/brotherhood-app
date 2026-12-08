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
  })
  .refine((body) => (body.action === 'add') === (body.minutes !== undefined), 'Send minutes only when adding time.');

module.exports = { cast, floor, rushee, ballot, timer };
