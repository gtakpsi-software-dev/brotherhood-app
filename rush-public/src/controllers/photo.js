const { Registration } = require('../models');
const { PHOTO_TYPE, imageType, cleanPhoto, uploadPhoto, deletePhoto, streamPhoto } = require('../utils/photos');
const { requireOpenSeason } = require('../utils/season');
const { registrationView } = require('../utils/view');
const { findMine } = require('./me');
const { fail } = require('../utils/http');

const NOT_REGISTERED = "You haven't registered yet.";

const putPhoto = async (req, res) => {
  const season = await requireOpenSeason();
  const filter = { seasonId: season.seasonId, email: req.rushee.email };
  if (!(await Registration.exists(filter))) fail(404, NOT_REGISTERED);
  if (!req.file?.buffer?.length) fail(400, 'Choose a photo to upload.');
  if (!imageType(req.file.buffer)) fail(400, 'Photos must be JPEG, PNG or WebP.');
  const photo = await cleanPhoto(req.file.buffer);
  if (!photo) fail(400, "We couldn't read that photo. Try another one.");

  const fileId = await uploadPhoto(photo, PHOTO_TYPE);
  const previous = await Registration.findOneAndUpdate(
    filter,
    { $set: { photo: { fileId, contentType: PHOTO_TYPE, updatedAt: new Date() } } },
    { new: false, lean: true }
  );
  if (!previous) {
    await deletePhoto(fileId);
    fail(404, NOT_REGISTERED);
  }
  if (previous.photo?.fileId) await deletePhoto(previous.photo.fileId);
  const registration = await Registration.findById(previous._id).lean();
  res.json({ registration: registrationView(registration, season) });
};

const getPhoto = async (req, res) => {
  const registration = await findMine(req.rushee.email);
  if (!registration?.photo?.fileId) fail(404, "You haven't added a photo yet.");
  res.set({
    'Content-Type': registration.photo.contentType,
    'Cache-Control': 'private, no-store',
    'Content-Disposition': 'inline',
  });
  await streamPhoto(registration.photo.fileId, res);
};

module.exports = { putPhoto, getPhoto };
