'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/reportController');
const { authorizeMinRole } = require('../middleware/auth');

router.get('/daily',              ctrl.dailySummary);
router.get('/attendants',         authorizeMinRole('SUPERVISOR'), ctrl.attendantPerformance);
router.get('/cash-reconciliation',authorizeMinRole('SUPERVISOR'), ctrl.cashReconciliation);
router.get('/vehicle-balances',   authorizeMinRole('SUPERVISOR'), ctrl.vehicleBalances);
router.get('/commissions',        authorizeMinRole('PAYROLL_ADMIN'), ctrl.commissionReport);
router.get('/stock-usage',        authorizeMinRole('SUPERVISOR'), ctrl.stockUsageReport);
router.get('/petty-cash',         authorizeMinRole('SUPERVISOR'), ctrl.pettyCashReport);

module.exports = router;
