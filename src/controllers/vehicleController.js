'use strict';
const { Op, sequelize } = require('../models');
const {
  Vehicle, VehicleTransaction, TransactionServiceLine,
  TransactionAttendant, Service, ServicePricing, VehicleModel,
  User, Branch, Payment, LoyaltyReward, Discount, Client
} = require('../models');
const { calculateCommission } = require('../services/commissionService');
const { clearCommissionsForTransaction } = require('../services/commissionService');
const { incrementVehicleWashes, redeemFreeWash } = require('../services/loyaltyService');
const { sendPaymentConfirmation } = require('../services/smsService');
const logger = require('../config/logger');

/* ─────────────────────────────────────────────────────────
   VEHICLE LOOKUP / CREATE
───────────────────────────────────────────────────────── */
exports.lookupVehicle = async (req, res, next) => {
  try {
    const { registration_number, vehicle_model_id, client_id } = req.body;
    if (!registration_number)
      return res.status(400).json({ success: false, message: 'registration_number required' });

    const reg = registration_number.toUpperCase().replace(/\s+/g, '');
    let vehicle = await Vehicle.findOne({
      where: { registration_number: reg },
      include: [VehicleModel, Client]
    });

    if (!vehicle) {
      vehicle = await Vehicle.create({ registration_number: reg, vehicle_model_id, client_id });
      vehicle = await Vehicle.findByPk(vehicle.id, { include: [VehicleModel, Client] });
    } else if (vehicle_model_id && vehicle.vehicle_model_id !== vehicle_model_id) {
      await vehicle.update({ vehicle_model_id });
    }

    // Compute running balance across unpaid transactions
    const unpaid = await VehicleTransaction.findAll({
      where: { vehicle_id: vehicle.id, payment_status: { [Op.in]: ['UNPAID','PARTIAL'] } },
      order: [['transaction_date','ASC']]
    });
    const outstandingBalance = unpaid.reduce((sum, t) => sum + parseFloat(t.balance || 0), 0);

    res.json({
      success: true,
      data: {
        ...vehicle.toJSON(),
        outstanding_balance: outstandingBalance,
        has_outstanding:     outstandingBalance > 0
      }
    });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   CREATE TRANSACTION
   services: [{ service_id, vehicle_model_id, unit_price, attendant_ids: [] }]
   Each service has its OWN attendant list — commission split per service
───────────────────────────────────────────────────────── */
exports.createTransaction = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { vehicle_id, branch_id, transaction_date, services, is_free_wash, notes } = req.body;

    if (!vehicle_id || !services || !services.length)
      throw Object.assign(new Error('vehicle_id and services[] required'), { status: 400 });

    const vehicle = await Vehicle.findByPk(vehicle_id, { transaction: t });
    if (!vehicle) throw Object.assign(new Error('Vehicle not found'), { status: 404 });

    let totalAmount = 0;
    const enrichedLines = [];

    for (const svc of services) {
      const attCount = svc.attendant_ids?.length || 0;
      const commission = calculateCommission(svc.unit_price, attCount);
      totalAmount += parseFloat(svc.unit_price);
      enrichedLines.push({ ...svc, commission });
    }

    const txn = await VehicleTransaction.create({
      branch_id:        branch_id || req.user.branch_id,
      vehicle_id,
      supervisor_id:    req.user.id,
      transaction_date: transaction_date || new Date(),
      total_amount:     is_free_wash ? 0 : totalAmount,
      amount_paid:      0,
      balance:          is_free_wash ? 0 : totalAmount,
      payment_status:   is_free_wash ? 'PAID' : 'UNPAID',
      is_free_wash:     is_free_wash || false,
      notes
    }, { transaction: t });

    for (const svc of enrichedLines) {
      const line = await TransactionServiceLine.create({
        transaction_id:   txn.id,
        service_id:       svc.service_id,
        vehicle_model_id: svc.vehicle_model_id,
        unit_price:       svc.unit_price,
        commission_rate:  25.00,
        total_commission: svc.commission.total
      }, { transaction: t });

      // Each service line has its OWN attendants (per-service commission)
      if (svc.attendant_ids?.length) {
        for (const attId of svc.attendant_ids) {
          await TransactionAttendant.create({
            transaction_service_line_id: line.id,
            attendant_id:                attId,
            commission_amount:           svc.commission.perAttendant,
            commission_status:           'PENDING'
          }, { transaction: t });
        }
      }
    }

    // If free wash, redeem loyalty
    if (is_free_wash) {
      await redeemFreeWash(vehicle_id, txn.id, t);
    } else {
      await incrementVehicleWashes(vehicle_id, t);
    }

    await t.commit();

    const result = await VehicleTransaction.findByPk(txn.id, {
      include: [
        Vehicle,
        Branch,
        { model: User, as: 'supervisor' },
        { model: TransactionServiceLine, include: [
            Service,
            { model: TransactionAttendant, include: [{ model: User, as: 'attendant' }] }
          ]
        }
      ]
    });

    res.status(201).json({ success: true, data: result });
  } catch (err) { await t.rollback(); next(err); }
};

