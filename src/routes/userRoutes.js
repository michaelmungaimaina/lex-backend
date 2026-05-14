'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/userController');
const { authorize, authorizeMinRole } = require('../middleware/auth');

router.get   ('/',                   authorizeMinRole('SUPERVISOR'), ctrl.list);
router.get   ('/:id',                authorizeMinRole('SUPERVISOR'), ctrl.getOne);
router.post  ('/',                   authorize('DIRECTOR','OPS_MANAGER'), ctrl.create);
router.put   ('/:id',                authorize('DIRECTOR','OPS_MANAGER'), ctrl.update);
router.post  ('/:id/reset-password', authorize('DIRECTOR','OPS_MANAGER'), ctrl.resetPassword);
router.delete('/:id',                authorize('DIRECTOR'),          ctrl.deactivate);

module.exports = router;
