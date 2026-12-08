const mongoose = require('mongoose');

const seasonSchema = new mongoose.Schema({ _id: String }, { strict: false, versionKey: false });

module.exports = mongoose.model('Season', seasonSchema, 'season');