/* ─────────────────────────────────────────────────────────
   RECORD PAYMENT — updates balance & credit on vehicle
───────────────────────────────────────────────────────── */
exports.recordPayment = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { payment_method, amount, mpesa_reference, mpesa_phone, card_reference, notes } = req.body;

    if (!payment_method || !amount)
      throw Object.assign(new Error('payment_method and amount required'), { status: 400 });

    const txn = await VehicleTransaction.findByPk(id, {
      include: [{ model: Vehicle, include: [Client] }, Branch],
      transaction: t
    });
    if (!txn) throw Object.assign(new Error('Transaction not found'), { status: 404 });
    if (txn.payment_status === 'PAID')
      throw Object.assign(new Error('Transaction already fully paid'), { status: 400 });

    await Payment.create({
      transaction_id:  txn.id,
      branch_id:       txn.branch_id,
      payment_method,
      amount:          parseFloat(amount),
      mpesa_reference,
      mpesa_phone,
      mpesa_account:   txn.Vehicle?.registration_number,
      card_reference,
      received_by:     req.user.id,
      payment_date:    new Date(),
      notes
    }, { transaction: t });

    const newPaid    = parseFloat(txn.amount_paid) + parseFloat(amount);
    const discounted = parseFloat(txn.discount_amount || 0);
    const newBalance = parseFloat(txn.total_amount) - discounted - newPaid;
    const status     = newBalance <= 0 ? 'PAID' : 'PARTIAL';

    await txn.update({
      amount_paid:    newPaid,
      balance:        Math.max(0, newBalance),
      payment_status: status
    }, { transaction: t });

    // Update vehicle current_balance (credit/debt tracking)
    const vehicle = txn.Vehicle;
    if (vehicle) {
      // credit means vehicle overpaid — carry forward as credit
      const vehicleCredit = newBalance < 0 ? Math.abs(newBalance) : 0;
      await vehicle.update({ current_balance: vehicleCredit }, { transaction: t });
    }

    if (status === 'PAID') {
      await clearCommissionsForTransaction(txn.id, t);
      // Send SMS if phone available
      const phone = mpesa_phone || txn.Vehicle?.Client?.phone;
      if (phone) {
        await sendPaymentConfirmation({
          phone,
          amount: newPaid,
          branch: txn.Branch?.name || '',
          referenceType: 'CARWASH',
          referenceId: txn.id
        });
      }
    }

    await t.commit();
    res.json({
      success: true,
      data: {
        payment_status: status,
        new_balance:    Math.max(0, newBalance),
        credit_carried: newBalance < 0 ? Math.abs(newBalance) : 0,
        total_paid:     newPaid
      }
    });
  } catch (err) { await t.rollback(); next(err); }
};

/* ─────────────────────────────────────────────────────────
 * GET SINGLE VEHICLE TRANSACTION (full detail)
 * ───────────────────────────────────────────────────────── */
