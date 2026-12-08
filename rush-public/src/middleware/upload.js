const multer = require('multer');
const { MAX_PHOTO_BYTES } = require('../utils/photos');

const MESSAGES = {
  LIMIT_FILE_SIZE: 'Photos must be 400 KB or smaller.',
  LIMIT_UNEXPECTED_FILE: 'Send one photo in the "photo" field.',
};

const parse = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 0, headerPairs: 20 },
}).single('photo');

const photoUpload = (req, res, next) =>
  parse(req, res, (error) => {
    if (!error) return next();
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    res.status(status).json({ error: true, message: MESSAGES[error.code] || "We couldn't read that upload." });
  });

module.exports = { photoUpload };
