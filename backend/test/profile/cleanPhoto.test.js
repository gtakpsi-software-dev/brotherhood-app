const { test } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { cleanPhoto } = require('../../src/utils/cleanPhoto');

const picture = (width, height) => sharp({ create: { width, height, channels: 3, background: '#2f6fb3' } });

test('profile photos lose location and camera details, sit upright and stay a sensible size', async () => {
  const tagged = await picture(1600, 1200).withExif({ IFD0: { Make: 'SecretPhone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '33/1 46/1 32/1' } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const clean = await cleanPhoto(tagged);
  const { format, exif, orientation, width, height } = await sharp(clean).metadata();
  assert.deepEqual([format, exif, orientation, width, height], ['jpeg', undefined, undefined, 900, 1200]);
  assert.ok(!clean.includes('SecretPhone'));
});

test('broken files and huge dimensions are refused', async () => {
  assert.equal(await cleanPhoto(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])), null);
  assert.equal(await cleanPhoto(await picture(7000, 7000).png().toBuffer()), null);
});
