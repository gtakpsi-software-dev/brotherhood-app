const mongoose = require('mongoose');

const METHODS = ['qr', 'search'];

const rushAttendanceSchema = new mongoose.Schema(
  {
    seasonId: { type: mongoose.Schema.Types.ObjectId, ref: 'RushSeason', required: true },
    rusheeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rushee', required: true },
    nightId: { type: String, required: true },
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    method: { type: String, enum: METHODS, required: true },
    at: { type: Date, default: Date.now },
  },
  { collection: 'rushattendance', versionKey: false }
);

rushAttendanceSchema.index({ rusheeId: 1, nightId: 1 }, { unique: true });
rushAttendanceSchema.index({ seasonId: 1, nightId: 1, at: -1 });

module.exports = mongoose.model('RushAttendance', rushAttendanceSchema);
module.exports.METHODS = METHODS;
