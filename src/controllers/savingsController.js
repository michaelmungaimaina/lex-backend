'use strict';
const { Op, sequelize } = require('../models');
const {
  SavingsAccount, SavingsTransaction, User, Branch, AttendantLedger
} = require('../models');
const logger = require('../config/logger');

/* ═══════════════════════════════════════════════════════════════
   ACCOUNTS
═══════════════════════════════════════════════════════════════ */

/**
 * GET /savings/accounts
 * List all savings accounts. Attendants see only their own.
 */
exports.listAccounts = async (req, res, next) => {
  try {
    const where = {};
    if (req.query.branch_id) where.branch_id = req.query.branch_id;
    else if (['SUPERVISOR','ATTENDANT'].includes(req.user.role))
      where.branch_id = req.user.branch_id;

    // Attendants only see their own
    if (req.user.role === 'ATTENDANT') where.attendant_id = req.user.id;
    if (req.query.attendant_id) where.attendant_id = req.query.attendant_id;
    if (req.query.status) where.status = req.query.status;

    const accounts = await SavingsAccount.findAll({
      where,
      include: [
        { model: User, as: 'attendant', attributes: ['id','first_name','last_name','phone'] }
      ],
      order: [['createdAt','DESC']]
    });
    res.json({ success: true, data: accounts });
  } catch (err) { next(err); }
};

/**
 * GET /savings/accounts/:id
 */
exports.getAccount = async (req, res, next) => {
  try {
    const account = await SavingsAccount.findByPk(req.params.id, {
      include: [
        { model: User, as: 'attendant', attributes: ['id','first_name','last_name','phone'] },
        { model: SavingsTransaction, order: [['recorded_at','DESC']], limit: 50 }
      ]
    });
    if (!account) return res.status(404).json({ success: false, message: 'Account not found' });

    // Role check — attendants can only see their own
    if (req.user.role === 'ATTENDANT' && account.attendant_id !== req.user.id)
      return res.status(403).json({ success: false, message: 'Access denied' });

    res.json({ success: true, data: account });
  } catch (err) { next(err); }
};

/**
 * POST /savings/accounts
 * Create a savings account for an attendant.
 * Body: { attendant_id, name, description?, auto_deduct_enabled, auto_deduct_type, auto_deduct_value, goal_amount?, goal_name? }
 */
exports.createAccount = async (req, res, next) => {
  try {
    const {
      attendant_id, name, description,
      auto_deduct_enabled, auto_deduct_type, auto_deduct_value,
      goal_amount, goal_name
    } = req.body;

    if (!attendant_id || !name)
      return res.status(400).json({ success: false, message: 'attendant_id and name are required' });

    // Validate attendant exists
    const attendant = await User.findByPk(attendant_id);
    if (!attendant) return res.status(404).json({ success: false, message: 'Attendant not found' });

    const account = await SavingsAccount.create({
      attendant_id,
      branch_id:  req.body.branch_id || req.user.branch_id,
      name:       name.trim(),
      description,
      auto_deduct_enabled: !!auto_deduct_enabled,
      auto_deduct_type:    auto_deduct_type || 'FIXED',
      auto_deduct_value:   parseFloat(auto_deduct_value || 0),
      goal_amount:  goal_amount ? parseFloat(goal_amount) : null,
      goal_name,
      balance:     0,
      total_saved: 0,
      total_withdrawn: 0,
      created_by:  req.user.id
    });

    const result = await SavingsAccount.findByPk(account.id, {
      include: [{ model: User, as: 'attendant', attributes: ['id','first_name','last_name'] }]
    });
    logger.info('Savings account created', { id: account.id, attendant_id, by: req.user.id });
    res.status(201).json({ success: true, data: result });
  } catch (err) { next(err); }
};

/**
 * PUT /savings/accounts/:id
 * Update account settings (name, auto-deduct config, status)
 */
exports.updateAccount = async (req, res, next) => {
  try {
    const account = await SavingsAccount.findByPk(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Account not found' });

    const allowed = ['name','description','auto_deduct_enabled','auto_deduct_type',
                     'auto_deduct_value','status','goal_amount','goal_name'];
    const updates = {};
    allowed.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });
    await account.update(updates);
    res.json({ success: true, data: account });
  } catch (err) { next(err); }
};

