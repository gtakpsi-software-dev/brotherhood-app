const { handle } = require('../../controllers/alumniEditController');
const { parseDate, parseTime, zonedInstant } = require('../../utils/feedbackTime');
const { intake } = require('../intake');
const RushPisInterview = require('../models/RushPisInterview');
const { httpError, parse, generateSlots: generateSchema, updateSlot: updateSchema, SLOTS_PER_RUN } = require('../schemas');
const { presentSlot } = require('../present');

const MINUTE_MS = 60 * 1000;

const seasonSlots = (seasonId) => intake().Slot.find({ seasonId: String(seasonId) }).sort({ startsAt: 1 }).lean();

const listSlots = handle('Loading PIS slots', async (req, res) => {
  const slots = await seasonSlots(req.season._id);
  res.status(200).json({ error: false, data: slots.map(presentSlot) });
});

const slotTimes = ({ date, startTime, endTime, lengthMinutes }, timezone) => {
  const day = parseDate(date);
  if (!day) throw httpError(400, 'That date does not exist.');
  const start = zonedInstant(day, parseTime(startTime), timezone).getTime();
  const end = zonedInstant(day, parseTime(endTime), timezone).getTime();
  if (end <= start) throw httpError(400, 'End time has to be after start time.');
  const length = lengthMinutes * MINUTE_MS;
  const times = [];
  for (let at = start; at + length <= end; at += length) {
    times.push({ startsAt: new Date(at), endsAt: new Date(at + length) });
  }
  if (!times.length) throw httpError(400, 'No slot of that length fits between those times.');
  if (times.length > SLOTS_PER_RUN) throw httpError(400, `That makes more than ${SLOTS_PER_RUN} slots. Use a shorter range.`);
  return times;
};

const generateSlots = handle('Adding PIS slots', async (req, res) => {
  const body = parse(generateSchema, req.body);
  const seasonId = String(req.season._id);
  const times = slotTimes(body, req.season.timezone);
  const result = await intake().Slot.bulkWrite(
    times.map(({ startsAt, endsAt }) => ({
      updateOne: {
        filter: { seasonId, startsAt },
        update: { $setOnInsert: { seasonId, startsAt, endsAt, capacity: body.capacity, booked: 0, closed: false, fallback: body.fallback } },
        upsert: true,
      },
    })),
    { ordered: false }
  );
  const created = result.upsertedCount;
  const slots = await seasonSlots(seasonId);
  res.status(201).json({ error: false, data: { created, skipped: times.length - created, slots: slots.map(presentSlot) } });
});

const updateSlot = handle('Saving PIS slot', async (req, res) => {
  const body = parse(updateSchema, req.body);
  if (!Object.keys(body).length) throw httpError(400, 'Nothing to change.');
  const { Slot } = intake();
  const filter = { _id: req.slot._id, ...(body.capacity !== undefined && { booked: { $lte: body.capacity } }) };
  const saved = await Slot.findOneAndUpdate(filter, { $set: body }, { new: true, lean: true });
  if (!saved) {
    const current = await Slot.findById(req.slot._id).select('booked').lean();
    if (!current) throw httpError(404, 'Slot not found.');
    throw httpError(409, `${current.booked} ${current.booked === 1 ? 'interview is' : 'interviews are'} scheduled in this slot, so capacity can't go below that.`);
  }
  res.status(200).json({ error: false, data: presentSlot(saved) });
});

const deleteSlot = handle('Removing PIS slot', async (req, res) => {
  const { Slot } = intake();
  const busy = 'Interviews are scheduled in this slot, so it cannot be removed. Close it instead.';
  if (await RushPisInterview.exists({ slotId: req.slot._id })) throw httpError(409, busy);
  const { deletedCount } = await Slot.deleteOne({ _id: req.slot._id, booked: 0 });
  if (!deletedCount) {
    if (!(await Slot.exists({ _id: req.slot._id }))) throw httpError(404, 'Slot not found.');
    throw httpError(409, busy);
  }
  res.status(200).json({ error: false });
});

module.exports = { listSlots, generateSlots, updateSlot, deleteSlot };
