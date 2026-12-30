const mongoose = require('mongoose');
const sharp = require('sharp');

const BUCKET_NAME = 'rushphotos';
const MAX_PHOTO_BYTES = 400 * 1024;
const MAX_PIXELS = 16 * 1000 * 1000;
const MAX_SIDE = 1000;
const PHOTO_TYPE = 'image/jpeg';
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const SIGNATURES = [
  { type: 'image/jpeg', test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: 'image/png', test: (b) => b.length > 8 && b.subarray(0, 8).equals(PNG_MAGIC) },
  { type: 'image/webp', test: (b) => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
];

const imageType = (buffer) => SIGNATURES.find(({ test }) => test(buffer))?.type || null;

const cleanPhoto = (buffer) =>
  sharp(buffer, { autoOrient: true, limitInputPixels: MAX_PIXELS })
    .resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toBuffer()
    .catch(() => null);

const getBucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET_NAME });

const uploadPhoto = (buffer, contentType) =>
  new Promise((resolve, reject) => {
    const stream = getBucket().openUploadStream('photo', { metadata: { contentType } });
    stream.on('finish', () => resolve(stream.id));
    stream.on('error', reject);
    stream.end(buffer);
  });

const deletePhoto = async (fileId) => {
  if (!fileId) return;
  try {
    await getBucket().delete(fileId);
  } catch (error) {
    if (!String(error.message).includes('File not found')) throw error;
    await mongoose.connection.db.collection(`${BUCKET_NAME}.chunks`).deleteMany({ files_id: fileId });
  }
};

const streamPhoto = (fileId, res) =>
  new Promise((resolve) => {
    const stream = getBucket().openDownloadStream(fileId);
    stream.on('error', (error) => {
      stream.unpipe(res);
      if (res.headersSent) {
        console.error('Photo stream error:', error.message);
        res.destroy();
      } else {
        res.removeHeader('Content-Type');
        res.status(404).json({ error: true, message: "We couldn't find your photo." });
      }
      resolve();
    });
    stream.on('end', resolve);
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });

module.exports = { BUCKET_NAME, MAX_PHOTO_BYTES, PHOTO_TYPE, imageType, cleanPhoto, uploadPhoto, deletePhoto, streamPhoto };