/**
 * DELETE /savings/accounts/:id  — soft delete (paranoid)
 * Only allowed if balance === 0
 */
exports.closeAccount = async (req, res, next) => {
  try {
    const account = await SavingsAccount.findByPk(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Account not found' });
    if (parseFloat(account.balance) > 0)
      return res.status(400).json({
        success: false,
        message: `Cannot close account with balance of KES ${account.balance}. Withdraw funds first.`
      });
    await account.update({ status: 'CLOSED' });
    await account.destroy();  // soft delete
    res.json({ success: true, message: 'Savings account closed' });
  } catch (err) { next(err); }
};

/* ═══════════════════════════════════════════════════════════════
   TRANSACTIONS
═══════════════════════════════════════════════════════════════ */

/**
 * GET /savings/accounts/:id/transactions
 * Full transaction history for one account — used for statement generation.
 */
exports.getTransactions = async (req, res, next) => {
  try {
    const account = await SavingsAccount.findByPk(req.params.id);
    if (!account) return res.status(404).json({ success: false, message: 'Account not found' });
    if (req.user.role === 'ATTENDANT' && account.attendant_id !== req.user.id)
      return res.status(403).json({ success: false, message: 'Access denied' });

    const where = { savings_account_id: req.params.id };
    if (req.query.date_from) where.recorded_at = { [Op.gte]: req.query.date_from };
    if (req.query.date_to) {
      where.recorded_at = {
        ...where.recorded_at,
        [Op.lte]: req.query.date_to + ' 23:59:59'
      };
    }
    if (req.query.type) where.type = req.query.type;

    const transactions = await SavingsTransaction.findAll({
      where,
      include: [
        { model: User, as: 'recorder', attributes: ['id','first_name','last_name'] }
      ],
      order: [['recorded_at','ASC']]
    });

    // Statement summary
    const deposits    = transactions.filter(t => ['DEDUCTION','DEPOSIT'].includes(t.type)).reduce((s,t) => s + parseFloat(t.amount), 0);
    const withdrawals = transactions.filter(t => t.type === 'WITHDRAWAL').reduce((s,t) => s + parseFloat(t.amount), 0);
    const adjustments = transactions.filter(t => t.type === 'ADJUSTMENT').reduce((s,t) => s + parseFloat(t.amount), 0);

    res.json({
      success: true,
      data: transactions,
      account,
      summary: {
        total_deposits:    deposits,
        total_withdrawals: withdrawals,
        total_adjustments: adjustments,
        closing_balance:   account.balance,
        transaction_count: transactions.length
      }
    });
  } catch (err) { next(err); }
};

/**
 * POST /savings/accounts/:id/deposit
 * Manual deposit / top-up into an account.
 */
exports.deposit = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { amount, description } = req.body;
    if (!amount || parseFloat(amount) <= 0)
      throw Object.assign(new Error('amount must be > 0'), { status: 400 });

    const account = await SavingsAccount.findByPk(req.params.id, { transaction: t });
    if (!account) throw Object.assign(new Error('Account not found'), { status: 404 });
    if (account.status === 'CLOSED')
      throw Object.assign(new Error('Cannot deposit into a closed account'), { status: 400 });

    const newBalance = parseFloat(account.balance) + parseFloat(amount);
    await account.update({
      balance:     newBalance,
      total_saved: parseFloat(account.total_saved) + parseFloat(amount)
    }, { transaction: t });

    const txn = await SavingsTransaction.create({
      savings_account_id: account.id,
      attendant_id:       account.attendant_id,
      branch_id:          account.branch_id,
      type:               'DEPOSIT',
      amount:             parseFloat(amount),
      balance_after:      newBalance,
      description:        description || 'Manual deposit',
      reference_type:     'MANUAL',
      recorded_by:        req.user.id,
      recorded_at:        new Date()
    }, { transaction: t });

    await t.commit();
    logger.info('Savings deposit', { accountId: account.id, amount, by: req.user.id });
    res.status(201).json({ success: true, data: txn, new_balance: newBalance });
  } catch (err) { await t.rollback(); next(err); }
};

/**
 * POST /savings/accounts/:id/withdraw
 * Withdrawal from savings account.
 */
