const mongoose = require('mongoose');

const pisSlotSchema = new mongoose.Schema(
  {
    seasonId: { type: String, required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    capacity: { type: Number, required: true, min: 0 },
    booked: { type: Number, default: 0, min: 0 },
    closed: { type: Boolean, default: false },
    fallback: { type: Boolean, default: false },
  },
  { versionKey: false }
);

pisSlotSchema.index({ seasonId: 1, startsAt: 1 }, { unique: true });

module.exports = mongoose.model('PisSlot', pisSlotSchema, 'pisslots');
