const { handle } = require('../../controllers/alumniEditController');
const { intake } = require('../intake');
const { presentRegistration } = require('../present');

const LIST_MAX = 2000;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const listRegistrations = handle('Loading registrations', async (req, res) => {
  const registrations = await intake()
    .Registration.find({ seasonId: String(req.season._id) })
    .select('-checkinToken')
    .sort({ createdAt: -1 })
    .limit(LIST_MAX)
    .lean();
  res.status(200).json({ error: false, data: registrations.map(presentRegistration) });
});

const streamFrom = (bucket, fileId, res) =>
  new Promise((resolve, reject) => {
    let started = false;
    const download = bucket.openDownloadStream(fileId);
    download.once('data', () => {
      started = true;
      resolve(true);
    });
    download.on('error', (error) => {
      if (!started) return resolve(false);
      res.destroy(error);
      return reject(error);
    });
    download.once('end', () => resolve(true));
    res.on('close', () => download.destroy());
    download.pipe(res);
  });

const registrationPhoto = handle('Loading rushee photo', async (req, res) => {
  const photo = req.registration.photo;
  if (!photo?.fileId) return res.status(404).json({ error: true, message: 'No photo yet.' });
  res.set({
    'Content-Type': IMAGE_TYPES.includes(photo.contentType) ? photo.contentType : 'application/octet-stream',
    'Cache-Control': 'private, no-store',
  });
  if (!(await streamFrom(intake().photos(), photo.fileId, res)) && !res.headersSent) {
    res.removeHeader('Content-Type');
    res.status(404).json({ error: true, message: 'No photo yet.' });
  }
});

module.exports = { listRegistrations, registrationPhoto, streamFrom, IMAGE_TYPES };
