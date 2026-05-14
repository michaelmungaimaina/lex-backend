'use strict';
const router = require('express').Router();
const ctrl   = require('../controllers/payrollController');
const { authorize, authorizeMinRole } = require('../middleware/auth');

router.get ('/runs',                             ctrl.listRuns);
router.post('/runs',                             authorize('DIRECTOR','OPS_MANAGER','PAYROLL_ADMIN'), ctrl.createPayrollRun);
router.get ('/runs/:id',                         ctrl.getRun);
router.post('/runs/:id/approve',                 authorize('DIRECTOR','OPS_MANAGER'), ctrl.approvePayroll);
router.post('/runs/:id/pay',                     authorize('DIRECTOR','OPS_MANAGER'), ctrl.markPaid);
router.post('/deductions',                       authorize('DIRECTOR','OPS_MANAGER','PAYROLL_ADMIN'), ctrl.createDeduction);
router.get ('/deductions',                       authorizeMinRole('PAYROLL_ADMIN'), ctrl.listDeductions);
router.get ('/ledger/:attendant_id',             ctrl.getAttendantLedger);
router.get ('/summary/:attendant_id',            ctrl.getAttendantSummary);

module.exports = router;
