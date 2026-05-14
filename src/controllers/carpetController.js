'use strict';
const { sequelize, CarpetJob, CarpetJobAttendant, Client, User, Branch, Payment, Discount } = require('../models');
const { calculateCommission, clearCommissionsForCarpetJob } = require('../services/commissionService');
const { incrementClientCarpetJobs } = require('../services/loyaltyService');
const { sendPaymentConfirmation } = require('../services/smsService');
const logger = require('../config/logger');

const CARPET_PRICES = { NORMAL: 30, FLUFFY: 35 };

/* ─────────────────────────────────────────────────────────
   CREATE SINGLE CARPET JOB
───────────────────────────────────────────────────────── */
exports.createJob = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { client_id, branch_id, job_date, carpet_type, square_footage, attendant_ids, notes } = req.body;

    if (!client_id || !carpet_type || !square_footage)
      throw Object.assign(new Error('client_id, carpet_type, square_footage required'), { status: 400 });

    const price_per_sqft = CARPET_PRICES[carpet_type] || 30;
    const total_amount   = parseFloat(square_footage) * price_per_sqft;
    const attCount       = attendant_ids?.length || 0;
    const commission     = calculateCommission(total_amount, attCount);

    const job = await CarpetJob.create({
      branch_id:     branch_id || req.user.branch_id,
      supervisor_id: req.user.id,
      client_id,
      job_date:      job_date || new Date(),
      carpet_type,
      square_footage:  parseFloat(square_footage),
      price_per_sqft,
      total_amount,
      balance: total_amount,
      photo_url: req.file ? `/uploads/${req.file.filename}` : null,
      notes
    }, { transaction: t });

    if (attendant_ids?.length) {
      for (const attId of attendant_ids) {
        await CarpetJobAttendant.create({
          carpet_job_id:     job.id,
          attendant_id:      attId,
          commission_amount: commission.perAttendant,
          commission_status: 'PENDING'
        }, { transaction: t });
      }
    }

    await incrementClientCarpetJobs(client_id, t);
    await t.commit();

    const result = await CarpetJob.findByPk(job.id, {
      include: [Client, Branch, { model: CarpetJobAttendant, include: [{ model: User, as: 'attendant' }] }]
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) { await t.rollback(); next(err); }
};

/* ─────────────────────────────────────────────────────────
   BATCH CREATE — multiple carpets for one client session
   Body: { client_id, branch_id, job_date, carpets: [{ carpet_type, square_footage, attendant_ids, notes }] }
───────────────────────────────────────────────────────── */
exports.createBatch = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { client_id, branch_id, job_date } = req.body;
    const carpets = req.body.carpets;

    if (!client_id || !carpets || !carpets.length)
      throw Object.assign(new Error('client_id and carpets[] required'), { status: 400 });

    const client = await Client.findByPk(client_id, { transaction: t });
    if (!client) throw Object.assign(new Error('Client not found'), { status: 404 });

    const branchId = branch_id || req.user.branch_id;
    const createdJobs = [];

    for (const carpet of carpets) {
      const { carpet_type, square_footage, attendant_ids, notes } = carpet;
      if (!carpet_type || !square_footage) continue;

      const price_per_sqft = CARPET_PRICES[carpet_type] || 30;
      const total_amount   = parseFloat(square_footage) * price_per_sqft;
      const attCount       = attendant_ids?.length || 0;
      const commission     = calculateCommission(total_amount, attCount);

      const job = await CarpetJob.create({
        branch_id:      branchId,
        supervisor_id:  req.user.id,
        client_id,
        job_date:       job_date || new Date(),
        carpet_type,
        square_footage: parseFloat(square_footage),
        price_per_sqft,
        total_amount,
        balance: total_amount,
        notes
      }, { transaction: t });

      if (attendant_ids?.length) {
        for (const attId of attendant_ids) {
          await CarpetJobAttendant.create({
            carpet_job_id:     job.id,
            attendant_id:      attId,
            commission_amount: commission.perAttendant,
            commission_status: 'PENDING'
          }, { transaction: t });
        }
      }

      createdJobs.push(job.id);
    }

    // Increment client carpet count once per session (not per carpet)
    await incrementClientCarpetJobs(client_id, t);
    await t.commit();

    const results = await CarpetJob.findAll({
      where: { id: createdJobs },
      include: [Client, Branch, { model: CarpetJobAttendant, include: [{ model: User, as: 'attendant' }] }]
    });

    const grandTotal = results.reduce((s, j) => s + parseFloat(j.total_amount), 0);
    res.status(201).json({
      success:     true,
      data:        results,
      grand_total: grandTotal,
      count:       results.length
    });
  } catch (err) { await t.rollback(); next(err); }
};