exports.getTransaction = async (req, res, next) => {
  try {
    const txn = await VehicleTransaction.findByPk(req.params.id, {
      include: [
        { model: Vehicle, include: [VehicleModel, Client] },
        Branch,
        { model: User, as: 'supervisor' },
        { model: TransactionServiceLine, include: [
            Service,
            VehicleModel,
            { model: TransactionAttendant, include: [{ model: User, as: 'attendant' }] }
          ]
        },
        Payment
      ]
    });
    if (!txn) return res.status(404).json({ success: false, message: 'Transaction not found' });
    res.json({ success: true, data: txn });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   LIST TRANSACTIONS
───────────────────────────────────────────────────────── */
exports.listTransactions = async (req, res, next) => {
  try {
    const where = {};
    if (req.query.branch_id)      where.branch_id = req.query.branch_id;
    else if (['SUPERVISOR','ATTENDANT'].includes(req.user.role)) where.branch_id = req.user.branch_id;

    if (req.query.vehicle_id)     where.vehicle_id = req.query.vehicle_id;
    if (req.query.payment_status) where.payment_status = req.query.payment_status;
    if (req.query.date)           where.transaction_date = sequelize.where(
      sequelize.fn('DATE', sequelize.col('transaction_date')), req.query.date
    );

    const { page = 1, limit = 50 } = req.query;
    const { count, rows } = await VehicleTransaction.findAndCountAll({
      where,
      limit:  parseInt(limit),
      offset: (page - 1) * limit,
      include: [
        { model: Vehicle, include: [VehicleModel] },
        Branch,
        { model: User, as: 'supervisor', attributes: ['id','first_name','last_name'] },
        { model: TransactionServiceLine, include: [
            { model: Service, attributes: ['id','name'] },
            { model: TransactionAttendant, include: [{ model: User, as: 'attendant', attributes: ['id','first_name','last_name'] }] }
          ]
        }
      ],
      order: [['transaction_date','DESC']]
    });

    res.json({
      success: true,
      data: rows,
      pagination: { total: count, page: parseInt(page), pages: Math.ceil(count / limit) }
    });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   APPLY DISCOUNT (Director / Ops Manager only)
───────────────────────────────────────────────────────── */
exports.applyDiscount = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    if (!['DIRECTOR','OPS_MANAGER'].includes(req.user.role))
      throw Object.assign(new Error('Only Director or Ops Manager can authorise discounts'), { status: 403 });

    const { amount, reason } = req.body;
    if (!amount || !reason)
      throw Object.assign(new Error('amount and reason required'), { status: 400 });

    const txn = await VehicleTransaction.findByPk(req.params.id, { transaction: t });
    if (!txn) throw Object.assign(new Error('Transaction not found'), { status: 404 });

    await Discount.create({
      transaction_id: txn.id,
      amount,
      reason,
      authorized_by: req.user.id
    }, { transaction: t });

    const newBalance = Math.max(0, parseFloat(txn.total_amount) - parseFloat(amount) - parseFloat(txn.amount_paid));
    await txn.update({
      discount_amount:        parseFloat(amount),
      discount_reason:        reason,
      discount_authorized_by: req.user.id,
      balance:                newBalance
    }, { transaction: t });

    await t.commit();
    res.json({ success: true, message: 'Discount applied', new_balance: newBalance });
  } catch (err) { await t.rollback(); next(err); }
};

/* ─────────────────────────────────────────────────────────
   VEHICLE HISTORY (all transactions for a registration)
───────────────────────────────────────────────────────── */
exports.vehicleHistory = async (req, res, next) => {
  try {
    const reg = (req.params.reg || '').toUpperCase().replace(/\s+/g,'');
    const vehicle = await Vehicle.findOne({
      where: { registration_number: reg },
      include: [VehicleModel, Client]
    });
    if (!vehicle) return res.status(404).json({ success: false, message: 'Vehicle not found' });

    const transactions = await VehicleTransaction.findAll({
      where: { vehicle_id: vehicle.id },
      include: [
        { model: TransactionServiceLine, include: [Service] },
        Payment
      ],
      order: [['transaction_date','DESC']],
      limit: 50
    });

    const loyalty = await LoyaltyReward.findAll({
      where: { vehicle_id: vehicle.id },
      order: [['createdAt','DESC']]
    });

    res.json({
      success: true,
      data: {
        vehicle,
        transactions,
        loyalty_rewards: loyalty,
        stats: {
          total_transactions:  transactions.length,
          total_spent:         transactions.reduce((s,t) => s + parseFloat(t.total_amount||0), 0),
          loyalty_washes:      vehicle.loyalty_washes,
          loyalty_free_pending: vehicle.loyalty_free_pending,
          current_balance:     vehicle.current_balance
        }
      }
    });
  } catch (err) { next(err); }
};

/**
 * Get unpaid vehicle transactions
 * Returns vehicle transactions where payment_status is 'UNPAID' or 'PARTIAL'
 * (balance > 0)
 */
exports.getUnpaidVehicleTransactions = async (req, res, next) => {
  try {
    const where = {
      [Op.or]: [
        { payment_status: 'UNPAID' },
        { payment_status: 'PARTIAL' }
      ],
      balance: { [Op.gt]: 0 } // Ensure balance is greater than 0
    };
    
    // Filter by branch
    if (req.query.branch_id) {
      where.branch_id = req.query.branch_id;
    } else if (['SUPERVISOR', 'ATTENDANT'].includes(req.user.role)) {
      where.branch_id = req.user.branch_id;
    }
    
    // Optional filters
    if (req.query.vehicle_id) {
      where.vehicle_id = req.query.vehicle_id;
    }
    
    // Date range filter
    if (req.query.start_date && req.query.end_date) {
      where.transaction_date = {
        [Op.between]: [req.query.start_date, req.query.end_date]
      };
    } else if (req.query.date) {
      where.transaction_date = sequelize.where(
        sequelize.fn('DATE', sequelize.col('transaction_date')),
        req.query.date
      );
    }
    
    // Pagination
    const { page = 1, limit = 50 } = req.query;
    
    const { count, rows } = await VehicleTransaction.findAndCountAll({
      where,
      limit: parseInt(limit),
      offset: (page - 1) * limit,
      include: [
        { 
          model: Vehicle, 
          include: [
            { 
              model: VehicleModel, 
              attributes: ['id', 'name', 'make', 'model']
            }
          ],
          attributes: ['id', 'registration_number', 'color']
        },
        { 
          model: Branch, 
          attributes: ['id', 'name', 'location']
        },
        { 
          model: User, 
          as: 'supervisor', 
          attributes: ['id', 'first_name', 'last_name', 'phone_number']
        },
        { 
          model: TransactionServiceLine,
          include: [
            { 
              model: Service, 
              attributes: ['id', 'name', 'price', 'category']
            },
            { 
              model: TransactionAttendant,
              include: [
                { 
                  model: User, 
                  as: 'attendant', 
                  attributes: ['id', 'first_name', 'last_name', 'phone_number']
                }
              ]
            }
          ]
        }
      ],
      order: [['transaction_date', 'DESC']],
      distinct: true
    });
    
    // Format the response data
    const formattedData = rows.map(transaction => ({
      id: transaction.id,
      uuid: transaction.uuid,
      registrationNumber: transaction.Vehicle?.registration_number || 'N/A',
      customerName: transaction.Vehicle?.customer_name || 'N/A',
      vehicleId: transaction.vehicle_id,
      vehicleModel: transaction.Vehicle?.VehicleModel ? 
        `${transaction.Vehicle.VehicleModel.make} ${transaction.Vehicle.VehicleModel.model}` : 'N/A',
      customerName: transaction.Vehicle?.customer_name || 'N/A',
      branchName: transaction.Branch?.name || 'N/A',
      supervisorName: transaction.supervisor ? 
        `${transaction.supervisor.first_name} ${transaction.supervisor.last_name}` : 'N/A',
      transactionDate: transaction.transaction_date,
      totalAmount: parseFloat(transaction.total_amount),
      amountPaid: parseFloat(transaction.amount_paid),
      balance: parseFloat(transaction.balance),
      paymentStatus: transaction.payment_status,
      discountAmount: parseFloat(transaction.discount_amount),
      discountReason: transaction.discount_reason,
      isFreeWash: transaction.is_free_wash,
      notes: transaction.notes,
      services: transaction.TransactionServiceLines?.map(serviceLine => ({
        serviceId: serviceLine.service_id,
        serviceName: serviceLine.Service?.name || 'N/A',
        price: parseFloat(serviceLine.price),
        attendants: serviceLine.TransactionAttendants?.map(attendant => ({
          attendantId: attendant.attendant_id,
          attendantName: attendant.attendant ? 
            `${attendant.attendant.first_name} ${attendant.attendant.last_name}` : 'N/A'
        })) || []
      })) || []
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
    console.error('Error fetching unpaid vehicle transactions:', err);
    next(err);
  }
};

/**
 * Bulk match vehicle transactions with M-PESA payment
 */
exports.bulkMatchVehicleTransactions = async (req, res, next) => {
  const transaction = await sequelize.transaction();
  
  try {
    const { callback_id, transaction_ids, total_amount } = req.body;
    
    if (!callback_id || !transaction_ids || !transaction_ids.length) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: callback_id and transaction_ids'
      });
    }
    
    // Get the M-Pesa callback record
    const MpesaCallback = require('../models').MpesaCallback;
    const mpesaCallback = await MpesaCallback.findByPk(callback_id, { transaction });
    
    if (!mpesaCallback) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: 'M-Pesa callback not found'
      });
    }
    
    if (mpesaCallback.is_matched) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'This M-Pesa payment has already been matched'
      });
    }
    
    // Get the vehicle transactions
    const vehicleTransactions = await VehicleTransaction.findAll({
      where: {
        id: { [Op.in]: transaction_ids }
      },
      transaction
    });
    
    if (vehicleTransactions.length !== transaction_ids.length) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: 'Some vehicle transactions were not found'
      });
    }
    
    // Calculate total amount from selected transactions
    let selectedTotal = 0;
    for (const vt of vehicleTransactions) {
      selectedTotal += parseFloat(vt.balance);
    }
    
    // Validate amount matches
    if (Math.abs(selectedTotal - total_amount) > 0.01) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: `Total amount (${selectedTotal}) does not match M-PESA amount (${total_amount})`
      });
    }
    
    // Update each vehicle transaction
    const updatedTransactions = [];
    for (const vt of vehicleTransactions) {
      // Mark as paid
      vt.amount_paid = parseFloat(vt.total_amount);
      vt.balance = 0;
      vt.payment_status = 'PAID';
      await vt.save({ transaction });
      
      updatedTransactions.push({
        id: vt.id,
        registrationNumber: vt.registration_number,
        amount: vt.total_amount
      });
    }
    
    // Mark M-Pesa callback as matched
    mpesaCallback.is_matched = true;
    mpesaCallback.matched_transaction_id = transaction_ids[0]; // Store first transaction ID
    mpesaCallback.matched_at = new Date();
    await mpesaCallback.save({ transaction });
    
    await transaction.commit();
    
    res.json({
      success: true,
      message: `Successfully matched ${transaction_ids.length} vehicle transaction(s)`,
      data: {
        mpesa_callback_id: callback_id,
        matched_transactions: updatedTransactions,
        total_amount: total_amount
      }
    });
  } catch (err) {
    await transaction.rollback();
    console.error('Error bulk matching vehicle transactions:', err);
    next(err);
  }
};


