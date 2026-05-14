'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/carpetController');
const upload = require('../middleware/upload');
const { authorize, authorizeMinRole } = require('../middleware/auth');

router.get ('/',                    ctrl.listJobs);
router.get ('/:id',                 ctrl.getJob);
router.post('/',                    authorizeMinRole('SUPERVISOR'), upload.single('photo'), ctrl.createJob);
router.post('/batch',               authorizeMinRole('SUPERVISOR'), ctrl.createBatch);
router.post('/:id/payment',         authorizeMinRole('SUPERVISOR'), ctrl.recordPayment);
router.post('/:id/discount',        authorize('DIRECTOR','OPS_MANAGER'), ctrl.applyDiscount);

module.exports = router;
