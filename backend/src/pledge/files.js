const crypto = require('crypto');
const path = require('path');
const mongoose = require('mongoose');
const multer = require('multer');
const { imageType } = require('../middleware/imageUpload');

const { GridFSBucket } = mongoose.mongo;

const BUCKET_NAME = 'pledgework';
const MAX_BYTES = 5 * 1024 * 1024;
const LIFETIME_SECONDS = 15 * 60;
const NAME_MAX = 120;
const EXTENSIONS = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg' };

const bucket = () => new GridFSBucket(mongoose.connection.db, { bucketName: BUCKET_NAME });

const isPdf = (buffer) => buffer.length > 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-';

const fileType = (buffer) => {
  if (!buffer?.length) return null;
  if (isPdf(buffer)) return 'application/pdf';
  const image = imageType(buffer);
  return image === 'image/png' || image === 'image/jpeg' ? image : null;
};

const cleanName = (name, type) => {
  const base = path
    .basename(String(name || 'file'))
    .replace(/\.[^.]*$/, '')
    .replace(/[^\p{L}\p{N} ._-]+/gu, '')
    .trim()
    .slice(0, NAME_MAX);
  return `${base || 'file'}${EXTENSIONS[type]}`;
};

const saveFile = (buffer, filename, contentType) =>
  new Promise((resolve, reject) => {
    const upload = bucket().openUploadStream(filename, { contentType, metadata: { contentType } });
    upload.on('finish', () => resolve({ fileId: upload.id, filename, contentType, size: buffer.length }));
    upload.on('error', reject);
    upload.end(buffer);
  });

const storeUpload = async (file) => {
  const type = fileType(file?.buffer);
  if (!type) return null;
  return saveFile(file.buffer, cleanName(file.originalname, type), type);
};

const deleteFile = async (fileId) => {
  const id = new mongoose.Types.ObjectId(String(fileId));
  try {
    await bucket().delete(id);
  } catch (error) {
    if (!String(error.message).includes('File not found')) throw error;
    await mongoose.connection.db.collection(`${BUCKET_NAME}.chunks`).deleteMany({ files_id: id });
  }
};

const discardFile = (fileId) => (fileId ? deleteFile(fileId).catch((error) => console.error('Could not remove pledge file:', error)) : null);

const readFile = (fileId) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    const download = bucket().openDownloadStream(new mongoose.Types.ObjectId(String(fileId)));
    download.on('data', (chunk) => chunks.push(chunk));
    download.on('end', () => resolve(Buffer.concat(chunks)));
    download.on('error', reject);
  });

const copyFile = async (file) => (file ? saveFile(await readFile(file.fileId), file.filename, file.contentType) : null);

let key;
const signingKey = () => {
  key ||= crypto.createHmac('sha256', process.env.JWT_SECRET).update('pledge-file').digest();
  return key;
};

const sign = (fileId, exp) => crypto.createHmac('sha256', signingKey()).update(`${fileId}.${exp}`).digest('base64url');

const fileUrl = (file) => {
  if (!file?.fileId) return null;
  const exp = Math.floor(Date.now() / 1000) + LIFETIME_SECONDS;
  return `/pledge-program/files/${file.fileId}?exp=${exp}&sig=${sign(String(file.fileId), exp)}`;
};

const presentFile = (file) => file && { filename: file.filename, contentType: file.contentType, size: file.size, url: fileUrl(file) };

const secondsLeft = (exp) => Number(exp) - Math.floor(Date.now() / 1000);

const validSignature = (fileId, exp, sig) => {
  if (!/^\d{1,12}$/.test(String(exp)) || typeof sig !== 'string' || secondsLeft(exp) <= 0) return false;
  const expected = Buffer.from(sign(fileId, Number(exp)));
  const given = Buffer.from(sig);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
};

const serveFile = async (req, res) => {
  const { fileId } = req.params;
  if (!mongoose.isObjectIdOrHexString(fileId)) return res.status(404).end();
  if (!validSignature(fileId, req.query.exp, req.query.sig)) return res.status(403).end();
  try {
    const id = new mongoose.Types.ObjectId(fileId);
    const meta = await mongoose.connection.db.collection(`${BUCKET_NAME}.files`).findOne({ _id: id });
    if (!meta) return res.status(404).end();
    const type = EXTENSIONS[meta.contentType] ? meta.contentType : 'application/octet-stream';
    res.set({
      'Content-Type': type,
      'Content-Length': String(meta.length),
      'Content-Disposition': `attachment; filename="${meta.filename.replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(meta.filename)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': `private, max-age=${secondsLeft(req.query.exp)}`,
    });
    const download = bucket().openDownloadStream(id);
    download.on('error', (error) => {
      console.error('Pledge file stream error:', error);
      if (res.headersSent) res.destroy(error);
      else res.status(404).end();
    });
    res.on('close', () => download.destroy());
    download.pipe(res);
  } catch (error) {
    console.error('Serving pledge file error:', error);
    if (!res.headersSent) res.status(500).end();
  }
};

const parse = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 8, fieldSize: 20000, parts: 10 },
}).single('file');

const fileUpload = (req, res, next) =>
  parse(req, res, (error) => {
    if (!error) return next();
    const message = error.code === 'LIMIT_FILE_SIZE' ? 'Files must be 5 MB or smaller.' : "Couldn't read that upload.";
    res.status(400).json({ error: true, message });
  });

module.exports = { BUCKET_NAME, MAX_BYTES, fileType, storeUpload, discardFile, copyFile, fileUrl, presentFile, serveFile, fileUpload, validSignature };
