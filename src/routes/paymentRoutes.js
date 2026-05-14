'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/paymentController');
const { authenticate, authorize, authorizeMinRole } = require('../middleware/auth');

// M-Pesa callbacks — public (Safaricom hits these directly, no auth)
router.post('/mpesa/callback/carwash', ctrl.carwashCallback);
router.post('/mpesa/callback/carpet',  ctrl.carpetCallback);

// Authenticated routes
router.post('/mpesa/stk',           authenticate, ctrl.initiateSTK);
router.get ('/mpesa/unmatched',     authenticate, ctrl.unmatchedCallbacks);
router.post('/mpesa/manual-match',  authenticate, authorizeMinRole('SUPERVISOR'), ctrl.manualMatch);

// Cash deposits
router.post('/deposits',            authenticate, authorizeMinRole('SUPERVISOR'), ctrl.createDeposit);
router.get ('/deposits',            authenticate, ctrl.listDeposits);

module.exports = router;
