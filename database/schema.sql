-- ═══════════════════════════════════════════════════════════════════════
-- Lex Car & Carpet Cleaners — Complete MySQL Schema v2
-- Timezone: Africa/Nairobi (EAT, UTC+3)
-- ═══════════════════════════════════════════════════════════════════════

SET NAMES utf8mb4;
SET time_zone = '+03:00';

CREATE DATABASE IF NOT EXISTS lex_carwash_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE lex_carwash_db;

-- ────────────────────────────────────────────────────────────────────────
-- BRANCHES
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS branches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  location VARCHAR(200),
  is_active TINYINT(1) DEFAULT 1,
  mpesa_cw_paybill VARCHAR(20),  -- Carwash paybill per branch
  mpesa_cw_consumer_key TEXT,
  mpesa_cw_consumer_secret TEXT,
  mpesa_cw_passkey TEXT,
  mpesa_cp_paybill VARCHAR(20),  -- Carpet paybill per branch
  mpesa_cp_consumer_key TEXT,
  mpesa_cp_consumer_secret TEXT,
  mpesa_cp_passkey TEXT,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- USERS
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT,
  first_name VARCHAR(50) NOT NULL,
  last_name VARCHAR(50) NOT NULL,
  email VARCHAR(100) UNIQUE,
  phone VARCHAR(20) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('DIRECTOR','OPS_MANAGER','PAYROLL_ADMIN','SUPERVISOR','ATTENDANT') NOT NULL,
  is_active TINYINT(1) DEFAULT 1,
  commission_rate DECIMAL(5,2) DEFAULT 25.00,
  national_id VARCHAR(20),
  kra_pin VARCHAR(20),
  bank_account VARCHAR(30),
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  FOREIGN KEY (branch_id) REFERENCES branches(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- VEHICLE MODELS
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vehicle_models (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  is_active TINYINT(1) DEFAULT 1,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- SERVICES & PRICING
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS services (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  service_type ENUM('CARWASH','CARPET') DEFAULT 'CARWASH',
  is_active TINYINT(1) DEFAULT 1,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS service_pricing (
  id INT AUTO_INCREMENT PRIMARY KEY,
  service_id INT NOT NULL,
  vehicle_model_id INT NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  UNIQUE KEY uq_svc_model (service_id, vehicle_model_id),
  FOREIGN KEY (service_id) REFERENCES services(id),
  FOREIGN KEY (vehicle_model_id) REFERENCES vehicle_models(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- CLIENTS
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS clients (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  email VARCHAR(100),
  is_loyalty_member TINYINT(1) DEFAULT 0,
  loyalty_enrolled_at DATETIME,
  carpet_jobs_count INT DEFAULT 0,
  carpet_reward_pending TINYINT(1) DEFAULT 0,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- VEHICLES
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vehicles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  registration_number VARCHAR(20) NOT NULL UNIQUE,
  vehicle_model_id INT NOT NULL,
  client_id INT,
  current_balance DECIMAL(10,2) DEFAULT 0.00,  -- positive = credit (overpaid)
  loyalty_washes INT DEFAULT 0,
  loyalty_free_pending TINYINT(1) DEFAULT 0,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  FOREIGN KEY (vehicle_model_id) REFERENCES vehicle_models(id),
  FOREIGN KEY (client_id) REFERENCES clients(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- VEHICLE TRANSACTIONS
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vehicle_transactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  uuid VARCHAR(36) NOT NULL UNIQUE,
  branch_id INT NOT NULL,
  vehicle_id INT NOT NULL,
  supervisor_id INT NOT NULL,
  transaction_date DATETIME NOT NULL,
  total_amount DECIMAL(10,2) NOT NULL,
  amount_paid DECIMAL(10,2) DEFAULT 0.00,
  balance DECIMAL(10,2) DEFAULT 0.00,
  payment_status ENUM('PENDING','UNPAID','PARTIAL','PAID') DEFAULT 'PENDING',
  discount_amount DECIMAL(10,2) DEFAULT 0.00,
  discount_reason TEXT,
  discount_authorized_by INT,
  is_free_wash TINYINT(1) DEFAULT 0,
  notes TEXT,
  sync_status ENUM('SYNCED','PENDING','CONFLICT') DEFAULT 'SYNCED',
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  INDEX idx_vt_branch_date (branch_id, transaction_date),
  INDEX idx_vt_vehicle (vehicle_id),
  INDEX idx_vt_status (payment_status),
  FOREIGN KEY (branch_id)    REFERENCES branches(id),
  FOREIGN KEY (vehicle_id)   REFERENCES vehicles(id),
  FOREIGN KEY (supervisor_id)REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- TRANSACTION SERVICE LINES
-- Each line = one service. Each line has its own attendant(s).
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS transaction_service_lines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  transaction_id INT NOT NULL,
  service_id INT NOT NULL,
  vehicle_model_id INT NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  commission_rate DECIMAL(5,2) DEFAULT 25.00,
  total_commission DECIMAL(10,2) DEFAULT 0.00,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  FOREIGN KEY (transaction_id) REFERENCES vehicle_transactions(id),
  FOREIGN KEY (service_id) REFERENCES services(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- TRANSACTION ATTENDANTS (per service line)
-- Commission split equally among attendants linked to THAT service
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS transaction_attendants (
  id INT AUTO_INCREMENT PRIMARY KEY,
  transaction_service_line_id INT NOT NULL,
  attendant_id INT NOT NULL,
  commission_amount DECIMAL(10,2) DEFAULT 0.00,
  commission_status ENUM('PENDING','CLEARED','PAID') DEFAULT 'PENDING',
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  INDEX idx_ta_attendant (attendant_id),
  INDEX idx_ta_status (commission_status),
  FOREIGN KEY (transaction_service_line_id) REFERENCES transaction_service_lines(id),
  FOREIGN KEY (attendant_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- PAYMENTS
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  uuid VARCHAR(36) NOT NULL UNIQUE,
  transaction_id INT,
  carpet_job_id INT,
  branch_id INT NOT NULL,
  payment_method ENUM('CASH','MPESA','CARD','MIXED') NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  mpesa_reference VARCHAR(50),
  mpesa_phone VARCHAR(20),
  mpesa_account VARCHAR(50),
  card_reference VARCHAR(50),
  received_by INT NOT NULL,
  payment_date DATETIME NOT NULL,
  is_reconciled TINYINT(1) DEFAULT 0,
  notes TEXT,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  INDEX idx_pay_branch_date (branch_id, payment_date),
  INDEX idx_pay_method (payment_method),
  FOREIGN KEY (branch_id)   REFERENCES branches(id),
  FOREIGN KEY (received_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- CASH DEPOSITS
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cash_deposits (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  deposited_by INT NOT NULL,
  deposit_date DATETIME NOT NULL,
  deposit_reference VARCHAR(30) NOT NULL UNIQUE,
  amount DECIMAL(10,2) NOT NULL,
  notes TEXT,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  FOREIGN KEY (branch_id)   REFERENCES branches(id),
  FOREIGN KEY (deposited_by)REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- M-PESA CALLBACKS
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mpesa_callbacks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mpesa_receipt_number VARCHAR(50) UNIQUE,
  transaction_date VARCHAR(20),
  phone_number VARCHAR(20),
  amount DECIMAL(10,2),
  account_reference VARCHAR(100),
  paybill VARCHAR(20),
  transaction_type ENUM('CARWASH','CARPET'),
  branch_id INT,
  matched_transaction_id INT,
  matched_carpet_job_id INT,
  is_matched TINYINT(1) DEFAULT 0,
  raw_payload JSON,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  INDEX idx_cb_matched (is_matched),
  INDEX idx_cb_type (transaction_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- CARPET JOBS
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS carpet_jobs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  uuid VARCHAR(36) NOT NULL UNIQUE,
  branch_id INT NOT NULL,
  supervisor_id INT NOT NULL,
  client_id INT NOT NULL,
  job_date DATETIME NOT NULL,
  carpet_type ENUM('NORMAL','FLUFFY') NOT NULL,
  square_footage DECIMAL(8,2) NOT NULL,
  price_per_sqft DECIMAL(8,2) NOT NULL,
  total_amount DECIMAL(10,2) NOT NULL,
  amount_paid DECIMAL(10,2) DEFAULT 0.00,
  balance DECIMAL(10,2) DEFAULT 0.00,
  payment_status ENUM('UNPAID','PARTIAL','PAID') DEFAULT 'UNPAID',
  discount_amount DECIMAL(10,2) DEFAULT 0.00,
  discount_reason TEXT,
  photo_url VARCHAR(255),
  notes TEXT,
  sync_status ENUM('SYNCED','PENDING','CONFLICT') DEFAULT 'SYNCED',
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  INDEX idx_cj_branch_date (branch_id, job_date),
  INDEX idx_cj_client (client_id),
  FOREIGN KEY (branch_id)    REFERENCES branches(id),
  FOREIGN KEY (client_id)    REFERENCES clients(id),
  FOREIGN KEY (supervisor_id)REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- CARPET JOB ATTENDANTS (per carpet — each carpet has its own attendant)
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS carpet_job_attendants (
  id INT AUTO_INCREMENT PRIMARY KEY,
  carpet_job_id INT NOT NULL,
  attendant_id INT NOT NULL,
  commission_amount DECIMAL(10,2) DEFAULT 0.00,
  commission_status ENUM('PENDING','CLEARED','PAID') DEFAULT 'PENDING',
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  FOREIGN KEY (carpet_job_id) REFERENCES carpet_jobs(id),
  FOREIGN KEY (attendant_id)  REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- ATTENDANT LEDGER (running balance)
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS attendant_ledger (
  id INT AUTO_INCREMENT PRIMARY KEY,
  attendant_id INT NOT NULL,
  entry_date DATETIME NOT NULL,
  description VARCHAR(255) NOT NULL,
  debit DECIMAL(10,2) DEFAULT 0.00,
  credit DECIMAL(10,2) DEFAULT 0.00,
  balance DECIMAL(10,2) DEFAULT 0.00,
  reference_type VARCHAR(50),
  reference_id INT,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  INDEX idx_al_attendant (attendant_id),
  FOREIGN KEY (attendant_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- DEDUCTIONS
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS deductions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  attendant_id INT NOT NULL,
  deduction_type ENUM('ADVANCE','DAMAGE','LOAN','OTHER') NOT NULL,
  description TEXT NOT NULL,
  total_amount DECIMAL(10,2) NOT NULL,
  remaining_amount DECIMAL(10,2) NOT NULL,
  deduction_method ENUM('FIXED_DAILY','PERCENTAGE','LUMP_SUM') NOT NULL,
  deduction_value DECIMAL(10,2) NOT NULL,
  is_cleared TINYINT(1) DEFAULT 0,
  created_by INT NOT NULL,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  FOREIGN KEY (attendant_id) REFERENCES users(id),
  FOREIGN KEY (created_by)   REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- PAYROLL
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payroll_runs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  processed_by INT NOT NULL,
  total_commissions DECIMAL(12,2) DEFAULT 0.00,
  total_deductions DECIMAL(12,2) DEFAULT 0.00,
  total_net_pay DECIMAL(12,2) DEFAULT 0.00,
  status ENUM('DRAFT','APPROVED','PAID') DEFAULT 'DRAFT',
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  UNIQUE KEY uq_payroll_period (branch_id, period_start, period_end, status),
  FOREIGN KEY (branch_id)    REFERENCES branches(id),
  FOREIGN KEY (processed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payroll_lines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  payroll_run_id INT NOT NULL,
  attendant_id INT NOT NULL,
  gross_commissions DECIMAL(10,2) DEFAULT 0.00,
  total_deductions DECIMAL(10,2) DEFAULT 0.00,
  net_pay DECIMAL(10,2) DEFAULT 0.00,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  FOREIGN KEY (payroll_run_id) REFERENCES payroll_runs(id),
  FOREIGN KEY (attendant_id)   REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- LOYALTY
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS loyalty_rewards (
  id INT AUTO_INCREMENT PRIMARY KEY,
  vehicle_id INT,
  client_id INT,
  reward_type ENUM('FREE_WASH','CARPET_REWARD'),
  washes_at_reward INT,
  is_redeemed TINYINT(1) DEFAULT 0,
  redeemed_at DATETIME,
  redeemed_transaction_id INT,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS discounts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  transaction_id INT,
  carpet_job_id INT,
  amount DECIMAL(10,2) NOT NULL,
  reason TEXT NOT NULL,
  authorized_by INT NOT NULL,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  FOREIGN KEY (authorized_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- STOCK MANAGEMENT (NEW)
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS stock_consumables (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  category ENUM('SOAP','DETERGENT','SPRAY','POLISH','WAX','FUEL','OTHER') NOT NULL,
  unit VARCHAR(20) DEFAULT 'unit',
  opening_quantity DECIMAL(10,3) NOT NULL,
  current_quantity DECIMAL(10,3) DEFAULT 0.000,
  status ENUM('OPEN','FINISHED') DEFAULT 'OPEN',
  opened_at DATETIME NOT NULL,
  finished_at DATETIME,
  added_by INT NOT NULL,
  notes TEXT,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  INDEX idx_sc_branch_status (branch_id, status),
  FOREIGN KEY (branch_id) REFERENCES branches(id),
  FOREIGN KEY (added_by)  REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS stock_usage_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  consumable_id INT NOT NULL,
  amount_used DECIMAL(10,3) NOT NULL,
  note VARCHAR(255),
  recorded_by INT NOT NULL,
  recorded_at DATETIME NOT NULL,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  FOREIGN KEY (consumable_id) REFERENCES stock_consumables(id),
  FOREIGN KEY (recorded_by)   REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS stock_equipment (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  type ENUM('VACUUM_MACHINE','PRESSURE_WASHER','POLISHER','MOTORBIKE','VEHICLE','HOSE','OTHER') NOT NULL,
  serial_number VARCHAR(50),
  status ENUM('AVAILABLE','ASSIGNED','MAINTENANCE','OUT_OF_SERVICE') DEFAULT 'AVAILABLE',
  assigned_to_id INT,
  assigned_at DATETIME,
  notes TEXT,
  added_by INT NOT NULL,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  INDEX idx_se_branch_status (branch_id, status),
  FOREIGN KEY (branch_id)      REFERENCES branches(id),
  FOREIGN KEY (added_by)       REFERENCES users(id),
  FOREIGN KEY (assigned_to_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS stock_assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  equipment_id INT NOT NULL,
  attendant_id INT NOT NULL,
  branch_id INT NOT NULL,
  assigned_by INT NOT NULL,
  assigned_at DATETIME NOT NULL,
  returned_at DATETIME,
  status ENUM('ASSIGNED','RETURNED') DEFAULT 'ASSIGNED',
  notes TEXT,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  INDEX idx_sa_equipment (equipment_id),
  INDEX idx_sa_attendant (attendant_id),
  INDEX idx_sa_status (status),
  FOREIGN KEY (equipment_id) REFERENCES stock_equipment(id),
  FOREIGN KEY (attendant_id) REFERENCES users(id),
  FOREIGN KEY (assigned_by)  REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- PETTY CASH (NEW)
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS petty_cash (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  type ENUM('EXPENSE','CREDIT') NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  description VARCHAR(255) NOT NULL,
  category ENUM('FUEL','SUPPLIES','MAINTENANCE','FOOD','TRANSPORT','UTILITIES','OTHER') NOT NULL,
  receipt_ref VARCHAR(50),
  recorded_by INT NOT NULL,
  recorded_at DATETIME NOT NULL,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  INDEX idx_pc_branch_date (branch_id, recorded_at),
  FOREIGN KEY (branch_id)   REFERENCES branches(id),
  FOREIGN KEY (recorded_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- SMS LOGS
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sms_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  phone VARCHAR(20) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('SENT','FAILED','PENDING') DEFAULT 'PENDING',
  provider_response JSON,
  reference_type VARCHAR(50),
  reference_id INT,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- REFRESH TOKENS
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token TEXT NOT NULL,
  expires_at DATETIME NOT NULL,
  is_revoked TINYINT(1) DEFAULT 0,
  createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt DATETIME,
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ────────────────────────────────────────────────────────────────────────
-- SAVINGS MODULE
-- ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS savings_accounts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  attendant_id INT NOT NULL,
  branch_id    INT NOT NULL,
  name         VARCHAR(100) NOT NULL,
  description  TEXT,
  status       ENUM('ACTIVE','PAUSED','CLOSED') DEFAULT 'ACTIVE',
  -- Auto-deduction from payroll
  auto_deduct_enabled TINYINT(1) DEFAULT 0,
  auto_deduct_type    ENUM('FIXED','PERCENTAGE') DEFAULT 'FIXED',
  auto_deduct_value   DECIMAL(10,2) DEFAULT 0.00,
  -- Running totals
  balance         DECIMAL(12,2) DEFAULT 0.00,
  total_saved     DECIMAL(12,2) DEFAULT 0.00,
  total_withdrawn DECIMAL(12,2) DEFAULT 0.00,
  -- Goal tracking
  goal_amount DECIMAL(12,2),
  goal_name   VARCHAR(100),
  created_by  INT NOT NULL,
  createdAt   DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt   DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt   DATETIME,
  INDEX idx_sa_attendant (attendant_id),
  INDEX idx_sa_branch    (branch_id),
  INDEX idx_sa_status    (status),
  FOREIGN KEY (attendant_id) REFERENCES users(id),
  FOREIGN KEY (branch_id)    REFERENCES branches(id),
  FOREIGN KEY (created_by)   REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS savings_transactions (
  id                 INT AUTO_INCREMENT PRIMARY KEY,
  savings_account_id INT NOT NULL,
  attendant_id       INT NOT NULL,
  branch_id          INT NOT NULL,
  type               ENUM('DEDUCTION','DEPOSIT','WITHDRAWAL','ADJUSTMENT') NOT NULL,
  amount             DECIMAL(10,2) NOT NULL,
  balance_after      DECIMAL(12,2) NOT NULL,
  description        VARCHAR(255) NOT NULL,
  reference_type     VARCHAR(50),
  reference_id       INT,
  recorded_by        INT NOT NULL,
  recorded_at        DATETIME NOT NULL,
  createdAt          DATETIME DEFAULT CURRENT_TIMESTAMP,
  updatedAt          DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deletedAt          DATETIME,
  INDEX idx_st_account   (savings_account_id),
  INDEX idx_st_attendant (attendant_id),
  INDEX idx_st_type      (type),
  INDEX idx_st_date      (recorded_at),
  FOREIGN KEY (savings_account_id) REFERENCES savings_accounts(id),
  FOREIGN KEY (attendant_id)       REFERENCES users(id),
  FOREIGN KEY (recorded_by)        REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_vehicle_transactions_payment_status ON vehicle_transactions(payment_status, balance);
CREATE INDEX idx_vehicle_transactions_branch_id ON vehicle_transactions(branch_id);
CREATE INDEX idx_vehicle_transactions_date ON vehicle_transactions(transaction_date);

CREATE INDEX idx_carpet_jobs_payment_status ON carpet_jobs(payment_status, balance);
CREATE INDEX idx_carpet_jobs_branch_id ON carpet_jobs(branch_id);
CREATE INDEX idx_carpet_jobs_date ON carpet_jobs(job_date);

CREATE INDEX idx_mpesa_callbacks_is_matched ON mpesa_callbacks(is_matched);
CREATE INDEX idx_mpesa_callbacks_transaction_type ON mpesa_callbacks(transaction_type);
