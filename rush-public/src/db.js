const mongoose = require('mongoose');

mongoose.set('strictQuery', true);

const connect = (uri, dbName) =>
  mongoose.connect(uri, { dbName, maxPoolSize: 5, serverSelectionTimeoutMS: 10000 });

const disconnect = () => mongoose.disconnect();

module.exports = { connect, disconnect };