/**
 * Update vehicle transaction payment (partial payment)
 */
exports.updatePaymentStatus = async (req, res, next) => {
  const transaction = await sequelize.transaction();
  
  try {
    const { id } = req.params;
    const { amount_paid } = req.body;
    
    const vehicleTransaction = await VehicleTransaction.findByPk(id, { transaction });
    
    if (!vehicleTransaction) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: 'Vehicle transaction not found'
      });
    }
    
    const currentPaid = parseFloat(vehicleTransaction.amount_paid);
    const newPaid = currentPaid + parseFloat(amount_paid);
    const total = parseFloat(vehicleTransaction.total_amount);
    
    let paymentStatus = 'PARTIAL';
    let balance = total - newPaid;
    
    if (newPaid >= total) {
      paymentStatus = 'PAID';
      balance = 0;
    } else if (newPaid <= 0) {
      paymentStatus = 'UNPAID';
      balance = total;
    }
    
    vehicleTransaction.amount_paid = newPaid;
    vehicleTransaction.balance = balance;
    vehicleTransaction.payment_status = paymentStatus;
    
    await vehicleTransaction.save({ transaction });
    await transaction.commit();
    
    res.json({
      success: true,
      message: 'Payment status updated successfully',
      data: {
        id: vehicleTransaction.id,
        amount_paid: vehicleTransaction.amount_paid,
        balance: vehicleTransaction.balance,
        payment_status: vehicleTransaction.payment_status
      }
    });
  } catch (err) {
    await transaction.rollback();
    console.error('Error updating payment status:', err);
    next(err);
  }
};
