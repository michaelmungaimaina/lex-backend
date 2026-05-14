'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/serviceController');
const { authorize, authorizeMinRole } = require('../middleware/auth');

router.get ('/',                           ctrl.list);
router.get ('/vehicle-models',             ctrl.listVehicleModels);
router.get ('/:id',                        ctrl.getOne);
router.post('/',                           authorize('DIRECTOR','OPS_MANAGER'), ctrl.create);
router.put ('/:id',                        authorize('DIRECTOR','OPS_MANAGER'), ctrl.update);
router.post('/:id/pricing',                authorize('DIRECTOR','OPS_MANAGER'), ctrl.upsertPricing);
router.delete('/:id/pricing/:modelId',     authorize('DIRECTOR','OPS_MANAGER'), ctrl.deletePricing);
router.post('/vehicle-models',             authorize('DIRECTOR','OPS_MANAGER'), ctrl.createVehicleModel);

module.exports = router;
