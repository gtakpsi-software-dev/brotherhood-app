const { MongoClient, ObjectId } = require('mongodb');

const STATE_COLLECTION = 'rushsim_state';
const STATE_ID = 'state';

const connect = async (config) => {
  const client = new MongoClient(config.mongoUri, { maxPoolSize: 20, serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const resume = client.db(config.resumeDb);
  const intake = client.db(config.intakeDb);
  return { client, resume, intake };
};

const stateOf = async (db) => (await db.resume.collection(STATE_COLLECTION).findOne({ _id: STATE_ID })) || { _id: STATE_ID };

const setState = (db, fields) => db.resume.collection(STATE_COLLECTION).updateOne({ _id: STATE_ID }, { $set: fields }, { upsert: true });

const addToState = (db, field, values) =>
  db.resume.collection(STATE_COLLECTION).updateOne({ _id: STATE_ID }, { $addToSet: { [field]: { $each: [].concat(values) } } }, { upsert: true });

const oid = (id) => (id instanceof ObjectId ? id : new ObjectId(String(id)));

const isOid = (id) => ObjectId.isValid(String(id)) && String(id).length === 24;

module.exports = { connect, stateOf, setState, addToState, oid, isOid, ObjectId, STATE_COLLECTION };