exports.withdraw = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { amount, description, reason } = req.body;
    if (!amount || parseFloat(amount) <= 0)
      throw Object.assign(new Error('amount must be > 0'), { status: 400 });

    const account = await SavingsAccount.findByPk(req.params.id, { transaction: t });
    if (!account) throw Object.assign(new Error('Account not found'), { status: 404 });
    if (account.status === 'CLOSED')
      throw Object.assign(new Error('Account is closed'), { status: 400 });
    if (parseFloat(amount) > parseFloat(account.balance))
      throw Object.assign(new Error(`Insufficient balance. Available: KES ${account.balance}`), { status: 400 });

    const newBalance = parseFloat(account.balance) - parseFloat(amount);
    await account.update({
      balance:         newBalance,
      total_withdrawn: parseFloat(account.total_withdrawn) + parseFloat(amount)
    }, { transaction: t });

    const txn = await SavingsTransaction.create({
      savings_account_id: account.id,
      attendant_id:       account.attendant_id,
      branch_id:          account.branch_id,
      type:               'WITHDRAWAL',
      amount:             parseFloat(amount),
      balance_after:      newBalance,
      description:        description || reason || 'Withdrawal',
      reference_type:     'MANUAL',
      recorded_by:        req.user.id,
      recorded_at:        new Date()
    }, { transaction: t });

    await t.commit();
    logger.info('Savings withdrawal', { accountId: account.id, amount, by: req.user.id });
    res.status(201).json({ success: true, data: txn, new_balance: newBalance });
  } catch (err) { await t.rollback(); next(err); }
};

/**
 * POST /savings/accounts/:id/adjust
 * Correction entry (admin only) — positive or negative.
 */
exports.adjust = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { amount, description } = req.body;
    if (!amount) throw Object.assign(new Error('amount required'), { status: 400 });
    if (!['DIRECTOR','OPS_MANAGER','PAYROLL_ADMIN'].includes(req.user.role))
      throw Object.assign(new Error('Only admin can make adjustments'), { status: 403 });

    const account = await SavingsAccount.findByPk(req.params.id, { transaction: t });
    if (!account) throw Object.assign(new Error('Account not found'), { status: 404 });

    const adj = parseFloat(amount);
    const newBalance = Math.max(0, parseFloat(account.balance) + adj);
    await account.update({ balance: newBalance }, { transaction: t });

    const txn = await SavingsTransaction.create({
      savings_account_id: account.id,
      attendant_id:       account.attendant_id,
      branch_id:          account.branch_id,
      type:               'ADJUSTMENT',
      amount:             Math.abs(adj),
      balance_after:      newBalance,
      description:        description || `Adjustment by ${req.user.id}`,
      reference_type:     'ADMIN_ADJUSTMENT',
      recorded_by:        req.user.id,
      recorded_at:        new Date()
    }, { transaction: t });

    await t.commit();
    res.status(201).json({ success: true, data: txn, new_balance: newBalance });
  } catch (err) { await t.rollback(); next(err); }
};

/* ═══════════════════════════════════════════════════════════════
   AUTO-DEDUCTION FROM PAYROLL
   Called from payrollController when payroll is processed.
═══════════════════════════════════════════════════════════════ */

/**
 * processPayrollDeductions — called internally by payrollController.markPaid()
 * For each attendant with auto_deduct_enabled accounts, deduct from their net pay.
 */
exports.processPayrollDeductions = async (attendantId, grossAmount, payrollRunId, transactionInstance) => {
  const accounts = await SavingsAccount.findAll({
    where: { attendant_id: attendantId, auto_deduct_enabled: true, status: 'ACTIVE' },
    transaction: transactionInstance
  });

  let totalDeducted = 0;
  for (const acc of accounts) {
    let deductAmt = 0;
    if (acc.auto_deduct_type === 'FIXED') {
      deductAmt = parseFloat(acc.auto_deduct_value);
    } else if (acc.auto_deduct_type === 'PERCENTAGE') {
      deductAmt = grossAmount * (parseFloat(acc.auto_deduct_value) / 100);
    }
    deductAmt = Math.round(deductAmt * 100) / 100;
    if (deductAmt <= 0) continue;

    const newBalance = parseFloat(acc.balance) + deductAmt;
    await acc.update({
      balance:     newBalance,
      total_saved: parseFloat(acc.total_saved) + deductAmt
    }, { transaction: transactionInstance });

    await SavingsTransaction.create({
      savings_account_id: acc.id,
      attendant_id:       attendantId,
      branch_id:          acc.branch_id,
      type:               'DEDUCTION',
      amount:             deductAmt,
      balance_after:      newBalance,
      description:        `Auto-deduction from payroll run #${payrollRunId}`,
      reference_type:     'PAYROLL',
      reference_id:       payrollRunId,
      recorded_by:        1,  // system
      recorded_at:        new Date()
    }, { transaction: transactionInstance });

    totalDeducted += deductAmt;
    logger.info(`Savings auto-deduction: attendant ${attendantId}, account ${acc.id}, amount ${deductAmt}`);
  }
  return totalDeducted;
};

