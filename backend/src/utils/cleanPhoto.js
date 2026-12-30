const sharp = require('sharp');

const MAX_PIXELS = 25 * 1000 * 1000;
const MAX_SIDE = 1200;
const PHOTO_TYPE = 'image/jpeg';

const cleanPhoto = (buffer) =>
  sharp(buffer, { autoOrient: true, limitInputPixels: MAX_PIXELS })
    .resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toBuffer()
    .catch(() => null);

module.exports = { PHOTO_TYPE, cleanPhoto };
