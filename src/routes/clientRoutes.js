'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/clientController');
const { authorizeMinRole } = require('../middleware/auth');

router.get ('/',           ctrl.list);
router.get ('/:id',        ctrl.getOne);
router.post('/',           ctrl.create);
router.put ('/:id',        authorizeMinRole('SUPERVISOR'), ctrl.update);
router.post('/:id/loyalty', ctrl.enrollLoyalty);
router.get ('/:id/loyalty', ctrl.loyaltyStatus);

module.exports = router;
