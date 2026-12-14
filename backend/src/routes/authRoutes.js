const express = require('express');
const { startSignup, finishSignup, startReset, finishReset, login, logout, getCurrentUser } = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { authLimiter, accountLimiter } = require('../middleware/rateLimit');
const { requireFeature } = require('../utils/features');

const signupsOn = requireFeature('signups', 'New sign-ups are paused right now. Ask a chapter officer.');

const router = express.Router();

router.post('/register/start', authLimiter, accountLimiter, signupsOn, startSignup);
router.post('/register/finish', authLimiter, accountLimiter, signupsOn, finishSignup);
router.post('/password/start', authLimiter, accountLimiter, startReset);
router.post('/password/finish', authLimiter, accountLimiter, finishReset);
router.post('/login', authLimiter, accountLimiter, login);
router.post('/logout', authenticate, logout);
router.get('/me', authenticate, getCurrentUser);

module.exports = router;
