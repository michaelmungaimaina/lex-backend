'use strict';
const { sequelize, MpesaCallback, VehicleTransaction, CarpetJob, Vehicle, Client, Payment, Branch, User, CashDeposit } = require('../models');
const mpesaService = require('../services/mpesaService');
const { clearCommissionsForTransaction } = require('../services/commissionService');
const { clearCommissionsForCarpetJob   } = require('../services/commissionService');
const logger = require('../config/logger');

/* ─────────────────────────────────────────────────────────
   STK PUSH INITIATION
───────────────────────────────────────────────────────── */
exports.initiateSTK = async (req, res, next) => {
  try {
    const { branch_id, service_type, phone, amount, account_ref, description } = req.body;
    if (!phone || !amount || !service_type)
      return res.status(400).json({ success: false, message: 'phone, amount, service_type required' });

    // Load branch for credentials
    const branch = branch_id ? await Branch.findByPk(branch_id) : null;
    const result = await mpesaService.initiateSTKPush({
      branchId:    branch_id || req.user.branch_id,
      serviceType: service_type.toUpperCase(),
      phone, amount,
      accountRef:  account_ref,
      description,
      branchRow:   branch
    });
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   M-PESA CALLBACK — CARWASH
───────────────────────────────────────────────────────── */
exports.carwashCallback = async (req, res) => {
  // Always respond 200 immediately to Safaricom
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });

  try {
    const stkCallback = req.body?.Body?.stkCallback;
    if (!stkCallback) return;
    if (stkCallback.ResultCode !== 0) {
      logger.warn('Carwash STK failed', { code: stkCallback.ResultCode, desc: stkCallback.ResultDesc });
      return;
    }

    const items   = stkCallback.CallbackMetadata?.Item || [];
    const get     = (n) => items.find(i => i.Name === n)?.Value;
    const receipt = get('MpesaReceiptNumber');
    const amount  = get('Amount');
    const phone   = get('PhoneNumber');
    const account = stkCallback.AccountReference || '';

    // Deduplicate
    const existing = await MpesaCallback.findOne({ where: { mpesa_receipt_number: receipt } });
    if (existing) return;

    const callback = await MpesaCallback.create({
      mpesa_receipt_number: receipt,
      transaction_date:     String(get('TransactionDate')),
      phone_number:         String(phone),
      amount,
      account_reference:    account,
      transaction_type:     'CARWASH',
      raw_payload:          req.body
    });

    // Auto-match by registration number
    const regClean = account.toUpperCase().replace(/\s+/g, '');
    const vehicle  = await Vehicle.findOne({ where: { registration_number: regClean } });

    if (vehicle) {
      const txn = await VehicleTransaction.findOne({
        where: { vehicle_id: vehicle.id, payment_status: ['UNPAID','PARTIAL'] },
        order: [['transaction_date','DESC']]
      });
      if (txn) {
        const newPaid = parseFloat(txn.amount_paid) + parseFloat(amount);
        const newBal  = parseFloat(txn.total_amount) - parseFloat(txn.discount_amount||0) - newPaid;
        const status  = newBal <= 0 ? 'PAID' : 'PARTIAL';

        const t = await sequelize.transaction();
        try {
          await txn.update({ amount_paid: newPaid, balance: Math.max(0, newBal), payment_status: status }, { transaction: t });
          await Payment.create({
            transaction_id: txn.id, branch_id: txn.branch_id, payment_method: 'MPESA',
            amount, mpesa_reference: receipt, mpesa_phone: String(phone), mpesa_account: regClean,
            received_by: 1, payment_date: new Date(), is_reconciled: true
          }, { transaction: t });
          await callback.update({ matched_transaction_id: txn.id, is_matched: true, branch_id: txn.branch_id }, { transaction: t });
          if (status === 'PAID') await clearCommissionsForTransaction(txn.id, t);
          await t.commit();
          logger.info('Carwash callback auto-matched', { receipt, reg: regClean, txnId: txn.id });
        } catch (err) { await t.rollback(); logger.error('Carwash callback match error', err); }
      }
    }
  } catch (err) {
    logger.error('Carwash callback processing error', err);
  }
};

