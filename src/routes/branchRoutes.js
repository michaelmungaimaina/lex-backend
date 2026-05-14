'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/branchController');
const { authorize } = require('../middleware/auth');

router.get ('/',              ctrl.list);
router.get ('/:id',           ctrl.getOne);
router.post('/',              authorize('DIRECTOR'), ctrl.create);
router.put ('/:id',           authorize('DIRECTOR'), ctrl.update);
router.put ('/:id/mpesa',     authorize('DIRECTOR','OPS_MANAGER'), ctrl.updateMpesa);
router.delete('/:id',         authorize('DIRECTOR'), ctrl.deactivate);

module.exports = router;
