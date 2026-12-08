const { RateCounter } = require('../models');

const DUPLICATE_KEY = 11000;

const increment = (key, windowMs) => {
  const now = new Date();
  const live = { $gt: ['$expiresAt', now] };
  return RateCounter.findOneAndUpdate(
    { key },
    [
      {
        $set: {
          count: { $cond: [live, { $add: ['$count', 1] }, 1] },
          expiresAt: { $cond: [live, '$expiresAt', new Date(now.getTime() + windowMs)] },
        },
      },
    ],
    { upsert: true, new: true, lean: true }
  );
};

const hit = async (key, windowMs) => {
  try {
    return (await increment(key, windowMs)).count;
  } catch (error) {
    if (error.code !== DUPLICATE_KEY) throw error;
    return (await increment(key, windowMs)).count;
  }
};

module.exports = { hit };