/* ─────────────────────────────────────────────────────────
   M-PESA CALLBACK — CARPET
───────────────────────────────────────────────────────── */
exports.carpetCallback = async (req, res) => {
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });

  try {
    const stkCallback = req.body?.Body?.stkCallback;
    if (!stkCallback || stkCallback.ResultCode !== 0) return;

    const items   = stkCallback.CallbackMetadata?.Item || [];
    const get     = (n) => items.find(i => i.Name === n)?.Value;
    const receipt = get('MpesaReceiptNumber');
    const amount  = get('Amount');
    const phone   = get('PhoneNumber');
    const account = stkCallback.AccountReference || '';

    const existing = await MpesaCallback.findOne({ where: { mpesa_receipt_number: receipt } });
    if (existing) return;

    const callback = await MpesaCallback.create({
      mpesa_receipt_number: receipt,
      phone_number: String(phone), amount,
      account_reference: account, transaction_type: 'CARPET', raw_payload: req.body
    });

    // Auto-match by client name (partial)
    const client = await Client.findOne({
      where: sequelize.where(
        sequelize.fn('LOWER', sequelize.col('name')),
        { [require('sequelize').Op.like]: `%${account.toLowerCase()}%` }
      )
    });

    if (client) {
      const job = await CarpetJob.findOne({
        where: { client_id: client.id, payment_status: ['UNPAID','PARTIAL'] },
        order: [['job_date','DESC']]
      });
      if (job) {
        const newPaid = parseFloat(job.amount_paid) + parseFloat(amount);
        const newBal  = parseFloat(job.total_amount) - parseFloat(job.discount_amount||0) - newPaid;
        const status  = newBal <= 0 ? 'PAID' : 'PARTIAL';

        const t = await sequelize.transaction();
        try {
          await job.update({ amount_paid: newPaid, balance: Math.max(0, newBal), payment_status: status }, { transaction: t });
          await Payment.create({
            carpet_job_id: job.id, branch_id: job.branch_id, payment_method: 'MPESA',
            amount, mpesa_reference: receipt, mpesa_phone: String(phone), mpesa_account: account,
            received_by: 1, payment_date: new Date(), is_reconciled: true
          }, { transaction: t });
          await callback.update({ matched_carpet_job_id: job.id, is_matched: true, branch_id: job.branch_id }, { transaction: t });
          if (status === 'PAID') await clearCommissionsForCarpetJob(job.id, t);
          await t.commit();
          logger.info('Carpet callback auto-matched', { receipt, clientId: client.id, jobId: job.id });
        } catch (err) { await t.rollback(); logger.error('Carpet callback match error', err); }
      }
    }
  } catch (err) {
    logger.error('Carpet callback processing error', err);
  }
};