/* ═══════════════════════════════════════════════════════════════
   REPORTS
═══════════════════════════════════════════════════════════════ */

/**
 * GET /savings/summary?branch_id=
 * All accounts summary for a branch — totals per attendant.
 */
exports.branchSummary = async (req, res, next) => {
  try {
    const branchId = req.query.branch_id || req.user.branch_id;

    const rows = await sequelize.query(
      `SELECT
         u.id AS attendant_id,
         CONCAT(u.first_name, ' ', u.last_name) AS attendant_name,
         COUNT(sa.id) AS account_count,
         COALESCE(SUM(sa.balance), 0) AS total_balance,
         COALESCE(SUM(sa.total_saved), 0) AS total_saved,
         COALESCE(SUM(sa.total_withdrawn), 0) AS total_withdrawn
       FROM users u
       LEFT JOIN savings_accounts sa ON u.id = sa.attendant_id AND sa.deleted_at IS NULL
       WHERE u.branch_id = :branchId AND u.role = 'ATTENDANT' AND u.is_active = 1
       GROUP BY u.id, u.first_name, u.last_name
       ORDER BY total_balance DESC`,
      { replacements: { branchId }, type: sequelize.QueryTypes.SELECT }
    );

    const totals = rows.reduce((acc, r) => {
      acc.total_balance    += parseFloat(r.total_balance);
      acc.total_saved      += parseFloat(r.total_saved);
      acc.total_withdrawn  += parseFloat(r.total_withdrawn);
      return acc;
    }, { total_balance: 0, total_saved: 0, total_withdrawn: 0 });

    res.json({ success: true, data: rows, totals });
  } catch (err) { next(err); }
};

/**
 * GET /savings/statement/:attendant_id?date_from=&date_to=
 * Full statement for one attendant across ALL their accounts.
 */
exports.attendantStatement = async (req, res, next) => {
  try {
    const attId = req.params.attendant_id;
    if (req.user.role === 'ATTENDANT' && req.user.id !== parseInt(attId))
      return res.status(403).json({ success: false, message: 'Access denied' });

    const accounts = await SavingsAccount.findAll({
      where: { attendant_id: attId },
      include: [{ model: User, as: 'attendant', attributes: ['id','first_name','last_name','phone'] }]
    });

    const txnWhere = { attendant_id: attId };
    if (req.query.date_from) txnWhere.recorded_at = { [Op.gte]: req.query.date_from };
    if (req.query.date_to) txnWhere.recorded_at = {
      ...(txnWhere.recorded_at || {}),
      [Op.lte]: req.query.date_to + ' 23:59:59'
    };

    const transactions = await SavingsTransaction.findAll({
      where: txnWhere,
      include: [
        { model: SavingsAccount, attributes: ['id','name'] },
        { model: User, as: 'recorder', attributes: ['id','first_name','last_name'] }
      ],
      order: [['recorded_at','ASC']]
    });

    const attendant = accounts.length > 0 ? accounts[0].attendant : null;
    const totalBalance    = accounts.reduce((s,a) => s + parseFloat(a.balance), 0);
    const totalSaved      = accounts.reduce((s,a) => s + parseFloat(a.total_saved), 0);
    const totalWithdrawn  = accounts.reduce((s,a) => s + parseFloat(a.total_withdrawn), 0);

    res.json({
      success: true,
      attendant,
      accounts,
      transactions,
      summary: {
        date_from:       req.query.date_from || 'All time',
        date_to:         req.query.date_to   || 'Present',
        total_balance:   totalBalance,
        total_saved:     totalSaved,
        total_withdrawn: totalWithdrawn,
        account_count:   accounts.length,
        txn_count:       transactions.length
      }
    });
  } catch (err) { next(err); }
};
