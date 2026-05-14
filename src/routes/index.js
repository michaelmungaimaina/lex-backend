'use strict';
const express = require('express');
const router  = express.Router();
const { authenticate } = require('../middleware/auth');

router.use('/auth',     require('./authRoutes'));
router.use('/branches', authenticate, require('./branchRoutes'));
router.use('/users',    authenticate, require('./userRoutes'));
router.use('/services', authenticate, require('./serviceRoutes'));
router.use('/clients',  authenticate, require('./clientRoutes'));
router.use('/vehicles', authenticate, require('./vehicleRoutes'));
router.use('/carpet',   authenticate, require('./carpetRoutes'));
router.use('/payments', require('./paymentRoutes'));           // callbacks are public
router.use('/payroll',  authenticate, require('./payrollRoutes'));
router.use('/reports',  authenticate, require('./reportRoutes'));
router.use('/sync',     authenticate, require('./syncRoutes'));
router.use('/stock',    authenticate, require('./stockRoutes'));
router.use('/savings',  authenticate, require('./savingsRoutes'));

module.exports = router;