/* ─────────────────────────────────────────────────────────
   UNMATCHED CALLBACKS
───────────────────────────────────────────────────────── */
exports.unmatchedCallbacks = async (req, res, next) => {
  try {
    const where = { is_matched: false };
    if (req.query.type) where.transaction_type = req.query.type.toUpperCase();
    if (req.query.branch_id) where.branch_id = req.query.branch_id;

    const callbacks = await MpesaCallback.findAll({
      where, order: [['createdAt','DESC']], limit: 100
    });
    res.json({ success: true, data: callbacks, total: callbacks.length });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   MANUAL MATCH
───────────────────────────────────────────────────────── */
exports.manualMatch = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { callback_id, transaction_id, carpet_job_id } = req.body;
    const cb = await MpesaCallback.findByPk(callback_id, { transaction: t });
    if (!cb) throw Object.assign(new Error('Callback not found'), { status: 404 });
    if (cb.is_matched) throw Object.assign(new Error('Already matched'), { status: 400 });

    await cb.update({
      matched_transaction_id: transaction_id || null,
      matched_carpet_job_id:  carpet_job_id  || null,
      is_matched:             true
    }, { transaction: t });

    // Apply the payment to the transaction/job
    if (transaction_id) {
      const txn = await VehicleTransaction.findByPk(transaction_id, { transaction: t });
      if (txn) {
        await Payment.create({
          transaction_id, branch_id: txn.branch_id, payment_method: 'MPESA',
          amount: cb.amount, mpesa_reference: cb.mpesa_receipt_number,
          mpesa_phone: cb.phone_number, received_by: req.user.id,
          payment_date: new Date(), is_reconciled: true
        }, { transaction: t });
        const newPaid = parseFloat(txn.amount_paid) + parseFloat(cb.amount);
        const newBal  = parseFloat(txn.total_amount) - newPaid;
        const status  = newBal <= 0 ? 'PAID' : 'PARTIAL';
        await txn.update({ amount_paid: newPaid, balance: Math.max(0, newBal), payment_status: status }, { transaction: t });
        if (status === 'PAID') await clearCommissionsForTransaction(transaction_id, t);
      }
    }

    if (carpet_job_id) {
      const job = await CarpetJob.findByPk(carpet_job_id, { transaction: t });
      if (job) {
        await Payment.create({
          carpet_job_id, branch_id: job.branch_id, payment_method: 'MPESA',
          amount: cb.amount, mpesa_reference: cb.mpesa_receipt_number,
          mpesa_phone: cb.phone_number, received_by: req.user.id,
          payment_date: new Date(), is_reconciled: true
        }, { transaction: t });
        const newPaid = parseFloat(job.amount_paid) + parseFloat(cb.amount);
        const newBal  = parseFloat(job.total_amount) - newPaid;
        const status  = newBal <= 0 ? 'PAID' : 'PARTIAL';
        await job.update({ amount_paid: newPaid, balance: Math.max(0, newBal), payment_status: status }, { transaction: t });
        if (status === 'PAID') await clearCommissionsForCarpetJob(carpet_job_id, t);
      }
    }

    await t.commit();
    res.json({ success: true, message: 'Manually matched and payment applied' });
  } catch (err) { await t.rollback(); next(err); }
};

/* ─────────────────────────────────────────────────────────
   CASH DEPOSITS
───────────────────────────────────────────────────────── */
exports.createDeposit = async (req, res, next) => {
  try {
    const { branch_id, deposit_date, deposit_reference, amount, notes } = req.body;
    if (!deposit_reference || !amount)
      return res.status(400).json({ success: false, message: 'deposit_reference and amount required' });

    const deposit = await CashDeposit.create({
      branch_id:         branch_id || req.user.branch_id,
      deposited_by:      req.user.id,
      deposit_date:      deposit_date || new Date(),
      deposit_reference: deposit_reference.toUpperCase(),
      amount,
      notes
    });

    // Mark related cash payments as reconciled
    await Payment.update(
      { is_reconciled: true },
      {
        where: {
          branch_id:      branch_id || req.user.branch_id,
          payment_method: 'CASH',
          is_reconciled:  false,
          payment_date:   sequelize.where(sequelize.fn('DATE', sequelize.col('payment_date')), deposit_date || new Date().toISOString().split('T')[0])
        }
      }
    );

    res.status(201).json({ success: true, data: deposit });
  } catch (err) { next(err); }
};

exports.listDeposits = async (req, res, next) => {
  try {
    const where = {};
    if (req.query.branch_id) where.branch_id = req.query.branch_id;
    if (req.query.date) where.deposit_date = sequelize.where(sequelize.fn('DATE', sequelize.col('deposit_date')), req.query.date);

    const deposits = await CashDeposit.findAll({
      where,
      include: [{ model: User, as: 'depositor', attributes: ['id','first_name','last_name'] }],
      order: [['deposit_date','DESC']],
      limit: 50
    });
    res.json({ success: true, data: deposits });
  } catch (err) { next(err); }
};
