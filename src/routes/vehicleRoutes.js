'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/vehicleController');
const carpetController = require('../controllers/carpetController');
const { authorize, authorizeMinRole } = require('../middleware/auth');

router.post('/lookup',                     ctrl.lookupVehicle);
router.post('/transactions',               authorizeMinRole('SUPERVISOR'), ctrl.createTransaction);
router.get ('/transactions',               ctrl.listTransactions);
router.get ('/transactions/:id',           ctrl.getTransaction);
router.post('/transactions/:id/payment',   authorizeMinRole('SUPERVISOR'), ctrl.recordPayment);
router.post('/transactions/:id/discount',  authorize('DIRECTOR','OPS_MANAGER'), ctrl.applyDiscount);
router.get ('/history/:reg',               ctrl.vehicleHistory);
// Get unpaid vehicle transactions (for M-Pesa matching)
router.get('/unpaid-vehicle-transactions', authorizeMinRole('SUPERVISOR'), ctrl.getUnpaidVehicleTransactions);
// Bulk match vehicle transactions with M-Pesa payment
router.post('/bulk-vehicle-match', authorizeMinRole('SUPERVISOR'), ctrl.bulkMatchVehicleTransactions);
// Update payment status (partial payment)
router.put('/vehicle-transactions/:id/payment', authorizeMinRole('SUPERVISOR'), ctrl.updatePaymentStatus);
// Reverse match (undo)
router.post('/reverse-match/:callback_id', authorize('DIRECTOR','OPS_MANAGER'), carpetController.reverseMatch);

module.exports = router;
