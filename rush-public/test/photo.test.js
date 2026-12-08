const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

describe('photo', () => {
  let t;
  let token;
  let n = 0;

  before(async () => {
    await h.startDb();
    t = h.createHarness();
  });
  after(async () => {
    await t.close();
    await h.stopDb();
  });
  beforeEach(async () => {
    await h.clearDb();
    await h.seedSeason();
    n += 1;
    token = await t.register(`photo${n}@example.edu`);
  });

  const upload = (buffer, { name = 'photo.jpg', type = 'image/jpeg', field = 'photo', as = token } = {}) =>
    t.as(as).put('/v1/me/photo').attach(field, buffer, { filename: name, contentType: type });

  it('stores JPEG, PNG and WebP by magic bytes and replaces the old file', async () => {
    for (const [buffer, type] of [[h.JPEG, 'image/jpeg'], [h.PNG, 'image/png'], [h.WEBP, 'image/webp']]) {
      const res = await upload(buffer, { type: 'application/octet-stream', name: 'x.bin' }).expect(200);
      assert.equal(res.body.registration.hasPhoto, true);
      assert.equal(res.body.registration.photo.contentType, type);
      assert.ok(!('fileId' in res.body.registration.photo));
      const files = await h.photoFiles();
      assert.equal(files.length, 1);
    }
    const stored = await h.models.Registration.findOne({ email: `photo${n}@example.edu` }).lean();
    const [file] = await h.photoFiles();
    assert.equal(String(stored.photo.fileId), String(file._id));
    const body = JSON.stringify((await t.as(token).get('/v1/me').expect(200)).body);
    assert.ok(!body.includes(String(file._id)));
  });

  it('serves the photo bytes privately', async () => {
    await upload(h.PNG).expect(200);
    const res = await t.as(token).get('/v1/me/photo').buffer(true).parse((r, cb) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    assert.equal(res.headers['content-type'], 'image/png');
    assert.equal(res.headers['cache-control'], 'private, no-store');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.ok(res.body.equals(h.PNG));
  });

  it('returns 404 when there is no photo', async () => {
    await t.as(token).get('/v1/me/photo').expect(404);
  });

  it('rejects files that are not images regardless of declared type', async () => {
    const fakes = [
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      Buffer.from('%PDF-1.4 not an image'),
      Buffer.from('GIF89a........'),
      Buffer.from([0xff, 0xd8]),
    ];
    for (const fake of fakes) await upload(fake, { type: 'image/jpeg' }).expect(400);
    assert.equal((await h.photoFiles()).length, 0);
  });

  it('rejects photos over 400 KB', async () => {
    const big = Buffer.concat([h.JPEG.subarray(0, 4), Buffer.alloc(400 * 1024 - 3)]);
    const res = await upload(big).expect(413);
    assert.equal(res.body.error, true);
    const edge = Buffer.concat([h.JPEG.subarray(0, 4), Buffer.alloc(400 * 1024 - 4)]);
    await upload(edge).expect(200);
  });

  it('rejects missing files, wrong field names and extra fields', async () => {
    await t.as(token).put('/v1/me/photo').expect(400);
    await upload(h.JPEG, { field: 'avatar' }).expect(400);
    await t.as(token).put('/v1/me/photo').field('email', 'other@example.edu').attach('photo', h.JPEG, 'a.jpg').expect(400);
    assert.equal((await h.photoFiles()).length, 0);
  });

  it('requires a registration and an open season', async () => {
    const stranger = await t.signIn('nophoto@example.edu');
    await upload(h.JPEG, { as: stranger }).expect(404);
    await h.setSeason({ status: 'closed' });
    await upload(h.JPEG).expect(403);
    assert.equal((await h.photoFiles()).length, 0);
  });
});
