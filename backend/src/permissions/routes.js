const express = require('express');
const { authenticate, isOwner } = require('../middleware/auth');
const { editLimiter, lookupLimiter } = require('../middleware/rateLimit');
const permissions = require('./controller');

const router = express.Router();

router.use(authenticate);
router.get('/me', permissions.me);

router.use(isOwner);
router.get('/registry', permissions.registry);
router.get('/groups', permissions.listGroups);
router.post('/groups', editLimiter, permissions.createGroup);
router.post('/groups/suggested', editLimiter, permissions.createSuggested);
router.put('/groups/:id', editLimiter, permissions.updateGroup);
router.delete('/groups/:id', editLimiter, permissions.deleteGroup);
router.put('/users/:id/role', editLimiter, permissions.setRole);
router.get('/preview/:userId', lookupLimiter, permissions.preview);
router.get('/audit', lookupLimiter, permissions.listAudit);

module.exports = router;
