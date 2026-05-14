'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/savingsController');
const { authorize, authorizeMinRole } = require('../middleware/auth');

// ── Accounts ──────────────────────────────────────────────────────────────
// List all accounts (attendants see only their own via controller logic)
router.get  ('/accounts',               ctrl.listAccounts);

// Get single account with its transactions
router.get  ('/accounts/:id',           ctrl.getAccount);

// Create savings account (supervisor / admin)
router.post ('/accounts',               authorizeMinRole('SUPERVISOR'), ctrl.createAccount);

// Update account settings
router.put  ('/accounts/:id',           authorizeMinRole('SUPERVISOR'), ctrl.updateAccount);

// Close/delete account (only if balance = 0)
router.delete('/accounts/:id',          authorize('DIRECTOR','OPS_MANAGER'), ctrl.closeAccount);

// ── Transactions ──────────────────────────────────────────────────────────
// Full transaction history for one account (statement source)
router.get  ('/accounts/:id/transactions',  ctrl.getTransactions);

// Manual deposit into account
router.post ('/accounts/:id/deposit',       authorizeMinRole('SUPERVISOR'), ctrl.deposit);

// Withdrawal from account
router.post ('/accounts/:id/withdraw',      authorizeMinRole('SUPERVISOR'), ctrl.withdraw);

// Admin adjustment (correction)
router.post ('/accounts/:id/adjust',        authorize('DIRECTOR','OPS_MANAGER','PAYROLL_ADMIN'), ctrl.adjust);

// ── Reports ───────────────────────────────────────────────────────────────
// Branch-level savings summary
router.get  ('/summary',                authorizeMinRole('SUPERVISOR'), ctrl.branchSummary);

// Full statement for one attendant (all accounts combined)
router.get  ('/statement/:attendant_id', ctrl.attendantStatement);

module.exports = router;
