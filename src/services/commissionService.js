'use strict';
const { sequelize, TransactionAttendant, CarpetJobAttendant, AttendantLedger } = require('../models');

/**
 * Calculate commission for a service line.
 * commission = price × 25% ÷ attendant_count
 * If no attendants assigned, commission is held unassigned.
 */
const calculateCommission = (price, attendantCount) => {
  const total = Math.round(parseFloat(price) * 0.25 * 100) / 100;
  const perAttendant = attendantCount > 0
    ? Math.round((total / attendantCount) * 100) / 100
    : 0;
  return { total, perAttendant };
};

/**
 * Recalculate and update running balance for an attendant's ledger.
 * Called after any insert/update to attendant_ledger.
 */
const recalcLedgerBalance = async (attendantId, t) => {
  const entries = await AttendantLedger.findAll({
    where: { attendant_id: attendantId },
    order: [['entry_date', 'ASC'], ['id', 'ASC']],
    transaction: t
  });
  let running = 0;
  for (const entry of entries) {
    running += parseFloat(entry.credit) - parseFloat(entry.debit);
    await entry.update({ balance: running }, { transaction: t });
  }
  return running;
};

/**
 * Clear commissions for all attendants on a carwash transaction (called on payment).
 * Creates a ledger CREDIT entry for each attendant per service line.
 */
const clearCommissionsForTransaction = async (transactionId, t) => {
  const rows = await sequelize.query(
    `SELECT ta.id, ta.attendant_id, ta.commission_amount, tsl.transaction_id,
            s.name as service_name
     FROM transaction_attendants ta
     JOIN transaction_service_lines tsl ON ta.transaction_service_line_id = tsl.id
     JOIN services s ON tsl.service_id = s.id
     WHERE tsl.transaction_id = ? AND ta.commission_status = 'PENDING'`,
    { replacements: [transactionId], type: sequelize.QueryTypes.SELECT, transaction: t }
  );

  const affectedAttendants = new Set();
  for (const row of rows) {
    await TransactionAttendant.update(
      { commission_status: 'CLEARED' },
      { where: { id: row.id }, transaction: t }
    );
    await AttendantLedger.create({
      attendant_id:   row.attendant_id,
      entry_date:     new Date(),
      description:    `Commission – ${row.service_name} (Carwash #${transactionId})`,
      debit:          0,
      credit:         parseFloat(row.commission_amount),
      balance:        0,  // will be corrected by recalcLedgerBalance
      reference_type: 'CARWASH_COMMISSION',
      reference_id:   transactionId
    }, { transaction: t });
    affectedAttendants.add(row.attendant_id);
  }

  // Recalculate running balance for each affected attendant
  for (const attId of affectedAttendants) {
    await recalcLedgerBalance(attId, t);
  }
};

/**
 * Clear commissions for a carpet job (called on full payment).
 */
const clearCommissionsForCarpetJob = async (carpetJobId, t) => {
  const rows = await CarpetJobAttendant.findAll({
    where: { carpet_job_id: carpetJobId, commission_status: 'PENDING' },
    transaction: t,
    include: [{ model: require('../models').User, as: 'attendant', attributes: ['id','first_name','last_name'] }]
  });

  const affectedAttendants = new Set();
  for (const row of rows) {
    await row.update({ commission_status: 'CLEARED' }, { transaction: t });
    await AttendantLedger.create({
      attendant_id:   row.attendant_id,
      entry_date:     new Date(),
      description:    `Commission – Carpet Job #${carpetJobId}`,
      debit:          0,
      credit:         parseFloat(row.commission_amount),
      balance:        0,
      reference_type: 'CARPET_COMMISSION',
      reference_id:   carpetJobId
    }, { transaction: t });
    affectedAttendants.add(row.attendant_id);
  }

  for (const attId of affectedAttendants) {
    await recalcLedgerBalance(attId, t);
  }
};

/**
 * Get attendant commission summary (pending + cleared + paid).
 */
const getAttendantCommissionSummary = async (attendantId) => {
  const [rows] = await sequelize.query(
    `SELECT
       COALESCE(SUM(CASE WHEN commission_status='PENDING'  THEN commission_amount ELSE 0 END), 0) AS pending,
       COALESCE(SUM(CASE WHEN commission_status='CLEARED'  THEN commission_amount ELSE 0 END), 0) AS cleared,
       COALESCE(SUM(CASE WHEN commission_status='PAID'     THEN commission_amount ELSE 0 END), 0) AS paid,
       COALESCE(SUM(commission_amount), 0) AS total
     FROM (
       SELECT ta.commission_amount, ta.commission_status
       FROM transaction_attendants ta WHERE ta.attendant_id = ?
       UNION ALL
       SELECT cja.commission_amount, cja.commission_status
       FROM carpet_job_attendants cja WHERE cja.attendant_id = ?
     ) all_commissions`,
    { replacements: [attendantId, attendantId], type: sequelize.QueryTypes.SELECT }
  );
  return rows;
};

module.exports = {
  calculateCommission,
  clearCommissionsForTransaction,
  clearCommissionsForCarpetJob,
  recalcLedgerBalance,
  getAttendantCommissionSummary
};
