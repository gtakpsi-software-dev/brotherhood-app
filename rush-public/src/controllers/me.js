const { Registration } = require('../models');
const { newCheckinToken } = require('../utils/codes');
const { deletePhoto } = require('../utils/photos');
const { loadSeason, requireOpenSeason, requireRegistrationWindow } = require('../utils/season');
const { createProfileSchema, updateProfileSchema, parse } = require('../utils/validation');
const { registrationView } = require('../utils/view');
const { fail } = require('../utils/http');

const DUPLICATE_KEY = 11000;
const TOKEN_ATTEMPTS = 3;

const loadMine = async (email) => {
  const season = await loadSeason();
  if (!season?.seasonId) return { season, registration: null };
  return { season, registration: await Registration.findOne({ seasonId: season.seasonId, email }).lean() };
};

const findMine = async (email) => (await loadMine(email)).registration;

const isDuplicate = (error, field) => error.code === DUPLICATE_KEY && Boolean(error.keyPattern?.[field]);

const createMeController = ({ config }) => {
  const getMe = async (req, res) => {
    const { season, registration } = await loadMine(req.rushee.email);
    res.json({ email: req.rushee.email, registration: registrationView(registration, season) });
  };

  const insert = async (season, email, profile) => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const doc = await Registration.create({ ...profile, seasonId: season.seasonId, email, checkinToken: newCheckinToken() });
        return doc.toObject();
      } catch (error) {
        if (isDuplicate(error, 'email')) fail(409, "You've already registered. Edit your details instead.");
        if (!isDuplicate(error, 'checkinToken') || attempt >= TOKEN_ATTEMPTS) throw error;
      }
    }
  };

  const createMe = async (req, res) => {
    const season = await requireRegistrationWindow();
    const profile = parse(createProfileSchema(season.form), req.body);
    const { email } = req.rushee;
    if (await Registration.exists({ seasonId: season.seasonId, email })) {
      fail(409, "You've already registered. Edit your details instead.");
    }
    if ((await Registration.countDocuments({ seasonId: season.seasonId })) >= config.seasonCap) {
      fail(403, 'Registration is full. Reach out to the chapter if you still want to rush.');
    }
    const registration = await insert(season, email, profile);
    res.status(201).json({ registration: registrationView(registration, season) });
  };

  const updateMe = async (req, res) => {
    const season = await requireRegistrationWindow();
    const changes = parse(updateProfileSchema(season.form), req.body);
    const filter = { seasonId: season.seasonId, email: req.rushee.email };
    const registration = Object.keys(changes).length
      ? await Registration.findOneAndUpdate(filter, { $set: changes }, { new: true, lean: true })
      : await Registration.findOne(filter).lean();
    if (!registration) fail(404, "You haven't registered yet.");
    res.json({ registration: registrationView(registration, season) });
  };

  const deleteMe = async (req, res) => {
    const season = await requireOpenSeason();
    const registration = await Registration.findOneAndDelete({ seasonId: season.seasonId, email: req.rushee.email }).lean();
    if (registration?.photo?.fileId) await deletePhoto(registration.photo.fileId);
    res.json({ ok: true });
  };

  return { getMe, createMe, updateMe, deleteMe };
};

module.exports = { createMeController, findMine };
