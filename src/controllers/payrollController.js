'use strict';
const { processPayrollDeductions } = require('./savingsController');
const { sequelize, PayrollRun, PayrollLine, TransactionAttendant, CarpetJobAttendant, Deduction, AttendantLedger, User, Branch } = require('../models');
const { recalcLedgerBalance, getAttendantCommissionSummary } = require('../services/commissionService');

/* ─────────────────────────────────────────────────────────
   CREATE PAYROLL RUN
───────────────────────────────────────────────────────── */
exports.createPayrollRun = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { branch_id, period_start, period_end } = req.body;
    if (!branch_id || !period_start || !period_end)
      throw Object.assign(new Error('branch_id, period_start, period_end required'), { status: 400 });

    // Prevent duplicate draft for same period
    const existing = await PayrollRun.findOne({
      where: { branch_id, period_start, period_end, status: ['DRAFT','APPROVED'] },
      transaction: t
    });
    if (existing) throw Object.assign(new Error('Payroll run already exists for this period'), { status: 409 });

    const attendants = await User.findAll({
      where: { branch_id, role: 'ATTENDANT', is_active: true },
      transaction: t
    });

    const run = await PayrollRun.create({
      branch_id, period_start, period_end,
      processed_by: req.user.id, status: 'DRAFT'
    }, { transaction: t });

    let totalCommissions = 0, totalDeductions = 0, totalNet = 0;

    for (const att of attendants) {
      // Carwash commissions (CLEARED = paid on transaction, ready for payroll)
      const [cwRow] = await sequelize.query(
        `SELECT COALESCE(SUM(ta.commission_amount), 0) AS total
         FROM transaction_attendants ta
         JOIN transaction_service_lines tsl ON ta.transaction_service_line_id = tsl.id
         JOIN vehicle_transactions vt ON tsl.transaction_id = vt.id
         WHERE ta.attendant_id = :attId AND ta.commission_status = 'CLEARED'
           AND DATE(vt.transaction_date) BETWEEN :start AND :end`,
        { replacements: { attId: att.id, start: period_start, end: period_end }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );

      // Carpet commissions (CLEARED)
      const [cpRow] = await sequelize.query(
        `SELECT COALESCE(SUM(cja.commission_amount), 0) AS total
         FROM carpet_job_attendants cja
         JOIN carpet_jobs cj ON cja.carpet_job_id = cj.id
         WHERE cja.attendant_id = :attId AND cja.commission_status = 'CLEARED'
           AND DATE(cj.job_date) BETWEEN :start AND :end`,
        { replacements: { attId: att.id, start: period_start, end: period_end }, type: sequelize.QueryTypes.SELECT, transaction: t }
      );

      const gross = parseFloat(cwRow.total) + parseFloat(cpRow.total);

      // Deductions
      const deductions = await Deduction.findAll({
        where: { attendant_id: att.id, is_cleared: false },
        transaction: t
      });

      let periodDed = 0;
      for (const ded of deductions) {
        let dedAmt = 0;
        if (ded.deduction_method === 'LUMP_SUM')    dedAmt = parseFloat(ded.remaining_amount);
        else if (ded.deduction_method === 'FIXED_DAILY') dedAmt = parseFloat(ded.deduction_value);
        else if (ded.deduction_method === 'PERCENTAGE')  dedAmt = gross * (parseFloat(ded.deduction_value) / 100);

        dedAmt = Math.min(dedAmt, parseFloat(ded.remaining_amount));
        periodDed += dedAmt;

        const newRemaining = parseFloat(ded.remaining_amount) - dedAmt;
        await ded.update({ remaining_amount: newRemaining, is_cleared: newRemaining <= 0 }, { transaction: t });
      }

      const net = Math.max(0, gross - periodDed);

      await PayrollLine.create({
        payroll_run_id:    run.id,
        attendant_id:      att.id,
        gross_commissions: gross,
        total_deductions:  periodDed,
        net_pay:           net
      }, { transaction: t });

      totalCommissions += gross;
      totalDeductions  += periodDed;
      totalNet         += net;
    }

    await run.update({
      total_commissions: totalCommissions,
      total_deductions:  totalDeductions,
      total_net_pay:     totalNet
    }, { transaction: t });

    await t.commit();

    const result = await PayrollRun.findByPk(run.id, {
      include: [
        Branch,
        { model: PayrollLine, include: [{ model: User, as: 'attendant', attributes: ['id','first_name','last_name','bank_account'] }] }
      ]
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) { await t.rollback(); next(err); }
};

/* ─────────────────────────────────────────────────────────
   APPROVE PAYROLL
───────────────────────────────────────────────────────── */
exports.approvePayroll = async (req, res, next) => {
  try {
    const run = await PayrollRun.findByPk(req.params.id);
    if (!run) return res.status(404).json({ success: false, message: 'Payroll run not found' });
    if (run.status !== 'DRAFT') return res.status(400).json({ success: false, message: 'Only DRAFT payrolls can be approved' });
    await run.update({ status: 'APPROVED' });
    res.json({ success: true, message: 'Payroll approved' });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   MARK PAID — creates ledger DEBIT entries + recalculates running balance
───────────────────────────────────────────────────────── */
exports.markPaid = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const run = await PayrollRun.findByPk(req.params.id, {
      include: [{ model: PayrollLine, include: [{ model: User, as: 'attendant' }] }],
      transaction: t
    });
    if (!run || run.status !== 'APPROVED')
      throw Object.assign(new Error('Payroll must be APPROVED before marking paid'), { status: 400 });

    for (const line of run.PayrollLines) {
      if (line.net_pay <= 0) continue;

      // Create a DEBIT ledger entry (money going out to attendant)
      await AttendantLedger.create({
        attendant_id:   line.attendant_id,
        entry_date:     new Date(),
        description:    `Payroll payout — ${run.period_start} to ${run.period_end}`,
        debit:          line.net_pay,
        credit:         0,
        balance:        0,  // recalculated below
        reference_type: 'PAYROLL',
        reference_id:   run.id
      }, { transaction: t });

      // Recalculate running ledger balance for this attendant
      await recalcLedgerBalance(line.attendant_id, t);

      // Auto-deduct savings from net pay
      try {
        await processPayrollDeductions(line.attendant_id, line.net_pay, run.id, t);
      } catch (savErr) {
        // Log but don't fail payroll if savings deduction fails
        require('../config/logger').warn('Savings deduction failed for attendant ' + line.attendant_id, { error: savErr.message });
      }

      // Mark commissions as PAID
      await TransactionAttendant.update(
        { commission_status: 'PAID' },
        { where: { attendant_id: line.attendant_id, commission_status: 'CLEARED' }, transaction: t }
      );
      await CarpetJobAttendant.update(
        { commission_status: 'PAID' },
        { where: { attendant_id: line.attendant_id, commission_status: 'CLEARED' }, transaction: t }
      );
    }

    await run.update({ status: 'PAID' }, { transaction: t });
    await t.commit();
    res.json({ success: true, message: 'Payroll marked as paid' });
  } catch (err) { await t.rollback(); next(err); }
};

/* ─────────────────────────────────────────────────────────
   LIST / GET
───────────────────────────────────────────────────────── */
exports.listRuns = async (req, res, next) => {
  try {
    const where = {};
    if (req.query.branch_id) where.branch_id = req.query.branch_id;
    if (req.query.status)    where.status = req.query.status;

    const runs = await PayrollRun.findAll({
      where,
      include: [Branch, { model: User, as: 'processor', attributes: ['id','first_name','last_name'] }],
      order: [['period_start','DESC']]
    });
    res.json({ success: true, data: runs });
  } catch (err) { next(err); }
};

exports.getRun = async (req, res, next) => {
  try {
    const run = await PayrollRun.findByPk(req.params.id, {
      include: [
        Branch,
        { model: User, as: 'processor', attributes: ['id','first_name','last_name'] },
        { model: PayrollLine, include: [{ model: User, as: 'attendant', attributes: ['id','first_name','last_name','phone','bank_account'] }] }
      ]
    });
    if (!run) return res.status(404).json({ success: false, message: 'Payroll run not found' });
    res.json({ success: true, data: run });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   DEDUCTIONS
───────────────────────────────────────────────────────── */
exports.createDeduction = async (req, res, next) => {
  try {
    const { attendant_id, deduction_type, description, total_amount, deduction_method, deduction_value } = req.body;
    if (!attendant_id || !description || !total_amount || !deduction_method)
      return res.status(400).json({ success: false, message: 'attendant_id, description, total_amount, deduction_method required' });

    const ded = await Deduction.create({
      attendant_id, deduction_type, description,
      total_amount, remaining_amount: total_amount,
      deduction_method, deduction_value: deduction_value || total_amount,
      created_by: req.user.id
    });
    res.status(201).json({ success: true, data: ded });
  } catch (err) { next(err); }
};

exports.listDeductions = async (req, res, next) => {
  try {
    const where = {};
    if (req.query.attendant_id) where.attendant_id = req.query.attendant_id;
    if (req.query.is_cleared !== undefined) where.is_cleared = req.query.is_cleared === 'true';

    const deductions = await Deduction.findAll({
      where,
      include: [{ model: User, as: 'attendant', attributes: ['id','first_name','last_name'] }],
      order: [['createdAt','DESC']]
    });
    res.json({ success: true, data: deductions });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   ATTENDANT LEDGER
───────────────────────────────────────────────────────── */
exports.getAttendantLedger = async (req, res, next) => {
  try {
    const { attendant_id } = req.params;
    if (req.user.role === 'ATTENDANT' && req.user.id !== parseInt(attendant_id))
      return res.status(403).json({ success: false, message: 'You can only view your own ledger' });

    const entries = await AttendantLedger.findAll({
      where: { attendant_id },
      order: [['entry_date','ASC'], ['id','ASC']]
    });

    // Commission summary
    const summary = await getAttendantCommissionSummary(attendant_id);

    res.json({ success: true, data: entries, summary });
  } catch (err) { next(err); }
};

exports.getAttendantSummary = async (req, res, next) => {
  try {
    const { attendant_id } = req.params;
    if (req.user.role === 'ATTENDANT' && req.user.id !== parseInt(attendant_id))
      return res.status(403).json({ success: false, message: 'Access denied' });

    const summary = await getAttendantCommissionSummary(attendant_id);
    const today = new Date().toISOString().split('T')[0];

    const [todayRows] = await sequelize.query(
      `SELECT COUNT(DISTINCT ta.transaction_service_line_id) AS services_today,
              COALESCE(SUM(ta.commission_amount), 0) AS commission_today
       FROM transaction_attendants ta
       JOIN transaction_service_lines tsl ON ta.transaction_service_line_id = tsl.id
       JOIN vehicle_transactions vt ON tsl.transaction_id = vt.id
       WHERE ta.attendant_id = :attId AND DATE(vt.transaction_date) = :today`,
      { replacements: { attId: attendant_id, today }, type: sequelize.QueryTypes.SELECT }
    );

    res.json({ success: true, data: { ...summary, ...todayRows } });
  } catch (err) { next(err); }
};