/* ─────────────────────────────────────────────────────────
   RECORD PAYMENT
───────────────────────────────────────────────────────── */
exports.recordPayment = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { payment_method, amount, mpesa_reference, mpesa_phone, notes } = req.body;

    if (!payment_method || !amount)
      throw Object.assign(new Error('payment_method and amount required'), { status: 400 });

    const job = await CarpetJob.findByPk(id, { include: [{ model: Client }, Branch], transaction: t });
    if (!job) throw Object.assign(new Error('Carpet job not found'), { status: 404 });
    if (job.payment_status === 'PAID')
      throw Object.assign(new Error('Already fully paid'), { status: 400 });

    await Payment.create({
      carpet_job_id:   job.id,
      branch_id:       job.branch_id,
      payment_method,
      amount:          parseFloat(amount),
      mpesa_reference,
      mpesa_phone,
      mpesa_account:   job.Client?.name,
      received_by:     req.user.id,
      payment_date:    new Date(),
      notes
    }, { transaction: t });

    const newPaid    = parseFloat(job.amount_paid) + parseFloat(amount);
    const newBalance = parseFloat(job.total_amount) - parseFloat(job.discount_amount||0) - newPaid;
    const status     = newBalance <= 0 ? 'PAID' : 'PARTIAL';

    await job.update({ amount_paid: newPaid, balance: Math.max(0, newBalance), payment_status: status }, { transaction: t });

    if (status === 'PAID') {
      await clearCommissionsForCarpetJob(job.id, t);
      const phone = mpesa_phone || job.Client?.phone;
      if (phone) {
        await sendPaymentConfirmation({
          phone, amount: newPaid, branch: job.Branch?.name || '',
          referenceType: 'CARPET', referenceId: job.id
        });
      }
    }

    await t.commit();
    res.json({ success: true, data: { payment_status: status, new_balance: Math.max(0, newBalance), total_paid: newPaid } });
  } catch (err) { await t.rollback(); next(err); }
};

