'use strict';
const { sequelize } = require('../config/database');
const { DataTypes } = require('sequelize');

/* ═══════════════════════════════════════════════════════
   CORE MODELS
═══════════════════════════════════════════════════════ */
const Branch = sequelize.define('Branch', {
  id:                      { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name:                    { type: DataTypes.STRING(100), allowNull: false },
  location:                { type: DataTypes.STRING(200) },
  is_active:               { type: DataTypes.BOOLEAN, defaultValue: true },
  mpesa_cw_paybill:        { type: DataTypes.STRING(20) },
  mpesa_cw_consumer_key:   { type: DataTypes.TEXT },
  mpesa_cw_consumer_secret:{ type: DataTypes.TEXT },
  mpesa_cw_passkey:        { type: DataTypes.TEXT },
  mpesa_cp_paybill:        { type: DataTypes.STRING(20) },
  mpesa_cp_consumer_key:   { type: DataTypes.TEXT },
  mpesa_cp_consumer_secret:{ type: DataTypes.TEXT },
  mpesa_cp_passkey:        { type: DataTypes.TEXT }
}, { tableName: 'branches' });

const User = sequelize.define('User', {
  id:              { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  branch_id:       { type: DataTypes.INTEGER },
  first_name:      { type: DataTypes.STRING(50), allowNull: false },
  last_name:       { type: DataTypes.STRING(50), allowNull: false },
  email:           { type: DataTypes.STRING(100), unique: true },
  phone:           { type: DataTypes.STRING(20), allowNull: false, unique: true },
  password_hash:   { type: DataTypes.STRING(255), allowNull: false },
  role:            { type: DataTypes.ENUM('DIRECTOR','OPS_MANAGER','PAYROLL_ADMIN','SUPERVISOR','ATTENDANT'), allowNull: false },
  is_active:       { type: DataTypes.BOOLEAN, defaultValue: true },
  commission_rate: { type: DataTypes.DECIMAL(5,2), defaultValue: 25.00 },
  national_id:     { type: DataTypes.STRING(20) },
  kra_pin:         { type: DataTypes.STRING(20) },
  bank_account:    { type: DataTypes.STRING(30) }
}, { tableName: 'users' });

const VehicleModel = sequelize.define('VehicleModel', {
  id:        { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name:      { type: DataTypes.STRING(50), allowNull: false, unique: true },
  is_active: { type: DataTypes.BOOLEAN, defaultValue: true }
}, { tableName: 'vehicle_models' });

const Service = sequelize.define('Service', {
  id:           { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name:         { type: DataTypes.STRING(100), allowNull: false },
  description:  { type: DataTypes.TEXT },
  service_type: { type: DataTypes.ENUM('CARWASH','CARPET'), defaultValue: 'CARWASH' },
  is_active:    { type: DataTypes.BOOLEAN, defaultValue: true }
}, { tableName: 'services' });

const ServicePricing = sequelize.define('ServicePricing', {
  id:               { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  service_id:       { type: DataTypes.INTEGER, allowNull: false },
  vehicle_model_id: { type: DataTypes.INTEGER, allowNull: false },
  price:            { type: DataTypes.DECIMAL(10,2), allowNull: false }
}, { tableName: 'service_pricing' });

const Client = sequelize.define('Client', {
  id:                 { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name:               { type: DataTypes.STRING(100), allowNull: false },
  phone:              { type: DataTypes.STRING(20), allowNull: false },
  email:              { type: DataTypes.STRING(100) },
  is_loyalty_member:  { type: DataTypes.BOOLEAN, defaultValue: false },
  loyalty_enrolled_at:{ type: DataTypes.DATE },
  carpet_jobs_count:  { type: DataTypes.INTEGER, defaultValue: 0 },
  carpet_reward_pending: { type: DataTypes.BOOLEAN, defaultValue: false }
}, { tableName: 'clients' });

const Vehicle = sequelize.define('Vehicle', {
  id:                   { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  registration_number:  { type: DataTypes.STRING(20), allowNull: false, unique: true },
  vehicle_model_id:     { type: DataTypes.INTEGER, allowNull: false },
  client_id:            { type: DataTypes.INTEGER },
  current_balance:      { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  loyalty_washes:       { type: DataTypes.INTEGER, defaultValue: 0 },
  loyalty_free_pending: { type: DataTypes.BOOLEAN, defaultValue: false }
}, { tableName: 'vehicles' });

/* ═══════════════════════════════════════════════════════
   TRANSACTIONS
═══════════════════════════════════════════════════════ */
const VehicleTransaction = sequelize.define('VehicleTransaction', {
  id:                     { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  uuid:                   { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, unique: true },
  branch_id:              { type: DataTypes.INTEGER, allowNull: false },
  vehicle_id:             { type: DataTypes.INTEGER, allowNull: false },
  supervisor_id:          { type: DataTypes.INTEGER, allowNull: false },
  transaction_date:       { type: DataTypes.DATE, allowNull: false },
  total_amount:           { type: DataTypes.DECIMAL(10,2), allowNull: false },
  amount_paid:            { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  balance:                { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  payment_status:         { type: DataTypes.ENUM('UNPAID','PARTIAL','PAID'), defaultValue: 'UNPAID' },
  discount_amount:        { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  discount_reason:        { type: DataTypes.TEXT },
  discount_authorized_by: { type: DataTypes.INTEGER },
  is_free_wash:           { type: DataTypes.BOOLEAN, defaultValue: false },
  notes:                  { type: DataTypes.TEXT },
  sync_status:            { type: DataTypes.ENUM('SYNCED','PENDING','CONFLICT'), defaultValue: 'SYNCED' }
}, { tableName: 'vehicle_transactions' });

const TransactionServiceLine = sequelize.define('TransactionServiceLine', {
  id:               { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  transaction_id:   { type: DataTypes.INTEGER, allowNull: false },
  service_id:       { type: DataTypes.INTEGER, allowNull: false },
  vehicle_model_id: { type: DataTypes.INTEGER, allowNull: false },
  unit_price:       { type: DataTypes.DECIMAL(10,2), allowNull: false },
  commission_rate:  { type: DataTypes.DECIMAL(5,2), defaultValue: 25.00 },
  total_commission: { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 }
}, { tableName: 'transaction_service_lines' });

const TransactionAttendant = sequelize.define('TransactionAttendant', {
  id:                          { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  transaction_service_line_id: { type: DataTypes.INTEGER, allowNull: false },
  attendant_id:                { type: DataTypes.INTEGER, allowNull: false },
  commission_amount:           { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  commission_status:           { type: DataTypes.ENUM('PENDING','CLEARED','PAID'), defaultValue: 'PENDING' }
}, { tableName: 'transaction_attendants' });

/* ═══════════════════════════════════════════════════════
   CARPET
═══════════════════════════════════════════════════════ */
const CarpetJob = sequelize.define('CarpetJob', {
  id:              { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  uuid:            { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, unique: true },
  branch_id:       { type: DataTypes.INTEGER, allowNull: false },
  supervisor_id:   { type: DataTypes.INTEGER, allowNull: false },
  client_id:       { type: DataTypes.INTEGER, allowNull: false },
  job_date:        { type: DataTypes.DATE, allowNull: false },
  carpet_type:     { type: DataTypes.ENUM('NORMAL','FLUFFY'), allowNull: false },
  square_footage:  { type: DataTypes.DECIMAL(8,2), allowNull: false },
  price_per_sqft:  { type: DataTypes.DECIMAL(8,2), allowNull: false },
  total_amount:    { type: DataTypes.DECIMAL(10,2), allowNull: false },
  amount_paid:     { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  balance:         { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  payment_status:  { type: DataTypes.ENUM('UNPAID','PARTIAL','PAID'), defaultValue: 'UNPAID' },
  photo_url:       { type: DataTypes.STRING(255) },
  notes:           { type: DataTypes.TEXT },
  sync_status:     { type: DataTypes.ENUM('SYNCED','PENDING','CONFLICT'), defaultValue: 'SYNCED' },
  discount_amount: { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  discount_reason: { type: DataTypes.TEXT }
}, { tableName: 'carpet_jobs' });

const CarpetJobAttendant = sequelize.define('CarpetJobAttendant', {
  id:                { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  carpet_job_id:     { type: DataTypes.INTEGER, allowNull: false },
  attendant_id:      { type: DataTypes.INTEGER, allowNull: false },
  commission_amount: { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  commission_status: { type: DataTypes.ENUM('PENDING','CLEARED','PAID'), defaultValue: 'PENDING' }
}, { tableName: 'carpet_job_attendants' });

/* ═══════════════════════════════════════════════════════
   PAYMENTS
═══════════════════════════════════════════════════════ */
const Payment = sequelize.define('Payment', {
  id:              { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  uuid:            { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, unique: true },
  transaction_id:  { type: DataTypes.INTEGER },
  carpet_job_id:   { type: DataTypes.INTEGER },
  branch_id:       { type: DataTypes.INTEGER, allowNull: false },
  payment_method:  { type: DataTypes.ENUM('CASH','MPESA','CARD','MIXED'), allowNull: false },
  amount:          { type: DataTypes.DECIMAL(10,2), allowNull: false },
  mpesa_reference: { type: DataTypes.STRING(50) },
  mpesa_phone:     { type: DataTypes.STRING(20) },
  mpesa_account:   { type: DataTypes.STRING(50) },
  card_reference:  { type: DataTypes.STRING(50) },
  received_by:     { type: DataTypes.INTEGER, allowNull: false },
  payment_date:    { type: DataTypes.DATE, allowNull: false },
  is_reconciled:   { type: DataTypes.BOOLEAN, defaultValue: false },
  notes:           { type: DataTypes.TEXT }
}, { tableName: 'payments' });

const CashDeposit = sequelize.define('CashDeposit', {
  id:                { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  branch_id:         { type: DataTypes.INTEGER, allowNull: false },
  deposited_by:      { type: DataTypes.INTEGER, allowNull: false },
  deposit_date:      { type: DataTypes.DATE, allowNull: false },
  deposit_reference: { type: DataTypes.STRING(30), allowNull: false },
  amount:            { type: DataTypes.DECIMAL(10,2), allowNull: false },
  notes:             { type: DataTypes.TEXT }
}, { tableName: 'cash_deposits' });

const MpesaCallback = sequelize.define('MpesaCallback', {
  id:                    { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  mpesa_receipt_number:  { type: DataTypes.STRING(50), unique: true },
  transaction_date:      { type: DataTypes.STRING(20) },
  phone_number:          { type: DataTypes.STRING(20) },
  amount:                { type: DataTypes.DECIMAL(10,2) },
  account_reference:     { type: DataTypes.STRING(100) },
  paybill:               { type: DataTypes.STRING(20) },
  transaction_type:      { type: DataTypes.ENUM('CARWASH','CARPET') },
  branch_id:             { type: DataTypes.INTEGER },
  matched_transaction_id:{ type: DataTypes.INTEGER },
  matched_carpet_job_id: { type: DataTypes.INTEGER },
  is_matched:            { type: DataTypes.BOOLEAN, defaultValue: false },
  raw_payload:           { type: DataTypes.JSON }
}, { tableName: 'mpesa_callbacks' });

/* ═══════════════════════════════════════════════════════
   PAYROLL / COMMISSIONS
═══════════════════════════════════════════════════════ */
const AttendantLedger = sequelize.define('AttendantLedger', {
  id:             { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  attendant_id:   { type: DataTypes.INTEGER, allowNull: false },
  entry_date:     { type: DataTypes.DATE, allowNull: false },
  description:    { type: DataTypes.STRING(255), allowNull: false },
  debit:          { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  credit:         { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  balance:        { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  reference_type: { type: DataTypes.STRING(50) },
  reference_id:   { type: DataTypes.INTEGER }
}, { tableName: 'attendant_ledger' });

const Deduction = sequelize.define('Deduction', {
  id:               { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  attendant_id:     { type: DataTypes.INTEGER, allowNull: false },
  deduction_type:   { type: DataTypes.ENUM('ADVANCE','DAMAGE','LOAN','OTHER'), allowNull: false },
  description:      { type: DataTypes.TEXT, allowNull: false },
  total_amount:     { type: DataTypes.DECIMAL(10,2), allowNull: false },
  remaining_amount: { type: DataTypes.DECIMAL(10,2), allowNull: false },
  deduction_method: { type: DataTypes.ENUM('FIXED_DAILY','PERCENTAGE','LUMP_SUM'), allowNull: false },
  deduction_value:  { type: DataTypes.DECIMAL(10,2), allowNull: false },
  is_cleared:       { type: DataTypes.BOOLEAN, defaultValue: false },
  created_by:       { type: DataTypes.INTEGER, allowNull: false }
}, { tableName: 'deductions' });

const PayrollRun = sequelize.define('PayrollRun', {
  id:                { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  branch_id:         { type: DataTypes.INTEGER, allowNull: false },
  period_start:      { type: DataTypes.DATEONLY, allowNull: false },
  period_end:        { type: DataTypes.DATEONLY, allowNull: false },
  processed_by:      { type: DataTypes.INTEGER, allowNull: false },
  total_commissions: { type: DataTypes.DECIMAL(12,2), defaultValue: 0.00 },
  total_deductions:  { type: DataTypes.DECIMAL(12,2), defaultValue: 0.00 },
  total_net_pay:     { type: DataTypes.DECIMAL(12,2), defaultValue: 0.00 },
  status:            { type: DataTypes.ENUM('DRAFT','APPROVED','PAID'), defaultValue: 'DRAFT' }
}, { tableName: 'payroll_runs' });

const PayrollLine = sequelize.define('PayrollLine', {
  id:                { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  payroll_run_id:    { type: DataTypes.INTEGER, allowNull: false },
  attendant_id:      { type: DataTypes.INTEGER, allowNull: false },
  gross_commissions: { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  total_deductions:  { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  net_pay:           { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 }
}, { tableName: 'payroll_lines' });

/* ═══════════════════════════════════════════════════════
   LOYALTY / DISCOUNTS
═══════════════════════════════════════════════════════ */
const LoyaltyReward = sequelize.define('LoyaltyReward', {
  id:                      { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  vehicle_id:              { type: DataTypes.INTEGER },
  client_id:               { type: DataTypes.INTEGER },
  reward_type:             { type: DataTypes.ENUM('FREE_WASH','CARPET_REWARD') },
  washes_at_reward:        { type: DataTypes.INTEGER },
  is_redeemed:             { type: DataTypes.BOOLEAN, defaultValue: false },
  redeemed_at:             { type: DataTypes.DATE },
  redeemed_transaction_id: { type: DataTypes.INTEGER }
}, { tableName: 'loyalty_rewards' });

const Discount = sequelize.define('Discount', {
  id:              { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  transaction_id:  { type: DataTypes.INTEGER },
  carpet_job_id:   { type: DataTypes.INTEGER },
  amount:          { type: DataTypes.DECIMAL(10,2), allowNull: false },
  reason:          { type: DataTypes.TEXT, allowNull: false },
  authorized_by:   { type: DataTypes.INTEGER, allowNull: false }
}, { tableName: 'discounts' });

/* ═══════════════════════════════════════════════════════
   STOCK MANAGEMENT (NEW)
═══════════════════════════════════════════════════════ */
const StockConsumable = sequelize.define('StockConsumable', {
  id:               { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  branch_id:        { type: DataTypes.INTEGER, allowNull: false },
  name:             { type: DataTypes.STRING(100), allowNull: false },
  category:         { type: DataTypes.ENUM('SOAP','DETERGENT','SPRAY','POLISH','WAX','FUEL','OTHER'), allowNull: false },
  unit:             { type: DataTypes.STRING(20), defaultValue: 'unit' },
  opening_quantity: { type: DataTypes.DECIMAL(10,3), allowNull: false },
  current_quantity: { type: DataTypes.DECIMAL(10,3), defaultValue: 0.000 },
  status:           { type: DataTypes.ENUM('OPEN','FINISHED'), defaultValue: 'OPEN' },
  opened_at:        { type: DataTypes.DATE, allowNull: false },
  finished_at:      { type: DataTypes.DATE },
  added_by:         { type: DataTypes.INTEGER, allowNull: false },
  notes:            { type: DataTypes.TEXT }
}, { tableName: 'stock_consumables' });

const StockUsageLog = sequelize.define('StockUsageLog', {
  id:              { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  consumable_id:   { type: DataTypes.INTEGER, allowNull: false },
  amount_used:     { type: DataTypes.DECIMAL(10,3), allowNull: false },
  note:            { type: DataTypes.STRING(255) },
  recorded_by:     { type: DataTypes.INTEGER, allowNull: false },
  recorded_at:     { type: DataTypes.DATE, allowNull: false }
}, { tableName: 'stock_usage_logs' });

const StockEquipment = sequelize.define('StockEquipment', {
  id:               { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  branch_id:        { type: DataTypes.INTEGER, allowNull: false },
  name:             { type: DataTypes.STRING(100), allowNull: false },
  type:             { type: DataTypes.ENUM('VACUUM_MACHINE','PRESSURE_WASHER','POLISHER','MOTORBIKE','VEHICLE','HOSE','OTHER'), allowNull: false },
  serial_number:    { type: DataTypes.STRING(50) },
  status:           { type: DataTypes.ENUM('AVAILABLE','ASSIGNED','MAINTENANCE','OUT_OF_SERVICE'), defaultValue: 'AVAILABLE' },
  assigned_to_id:   { type: DataTypes.INTEGER },
  assigned_at:      { type: DataTypes.DATE },
  notes:            { type: DataTypes.TEXT },
  added_by:         { type: DataTypes.INTEGER, allowNull: false }
}, { tableName: 'stock_equipment' });

const StockAssignment = sequelize.define('StockAssignment', {
  id:             { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  equipment_id:   { type: DataTypes.INTEGER, allowNull: false },
  attendant_id:   { type: DataTypes.INTEGER, allowNull: false },
  branch_id:      { type: DataTypes.INTEGER, allowNull: false },
  assigned_by:    { type: DataTypes.INTEGER, allowNull: false },
  assigned_at:    { type: DataTypes.DATE, allowNull: false },
  returned_at:    { type: DataTypes.DATE },
  status:         { type: DataTypes.ENUM('ASSIGNED','RETURNED'), defaultValue: 'ASSIGNED' },
  notes:          { type: DataTypes.TEXT }
}, { tableName: 'stock_assignments' });

/* ═══════════════════════════════════════════════════════
   PETTY CASH (NEW)
═══════════════════════════════════════════════════════ */
const PettyCash = sequelize.define('PettyCash', {
  id:          { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  branch_id:   { type: DataTypes.INTEGER, allowNull: false },
  type:        { type: DataTypes.ENUM('EXPENSE','CREDIT'), allowNull: false },
  amount:      { type: DataTypes.DECIMAL(10,2), allowNull: false },
  description: { type: DataTypes.STRING(255), allowNull: false },
  category:    { type: DataTypes.ENUM('FUEL','SUPPLIES','MAINTENANCE','FOOD','TRANSPORT','UTILITIES','OTHER'), allowNull: false },
  receipt_ref: { type: DataTypes.STRING(50) },
  recorded_by: { type: DataTypes.INTEGER, allowNull: false },
  recorded_at: { type: DataTypes.DATE, allowNull: false }
}, { tableName: 'petty_cash' });

/* ═══════════════════════════════════════════════════════
   MISC
═══════════════════════════════════════════════════════ */
const SmsLog = sequelize.define('SmsLog', {
  id:                { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  phone:             { type: DataTypes.STRING(20), allowNull: false },
  message:           { type: DataTypes.TEXT, allowNull: false },
  status:            { type: DataTypes.ENUM('SENT','FAILED','PENDING'), defaultValue: 'PENDING' },
  provider_response: { type: DataTypes.JSON },
  reference_type:    { type: DataTypes.STRING(50) },
  reference_id:      { type: DataTypes.INTEGER }
}, { tableName: 'sms_logs' });

const RefreshToken = sequelize.define('RefreshToken', {
  id:         { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id:    { type: DataTypes.INTEGER, allowNull: false },
  token:      { type: DataTypes.TEXT, allowNull: false },
  expires_at: { type: DataTypes.DATE, allowNull: false },
  is_revoked: { type: DataTypes.BOOLEAN, defaultValue: false }
}, { tableName: 'refresh_tokens' });

// ── Savings Module ─────────────────────────────────────────────
/**
 * SavingsAccount — one per attendant (or multiple named pots)
 * e.g. "House Savings", "Emergency Fund", "School Fees"
 */
const SavingsAccount = sequelize.define('SavingsAccount', {
  id:           { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  attendant_id: { type: DataTypes.INTEGER, allowNull: false },
  branch_id:    { type: DataTypes.INTEGER, allowNull: false },
  name:         { type: DataTypes.STRING(100), allowNull: false },
  description:  { type: DataTypes.TEXT },
  status:       { type: DataTypes.ENUM('ACTIVE','PAUSED','CLOSED'), defaultValue: 'ACTIVE' },
  auto_deduct_enabled: { type: DataTypes.BOOLEAN, defaultValue: false },
  auto_deduct_type:    { type: DataTypes.ENUM('FIXED','PERCENTAGE'), defaultValue: 'FIXED' },
  auto_deduct_value:   { type: DataTypes.DECIMAL(10,2), defaultValue: 0.00 },
  balance:         { type: DataTypes.DECIMAL(12,2), defaultValue: 0.00 },
  total_saved:     { type: DataTypes.DECIMAL(12,2), defaultValue: 0.00 },
  total_withdrawn: { type: DataTypes.DECIMAL(12,2), defaultValue: 0.00 },
  goal_amount:  { type: DataTypes.DECIMAL(12,2) },
  goal_name:    { type: DataTypes.STRING(100) },
  created_by:   { type: DataTypes.INTEGER, allowNull: false }
}, { tableName: 'savings_accounts', paranoid: true });

/**
 * SavingsTransaction — every credit/debit to a savings account
 * Types: DEDUCTION (auto from payroll), DEPOSIT (manual top-up),
 *        WITHDRAWAL, ADJUSTMENT (correction by admin)
 */
const SavingsTransaction = sequelize.define('SavingsTransaction', {
  id:                 { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  savings_account_id: { type: DataTypes.INTEGER, allowNull: false },
  attendant_id:       { type: DataTypes.INTEGER, allowNull: false },
  branch_id:          { type: DataTypes.INTEGER, allowNull: false },
  type:               { type: DataTypes.ENUM('DEDUCTION','DEPOSIT','WITHDRAWAL','ADJUSTMENT'), allowNull: false },
  amount:             { type: DataTypes.DECIMAL(10,2), allowNull: false },
  balance_after:      { type: DataTypes.DECIMAL(12,2), allowNull: false },
  description:        { type: DataTypes.STRING(255), allowNull: false },
  reference_type:     { type: DataTypes.STRING(50) },
  reference_id:       { type: DataTypes.INTEGER },
  recorded_by:        { type: DataTypes.INTEGER, allowNull: false },
  recorded_at:        { type: DataTypes.DATE, allowNull: false }
}, { tableName: 'savings_transactions', paranoid: true });


/* ═══════════════════════════════════════════════════════
   ASSOCIATIONS
═══════════════════════════════════════════════════════ */
Branch.hasMany(User, { foreignKey: 'branch_id' });
User.belongsTo(Branch, { foreignKey: 'branch_id' });

VehicleModel.hasMany(Vehicle, { foreignKey: 'vehicle_model_id' });
Vehicle.belongsTo(VehicleModel, { foreignKey: 'vehicle_model_id' });

Client.hasMany(Vehicle, { foreignKey: 'client_id' });
Vehicle.belongsTo(Client, { foreignKey: 'client_id' });
Client.hasMany(CarpetJob, { foreignKey: 'client_id' });

Service.hasMany(ServicePricing, { foreignKey: 'service_id' });
ServicePricing.belongsTo(Service, { foreignKey: 'service_id' });
ServicePricing.belongsTo(VehicleModel, { foreignKey: 'vehicle_model_id' });

Vehicle.hasMany(VehicleTransaction, { foreignKey: 'vehicle_id' });
VehicleTransaction.belongsTo(Vehicle, { foreignKey: 'vehicle_id' });
VehicleTransaction.belongsTo(Branch, { foreignKey: 'branch_id' });
VehicleTransaction.belongsTo(User, { as: 'supervisor', foreignKey: 'supervisor_id' });
VehicleTransaction.hasMany(TransactionServiceLine, { foreignKey: 'transaction_id' });
VehicleTransaction.hasMany(Payment, { foreignKey: 'transaction_id' });

TransactionServiceLine.belongsTo(VehicleTransaction, { foreignKey: 'transaction_id' });
TransactionServiceLine.belongsTo(Service, { foreignKey: 'service_id' });
TransactionServiceLine.belongsTo(VehicleModel, { foreignKey: 'vehicle_model_id' });
TransactionServiceLine.hasMany(TransactionAttendant, { foreignKey: 'transaction_service_line_id' });

TransactionAttendant.belongsTo(TransactionServiceLine, { foreignKey: 'transaction_service_line_id' });
TransactionAttendant.belongsTo(User, { as: 'attendant', foreignKey: 'attendant_id' });

CarpetJob.belongsTo(Branch, { foreignKey: 'branch_id' });
CarpetJob.belongsTo(Client, { foreignKey: 'client_id' });
CarpetJob.belongsTo(User, { as: 'supervisor', foreignKey: 'supervisor_id' });
CarpetJob.hasMany(CarpetJobAttendant, { foreignKey: 'carpet_job_id' });
CarpetJob.hasMany(Payment, { foreignKey: 'carpet_job_id' });
CarpetJobAttendant.belongsTo(CarpetJob, { foreignKey: 'carpet_job_id' });
CarpetJobAttendant.belongsTo(User, { as: 'attendant', foreignKey: 'attendant_id' });

Payment.belongsTo(VehicleTransaction, { foreignKey: 'transaction_id' });
Payment.belongsTo(CarpetJob,         { foreignKey: 'carpet_job_id' });
Payment.belongsTo(Branch,            { foreignKey: 'branch_id' });
Payment.belongsTo(User, { as: 'receiver', foreignKey: 'received_by' });

CashDeposit.belongsTo(Branch, { foreignKey: 'branch_id' });
CashDeposit.belongsTo(User, { as: 'depositor', foreignKey: 'deposited_by' });

AttendantLedger.belongsTo(User, { as: 'attendant', foreignKey: 'attendant_id' });
Deduction.belongsTo(User, { as: 'attendant', foreignKey: 'attendant_id' });
Deduction.belongsTo(User, { as: 'creator', foreignKey: 'created_by' });

PayrollRun.hasMany(PayrollLine, { foreignKey: 'payroll_run_id' });
PayrollLine.belongsTo(PayrollRun, { foreignKey: 'payroll_run_id' });
PayrollLine.belongsTo(User, { as: 'attendant', foreignKey: 'attendant_id' });
PayrollRun.belongsTo(Branch, { foreignKey: 'branch_id' });
PayrollRun.belongsTo(User, { as: 'processor', foreignKey: 'processed_by' });

LoyaltyReward.belongsTo(Vehicle, { foreignKey: 'vehicle_id' });
LoyaltyReward.belongsTo(Client,  { foreignKey: 'client_id' });

// Stock associations
StockConsumable.belongsTo(Branch, { foreignKey: 'branch_id' });
StockConsumable.belongsTo(User, { as: 'adder', foreignKey: 'added_by' });
StockConsumable.hasMany(StockUsageLog, { foreignKey: 'consumable_id' });
StockUsageLog.belongsTo(StockConsumable, { foreignKey: 'consumable_id' });
StockUsageLog.belongsTo(User, { as: 'recorder', foreignKey: 'recorded_by' });

StockEquipment.belongsTo(Branch, { foreignKey: 'branch_id' });
StockEquipment.belongsTo(User, { as: 'assignedTo', foreignKey: 'assigned_to_id' });
StockEquipment.hasMany(StockAssignment, { foreignKey: 'equipment_id' });
StockAssignment.belongsTo(StockEquipment, { foreignKey: 'equipment_id' });
StockAssignment.belongsTo(User, { as: 'attendant', foreignKey: 'attendant_id' });
StockAssignment.belongsTo(User, { as: 'assigner', foreignKey: 'assigned_by' });
StockAssignment.belongsTo(Branch, { foreignKey: 'branch_id' });

PettyCash.belongsTo(Branch, { foreignKey: 'branch_id' });
PettyCash.belongsTo(User, { as: 'recorder', foreignKey: 'recorded_by' });

RefreshToken.belongsTo(User, { foreignKey: 'user_id' });
User.hasMany(RefreshToken, { foreignKey: 'user_id' });

SavingsAccount.belongsTo(User,   { foreignKey: 'attendant_id', as: 'attendant' });
SavingsAccount.belongsTo(Branch, { foreignKey: 'branch_id' });
SavingsAccount.hasMany(SavingsTransaction, { foreignKey: 'savings_account_id' });
SavingsTransaction.belongsTo(SavingsAccount, { foreignKey: 'savings_account_id' });
SavingsTransaction.belongsTo(User, { foreignKey: 'attendant_id', as: 'attendant' });
SavingsTransaction.belongsTo(User, { foreignKey: 'recorded_by', as: 'recorder' });

module.exports = {
  sequelize,
  Branch, User, VehicleModel, Service, ServicePricing,
  Client, Vehicle, VehicleTransaction, TransactionServiceLine,
  TransactionAttendant, Payment, CashDeposit, MpesaCallback,
  CarpetJob, CarpetJobAttendant, AttendantLedger, Deduction,
  PayrollRun, PayrollLine, LoyaltyReward, Discount, SmsLog,
  RefreshToken, StockConsumable, StockUsageLog, StockEquipment,
  StockAssignment, PettyCash,
  SavingsAccount, SavingsTransaction
};
