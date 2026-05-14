'use strict';
const { sequelize, VehicleTransaction, CarpetJob, Payment, CashDeposit, Branch, User, Vehicle, StockConsumable, PettyCash } = require('../models');

/* ─────────────────────────────────────────────────────────
   DAILY SUMMARY
───────────────────────────────────────────────────────── */
exports.dailySummary = async (req, res, next) => {
  try {
    const { date, branch_id } = req.query;
    const reportDate = date || new Date().toISOString().split('T')[0];
    const bId = branch_id || req.user.branch_id;

    const [cwStats] = await sequelize.query(
      `SELECT
         COUNT(*) AS total_transactions,
         COALESCE(SUM(total_amount), 0) AS total_revenue,
         COALESCE(SUM(amount_paid), 0) AS total_collected,
         COALESCE(SUM(balance), 0) AS total_outstanding,
         COUNT(CASE WHEN payment_status='PAID'    THEN 1 END) AS paid_count,
         COUNT(CASE WHEN payment_status='UNPAID'  THEN 1 END) AS unpaid_count,
         COUNT(CASE WHEN payment_status='PARTIAL' THEN 1 END) AS partial_count,
         COUNT(CASE WHEN is_free_wash=1           THEN 1 END) AS free_wash_count
       FROM vehicle_transactions
       WHERE branch_id = :bId AND DATE(transaction_date) = :date AND deleted_at IS NULL`,
      { replacements: { bId, date: reportDate }, type: sequelize.QueryTypes.SELECT }
    );

    const [cpStats] = await sequelize.query(
      `SELECT
         COUNT(*) AS total_jobs,
         COALESCE(SUM(total_amount), 0) AS total_revenue,
         COALESCE(SUM(amount_paid), 0) AS total_collected,
         COALESCE(SUM(balance), 0) AS total_outstanding
       FROM carpet_jobs
       WHERE branch_id = :bId AND DATE(job_date) = :date AND deleted_at IS NULL`,
      { replacements: { bId, date: reportDate }, type: sequelize.QueryTypes.SELECT }
    );

    const payBreakdown = await sequelize.query(
      `SELECT payment_method, COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count
       FROM payments
       WHERE branch_id = :bId AND DATE(payment_date) = :date AND deleted_at IS NULL
       GROUP BY payment_method`,
      { replacements: { bId, date: reportDate }, type: sequelize.QueryTypes.SELECT }
    );

    const [deposits] = await sequelize.query(
      `SELECT COALESCE(SUM(amount), 0) AS total_deposited, COUNT(*) AS deposit_count
       FROM cash_deposits
       WHERE branch_id = :bId AND DATE(deposit_date) = :date AND deleted_at IS NULL`,
      { replacements: { bId, date: reportDate }, type: sequelize.QueryTypes.SELECT }
    );

    // Hourly breakdown (carwash)
    const hourly = await sequelize.query(
      `SELECT HOUR(transaction_date) AS hour,
              COUNT(*) AS count,
              COALESCE(SUM(total_amount), 0) AS revenue
       FROM vehicle_transactions
       WHERE branch_id = :bId AND DATE(transaction_date) = :date AND deleted_at IS NULL
       GROUP BY HOUR(transaction_date)
       ORDER BY hour`,
      { replacements: { bId, date: reportDate }, type: sequelize.QueryTypes.SELECT }
    );

    res.json({
      success: true,
      data: {
        date:              reportDate,
        branch_id:         bId,
        carwash:           cwStats,
        carpet:            cpStats,
        payment_breakdown: payBreakdown,
        cash_deposited:    deposits,
        hourly_breakdown:  hourly
      }
    });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   ATTENDANT PERFORMANCE REPORT
───────────────────────────────────────────────────────── */
exports.attendantPerformance = async (req, res, next) => {
  try {
    const { branch_id, date_from, date_to } = req.query;
    const bId = branch_id || req.user.branch_id;
    if (!date_from || !date_to)
      return res.status(400).json({ success: false, message: 'date_from and date_to required' });

    const rows = await sequelize.query(
      `SELECT u.id, CONCAT(u.first_name, ' ', u.last_name) AS name, u.phone,
              COUNT(DISTINCT ta.transaction_service_line_id) AS cw_services,
              COALESCE(SUM(ta.commission_amount), 0) AS cw_commission,
              SUM(CASE WHEN ta.commission_status='CLEARED' THEN ta.commission_amount ELSE 0 END) AS cw_cleared,
              SUM(CASE WHEN ta.commission_status='PENDING' THEN ta.commission_amount ELSE 0 END) AS cw_pending,
              (SELECT COUNT(DISTINCT cja.carpet_job_id)
               FROM carpet_job_attendants cja
               JOIN carpet_jobs cj ON cja.carpet_job_id = cj.id
               WHERE cja.attendant_id = u.id AND DATE(cj.job_date) BETWEEN :df AND :dt) AS carpet_jobs,
              (SELECT COALESCE(SUM(cja2.commission_amount), 0)
               FROM carpet_job_attendants cja2
               JOIN carpet_jobs cj2 ON cja2.carpet_job_id = cj2.id
               WHERE cja2.attendant_id = u.id AND DATE(cj2.job_date) BETWEEN :df AND :dt) AS carpet_commission
       FROM users u
       LEFT JOIN transaction_attendants ta ON u.id = ta.attendant_id
       LEFT JOIN transaction_service_lines tsl ON ta.transaction_service_line_id = tsl.id
       LEFT JOIN vehicle_transactions vt ON tsl.transaction_id = vt.id
         AND DATE(vt.transaction_date) BETWEEN :df AND :dt
       WHERE u.branch_id = :bId AND u.role = 'ATTENDANT' AND u.is_active = 1
       GROUP BY u.id, u.first_name, u.last_name, u.phone
       ORDER BY cw_commission DESC`,
      { replacements: { bId, df: date_from, dt: date_to }, type: sequelize.QueryTypes.SELECT }
    );

    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   CASH RECONCILIATION
───────────────────────────────────────────────────────── */
exports.cashReconciliation = async (req, res, next) => {
  try {
    const { branch_id, date } = req.query;
    const bId  = branch_id || req.user.branch_id;
    const rDate = date || new Date().toISOString().split('T')[0];

    const [cashIn] = await sequelize.query(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS transactions
       FROM payments WHERE branch_id = :bId AND payment_method='CASH' AND DATE(payment_date) = :d AND deleted_at IS NULL`,
      { replacements: { bId, d: rDate }, type: sequelize.QueryTypes.SELECT }
    );
    const [deposited] = await sequelize.query(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS deposits
       FROM cash_deposits WHERE branch_id = :bId AND DATE(deposit_date) = :d AND deleted_at IS NULL`,
      { replacements: { bId, d: rDate }, type: sequelize.QueryTypes.SELECT }
    );

    const pending = parseFloat(cashIn.total) - parseFloat(deposited.total);
    res.json({
      success: true,
      data: {
        date:             rDate,
        branch_id:        bId,
        cash_received:    parseFloat(cashIn.total),
        cash_transactions: parseInt(cashIn.transactions),
        deposited:        parseFloat(deposited.total),
        deposit_count:    parseInt(deposited.deposits),
        pending_deposit:  pending,
        is_balanced:      Math.abs(pending) < 1
      }
    });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   VEHICLE BALANCE REPORT (outstanding + credit)
───────────────────────────────────────────────────────── */
exports.vehicleBalances = async (req, res, next) => {
  try {
    const { branch_id } = req.query;
    const bId = branch_id || req.user.branch_id;

    const rows = await sequelize.query(
      `SELECT v.registration_number, vm.name AS model,
              COALESCE(SUM(vt.balance), 0) AS total_outstanding,
              COUNT(CASE WHEN vt.payment_status IN ('UNPAID','PARTIAL') THEN 1 END) AS open_txns,
              v.current_balance AS credit_balance,
              v.loyalty_washes, v.loyalty_free_pending
       FROM vehicles v
       JOIN vehicle_models vm ON v.vehicle_model_id = vm.id
       LEFT JOIN vehicle_transactions vt ON v.id = vt.vehicle_id
         AND vt.payment_status IN ('UNPAID','PARTIAL') AND vt.branch_id = :bId
       WHERE v.id IN (SELECT DISTINCT vehicle_id FROM vehicle_transactions WHERE branch_id = :bId)
       GROUP BY v.id, v.registration_number, vm.name, v.current_balance, v.loyalty_washes, v.loyalty_free_pending
       HAVING total_outstanding > 0 OR credit_balance > 0
       ORDER BY total_outstanding DESC`,
      { replacements: { bId }, type: sequelize.QueryTypes.SELECT }
    );

    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   STOCK USAGE REPORT
───────────────────────────────────────────────────────── */
exports.stockUsageReport = async (req, res, next) => {
  try {
    const { branch_id, date_from, date_to } = req.query;
    const bId = branch_id || req.user.branch_id;

    const usage = await sequelize.query(
      `SELECT sc.name, sc.category, sc.unit,
              sc.opening_quantity, sc.current_quantity,
              sc.opening_quantity - sc.current_quantity AS total_used,
              sc.status, sc.opened_at, sc.finished_at,
              COALESCE(ul.usage_events, 0) AS usage_events
       FROM stock_consumables sc
       LEFT JOIN (
         SELECT consumable_id, COUNT(*) AS usage_events
         FROM stock_usage_logs
         WHERE (:df IS NULL OR DATE(recorded_at) >= :df)
           AND (:dt IS NULL OR DATE(recorded_at) <= :dt)
         GROUP BY consumable_id
       ) ul ON sc.id = ul.consumable_id
       WHERE sc.branch_id = :bId AND sc.deleted_at IS NULL
       ORDER BY sc.status ASC, sc.opened_at DESC`,
      {
        replacements: { bId, df: date_from || null, dt: date_to || null },
        type: sequelize.QueryTypes.SELECT
      }
    );

    res.json({ success: true, data: usage });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   PETTY CASH REPORT
───────────────────────────────────────────────────────── */
exports.pettyCashReport = async (req, res, next) => {
  try {
    const { branch_id, date_from, date_to } = req.query;
    const bId = branch_id || req.user.branch_id;

    const where = [`branch_id = :bId`, `deleted_at IS NULL`];
    if (date_from) where.push(`DATE(recorded_at) >= :df`);
    if (date_to)   where.push(`DATE(recorded_at) <= :dt`);

    const entries = await sequelize.query(
      `SELECT pc.*, u.first_name, u.last_name
       FROM petty_cash pc
       JOIN users u ON pc.recorded_by = u.id
       WHERE ${where.join(' AND ')}
       ORDER BY pc.recorded_at DESC`,
      { replacements: { bId, df: date_from, dt: date_to }, type: sequelize.QueryTypes.SELECT }
    );

    const [summary] = await sequelize.query(
      `SELECT
         COALESCE(SUM(CASE WHEN type='CREDIT'  THEN amount ELSE 0 END), 0) AS total_credits,
         COALESCE(SUM(CASE WHEN type='EXPENSE' THEN amount ELSE 0 END), 0) AS total_expenses
       FROM petty_cash
       WHERE branch_id = :bId AND deleted_at IS NULL
         ${date_from ? 'AND DATE(recorded_at) >= :df' : ''}
         ${date_to   ? 'AND DATE(recorded_at) <= :dt' : ''}`,
      { replacements: { bId, df: date_from, dt: date_to }, type: sequelize.QueryTypes.SELECT }
    );

    res.json({
      success: true,
      data: {
        entries,
        total_credits:  parseFloat(summary.total_credits),
        total_expenses: parseFloat(summary.total_expenses),
        balance:        parseFloat(summary.total_credits) - parseFloat(summary.total_expenses)
      }
    });
  } catch (err) { next(err); }
};

/* ─────────────────────────────────────────────────────────
   COMMISSION REPORT (for payroll admin / director)
───────────────────────────────────────────────────────── */
exports.commissionReport = async (req, res, next) => {
  try {
    const { branch_id, date_from, date_to, attendant_id } = req.query;
    const bId = branch_id || req.user.branch_id;

    const attFilter = attendant_id ? 'AND u.id = :attId' : '';
    const rows = await sequelize.query(
      `SELECT u.id, CONCAT(u.first_name, ' ', u.last_name) AS name,
              s.name AS service, tsl.unit_price, ta.commission_amount, ta.commission_status,
              DATE(vt.transaction_date) AS txn_date, v.registration_number
       FROM transaction_attendants ta
       JOIN transaction_service_lines tsl ON ta.transaction_service_line_id = tsl.id
       JOIN vehicle_transactions vt ON tsl.transaction_id = vt.id
       JOIN services s ON tsl.service_id = s.id
       JOIN vehicles v ON vt.vehicle_id = v.id
       JOIN users u ON ta.attendant_id = u.id
       WHERE u.branch_id = :bId ${attFilter}
         ${date_from ? 'AND DATE(vt.transaction_date) >= :df' : ''}
         ${date_to   ? 'AND DATE(vt.transaction_date) <= :dt' : ''}
       ORDER BY vt.transaction_date DESC`,
      { replacements: { bId, attId: attendant_id, df: date_from, dt: date_to }, type: sequelize.QueryTypes.SELECT }
    );

    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};