/* ─────────────────────────────────────────────────────────
   APPLY DISCOUNT
───────────────────────────────────────────────────────── */
exports.applyDiscount = async (req, res, next) => {
  try {
    if (!['DIRECTOR','OPS_MANAGER'].includes(req.user.role))
      return res.status(403).json({ success: false, message: 'Only Director or Ops Manager can authorise discounts' });

    const { amount, reason } = req.body;
    const job = await CarpetJob.findByPk(req.params.id);
    if (!job) return res.status(404).json({ success: false, message: 'Carpet job not found' });

    await Discount.create({ carpet_job_id: job.id, amount, reason, authorized_by: req.user.id });
    const newBalance = Math.max(0, parseFloat(job.total_amount) - parseFloat(amount) - parseFloat(job.amount_paid));
    await job.update({ discount_amount: amount, discount_reason: reason, balance: newBalance });

    res.json({ success: true, message: 'Discount applied', new_balance: newBalance });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   LIST / GET
───────────────────────────────────────────────────────── */
exports.listJobs = async (req, res, next) => {
  try {
    const where = {};
    if (req.query.branch_id)      where.branch_id = req.query.branch_id;
    else if (['SUPERVISOR','ATTENDANT'].includes(req.user.role)) where.branch_id = req.user.branch_id;
    if (req.query.client_id)      where.client_id = req.query.client_id;
    if (req.query.payment_status) where.payment_status = req.query.payment_status;
    if (req.query.date)           where.job_date = sequelize.where(sequelize.fn('DATE', sequelize.col('job_date')), req.query.date);

    const { page = 1, limit = 20 } = req.query;
    const { count, rows } = await CarpetJob.findAndCountAll({
      where, limit: parseInt(limit), offset: (page - 1) * limit,
      include: [
        { model: Client, attributes: ['id','name','phone'] },
        { model: Branch, attributes: ['id','name'] },
        { model: CarpetJobAttendant, include: [{ model: User, as: 'attendant', attributes: ['id','first_name','last_name'] }] }
      ],
      order: [['job_date','DESC']]
    });
    res.json({ success: true, data: rows, pagination: { total: count, page: parseInt(page), pages: Math.ceil(count / limit) } });
  } catch (err) { next(err); }
};

exports.getJob = async (req, res, next) => {
  try {
    const job = await CarpetJob.findByPk(req.params.id, {
      include: [
        Client, Branch,
        { model: User, as: 'supervisor' },
        { model: CarpetJobAttendant, include: [{ model: User, as: 'attendant' }] },
        Payment
      ]
    });
    if (!job) return res.status(404).json({ success: false, message: 'Job not found' });
    res.json({ success: true, data: job });
  } catch (err) { next(err); }
};

/**
 * Get unpaid carpet jobs for matching
 */
exports.getUnpaidCarpetJobs = async (req, res, next) => {
  try {
    const where = {
      [Op.or]: [
        { payment_status: 'UNPAID' },
        { payment_status: 'PARTIAL' }
      ],
      balance: { [Op.gt]: 0 }
    };
    
    // Filter by branch
    if (req.query.branch_id) {
      where.branch_id = req.query.branch_id;
    } else if (['SUPERVISOR', 'ATTENDANT'].includes(req.user.role)) {
      where.branch_id = req.user.branch_id;
    }
    
    // Optional date filter
    if (req.query.date) {
      where.job_date = sequelize.where(
        sequelize.fn('DATE', sequelize.col('job_date')),
        req.query.date
      );
    }
    
    const { page = 1, limit = 50 } = req.query;
    
    const { count, rows } = await CarpetJob.findAndCountAll({
      where,
      limit: parseInt(limit),
      offset: (page - 1) * limit,
      include: [
        { 
          model: Branch, 
          attributes: ['id', 'name', 'location']
        },
        { 
          model: User, 
          as: 'supervisor', 
          attributes: ['id', 'first_name', 'last_name']
        },
        {
          model: Client,
          attributes: ['id', 'name', 'phone_number', 'email']
        }
      ],
      order: [['job_date', 'DESC']],
      distinct: true
    });
    
    const formattedData = rows.map(job => ({
      id: job.id,
      uuid: job.uuid,
      clientName: job.Client?.name || 'N/A',
      clientPhone: job.Client?.phone_number || 'N/A',
      branchName: job.Branch?.name || 'N/A',
      supervisorName: job.supervisor ? 
        `${job.supervisor.first_name} ${job.supervisor.last_name}` : 'N/A',
      jobDate: job.job_date,
      carpetType: job.carpet_type,
      squareFootage: parseFloat(job.square_footage),
      pricePerSqft: parseFloat(job.price_per_sqft),
      totalAmount: parseFloat(job.total_amount),
      amountPaid: parseFloat(job.amount_paid),
      balance: parseFloat(job.balance),
      paymentStatus: job.payment_status,
      photoUrl: job.photo_url,
      notes: job.notes,
      discountAmount: parseFloat(job.discount_amount),
      discountReason: job.discount_reason
    }));
    
    res.json({
      success: true,
      data: formattedData,
      pagination: {
        total: count,
        page: parseInt(page),
        pages: Math.ceil(count / parseInt(limit)),
        limit: parseInt(limit)
      }
    });
  } catch (err) {
    console.error('Error fetching unpaid carpet jobs:', err);
    next(err);
  }
};

/**
 * Bulk match carpet jobs with M-PESA payment
 * Request body: { callback_id, carpet_job_ids, total_amount }
 */
exports.bulkCarpetMatch = async (req, res, next) => {
  const transaction = await sequelize.transaction();
  
  try {
    const { callback_id, carpet_job_ids, total_amount } = req.body;
    
    // Validate required fields
    if (!callback_id) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'callback_id is required'
      });
    }
    
    if (!carpet_job_ids || !Array.isArray(carpet_job_ids) || carpet_job_ids.length === 0) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'carpet_job_ids must be a non-empty array'
      });
    }
    
    if (!total_amount || total_amount <= 0) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'total_amount must be greater than 0'
      });
    }
    
    // Get the M-Pesa callback record
    const mpesaCallback = await MpesaCallback.findByPk(callback_id, { transaction });
    
    if (!mpesaCallback) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: 'M-Pesa callback not found'
      });
    }
    
    // Check if already matched
    if (mpesaCallback.is_matched) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'This M-Pesa payment has already been matched',
        data: {
          matched_transaction_id: mpesaCallback.matched_transaction_id,
          matched_carpet_job_id: mpesaCallback.matched_carpet_job_id,
          matched_at: mpesaCallback.matched_at
        }
      });
    }
    
    // Verify transaction type matches
    if (mpesaCallback.transaction_type !== 'CARPET') {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: `M-Pesa payment type is ${mpesaCallback.transaction_type}, expected CARPET for carpet matching`
      });
    }
    
    // Get the carpet jobs
    const carpetJobs = await CarpetJob.findAll({
      where: {
        id: { [Op.in]: carpet_job_ids }
      },
      transaction
    });
    
    if (carpetJobs.length !== carpet_job_ids.length) {
      const foundIds = carpetJobs.map(cj => cj.id);
      const missingIds = carpet_job_ids.filter(id => !foundIds.includes(id));
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: `Some carpet jobs were not found: ${missingIds.join(', ')}`
      });
    }
    
    // Calculate total balance from selected carpet jobs
    let selectedTotalBalance = 0;
    const jobDetails = [];
    
    for (const job of carpetJobs) {
      const balance = parseFloat(job.balance);
      selectedTotalBalance += balance;
      jobDetails.push({
        id: job.id,
        clientName: job.client_name,
        carpetType: job.carpet_type,
        totalAmount: parseFloat(job.total_amount),
        amountPaid: parseFloat(job.amount_paid),
        balance: balance,
        paymentStatus: job.payment_status
      });
    }
    
    // Validate total matches M-PESA amount (allow small rounding difference)
    const amountDifference = Math.abs(selectedTotalBalance - total_amount);
    if (amountDifference > 0.01) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: `Total selected balance (KES ${selectedTotalBalance.toFixed(2)}) does not match M-PESA amount (KES ${total_amount.toFixed(2)})`,
        data: {
          selected_total: selectedTotalBalance,
          mpesa_amount: total_amount,
          difference: selectedTotalBalance - total_amount
        }
      });
    }
    
    // Update each carpet job to PAID
    const updatedJobs = [];
    for (const job of carpetJobs) {
      const oldBalance = parseFloat(job.balance);
      const oldStatus = job.payment_status;
      
      job.amount_paid = parseFloat(job.total_amount);
      job.balance = 0;
      job.payment_status = 'PAID';
      await job.save({ transaction });
      
      updatedJobs.push({
        id: job.id,
        clientName: job.client_name,
        carpetType: job.carpet_type,
        oldBalance: oldBalance,
        newBalance: 0,
        oldStatus: oldStatus,
        newStatus: 'PAID'
      });
    }
    
    // Mark M-Pesa callback as matched
    mpesaCallback.is_matched = true;
    mpesaCallback.matched_carpet_job_id = carpet_job_ids[0]; // Store first carpet job ID
    mpesaCallback.matched_at = new Date();
    await mpesaCallback.save({ transaction });
    
    await transaction.commit();
    
    res.json({
      success: true,
      message: `Successfully matched ${carpet_job_ids.length} carpet job(s) with M-Pesa payment ${mpesaCallback.mpesa_receipt_number}`,
      data: {
        mpesa_callback: {
          id: mpesaCallback.id,
          receipt_number: mpesaCallback.mpesa_receipt_number,
          amount: parseFloat(mpesaCallback.amount),
          matched_at: mpesaCallback.matched_at
        },
        matched_jobs: updatedJobs,
        total_amount: total_amount,
        jobs_count: carpet_job_ids.length
      }
    });
  } catch (err) {
    await transaction.rollback();
    console.error('Error bulk matching carpet jobs:', err);
    next(err);
  }
};

