const express = require('express');
const { createAuth } = require('../middleware/auth');
const { createLimiters } = require('../middleware/limits');
const { photoUpload } = require('../middleware/upload');
const { createAuthController } = require('../controllers/auth');
const { createMeController } = require('../controllers/me');
const { createSeasonController } = require('../controllers/season');
const photo = require('../controllers/photo');
const pis = require('../controllers/pis');
const { wrap } = require('../utils/http');

const createRoutes = (ctx) => {
  const router = express.Router();
  const limit = createLimiters();
  const auth = [createAuth(ctx.tokens), limit.anyRushee];
  const authController = createAuthController(ctx);
  const me = createMeController(ctx);
  const season = createSeasonController(ctx);

  router.get('/season', limit.season, wrap(season.getSeason));
  router.post('/auth/code', limit.code, wrap(authController.requestCode));
  router.post('/auth/verify', limit.verify, wrap(authController.verify));

  router.get('/me', auth, limit.readMe, wrap(me.getMe));
  router.post('/me', auth, limit.createMe, wrap(me.createMe));
  router.patch('/me', auth, limit.updateMe, wrap(me.updateMe));
  router.delete('/me', auth, limit.deleteMe, wrap(me.deleteMe));

  router.put('/me/photo', auth, limit.uploadPhoto, photoUpload, wrap(photo.putPhoto));
  router.get('/me/photo', auth, limit.readPhoto, wrap(photo.getPhoto));

  router.get('/pis/slots', auth, limit.slots, wrap(pis.getSlots));
  router.put('/me/pis/availability', auth, limit.availability, wrap(pis.putAvailability));

  return router;
};

module.exports = { createRoutes };