/**
 * Reverse a match (undo matching)
 */
exports.reverseMatch = async (req, res, next) => {
  const transaction = await sequelize.transaction();
  
  try {
    const { callback_id } = req.params;
    
    const mpesaCallback = await MpesaCallback.findByPk(callback_id, { transaction });
    
    if (!mpesaCallback) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: 'M-Pesa callback not found'
      });
    }
    
    if (!mpesaCallback.is_matched) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'This M-Pesa payment is not matched'
      });
    }
    
    // Reverse vehicle transactions if any
    if (mpesaCallback.matched_transaction_id) {
      const vehicleTransaction = await VehicleTransaction.findByPk(
        mpesaCallback.matched_transaction_id, 
        { transaction }
      );
      
      if (vehicleTransaction) {
        // Restore original values (you might want to store original values before matching)
        vehicleTransaction.amount_paid = parseFloat(vehicleTransaction.amount_paid) - parseFloat(mpesaCallback.amount);
        vehicleTransaction.balance = parseFloat(vehicleTransaction.total_amount) - parseFloat(vehicleTransaction.amount_paid);
        vehicleTransaction.payment_status = vehicleTransaction.balance <= 0 ? 'PAID' : 
                                            vehicleTransaction.amount_paid > 0 ? 'PARTIAL' : 'UNPAID';
        await vehicleTransaction.save({ transaction });
      }
    }
    
    // Reverse carpet jobs if any
    if (mpesaCallback.matched_carpet_job_id) {
      const carpetJob = await CarpetJob.findByPk(
        mpesaCallback.matched_carpet_job_id, 
        { transaction }
      );
      
      if (carpetJob) {
        carpetJob.amount_paid = parseFloat(carpetJob.amount_paid) - parseFloat(mpesaCallback.amount);
        carpetJob.balance = parseFloat(carpetJob.total_amount) - parseFloat(carpetJob.amount_paid);
        carpetJob.payment_status = carpetJob.balance <= 0 ? 'PAID' : 
                                  carpetJob.amount_paid > 0 ? 'PARTIAL' : 'UNPAID';
        await carpetJob.save({ transaction });
      }
    }
    
    // Reset M-Pesa callback
    mpesaCallback.is_matched = false;
    mpesaCallback.matched_transaction_id = null;
    mpesaCallback.matched_carpet_job_id = null;
    mpesaCallback.matched_at = null;
    await mpesaCallback.save({ transaction });
    
    await transaction.commit();
    
    res.json({
      success: true,
      message: 'Match reversed successfully',
      data: {
        mpesa_callback: {
          id: mpesaCallback.id,
          receipt_number: mpesaCallback.mpesa_receipt_number,
          is_matched: false
        }
      }
    });
  } catch (err) {
    await transaction.rollback();
    console.error('Error reversing match:', err);
    next(err);
  }
};

