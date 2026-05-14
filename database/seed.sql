-- ═══════════════════════════════════════════════════════════════════
-- Seed Data — Lex Car & Carpet Cleaners
-- ═══════════════════════════════════════════════════════════════════
USE lex_carwash_db;

-- Branches
INSERT INTO branches (name, location, mpesa_cw_paybill, mpesa_cp_paybill) VALUES
  ('Lower Kabete Carwash',  'Lower Kabete, Nairobi',  '4168143',  '4141576'),
  ('Kamuti-ini Carwash',    'Kamuti-ini, Nairobi',    '41681431', NULL)
ON DUPLICATE KEY UPDATE name=VALUES(name);

-- Vehicle Models
INSERT INTO vehicle_models (name) VALUES
  ('Saloon'), ('SUV'), ('Mini SUV'), ('Van'), ('Bus'), ('Pickup'),
  ('Motorbike'), ('Bicycle'), ('Lorry')
ON DUPLICATE KEY UPDATE name=VALUES(name);

-- Carwash Services
INSERT INTO services (name, description, service_type) VALUES
  ('Normal Wash',         'Standard exterior wash',              'CARWASH'),
  ('Executive Body Wash', 'Premium exterior wash with wax',      'CARWASH'),
  ('Engine Wash',         'Engine bay cleaning',                 'CARWASH'),
  ('Under Wash',          'Underbody wash',                      'CARWASH'),
  ('Buffing',             'Paint surface buffing',               'CARWASH'),
  ('Vacuum',              'Interior vacuum cleaning',            'CARWASH'),
  ('Full Detail',         'Complete interior + exterior detail', 'CARWASH')
ON DUPLICATE KEY UPDATE name=VALUES(name);

-- Service Pricing (service × vehicle_model matrix)
-- Normal Wash
INSERT INTO service_pricing (service_id, vehicle_model_id, price) VALUES
  (1,1,300), (1,2,400), (1,3,350), (1,4,500), (1,5,1500), (1,6,500), (1,7,150), (1,8,100), (1,9,2000)
ON DUPLICATE KEY UPDATE price=VALUES(price);
-- Executive Body Wash
INSERT INTO service_pricing (service_id, vehicle_model_id, price) VALUES
  (2,1,500), (2,2,700), (2,3,600), (2,4,800), (2,5,2500), (2,6,800), (2,7,250)
ON DUPLICATE KEY UPDATE price=VALUES(price);
-- Engine Wash
INSERT INTO service_pricing (service_id, vehicle_model_id, price) VALUES
  (3,1,500), (3,2,600), (3,3,550), (3,4,700), (3,5,1500), (3,6,700)
ON DUPLICATE KEY UPDATE price=VALUES(price);
-- Under Wash
INSERT INTO service_pricing (service_id, vehicle_model_id, price) VALUES
  (4,1,300), (4,2,400), (4,3,350), (4,4,500), (4,5,1000), (4,6,500)
ON DUPLICATE KEY UPDATE price=VALUES(price);
-- Buffing
INSERT INTO service_pricing (service_id, vehicle_model_id, price) VALUES
  (5,1,400), (5,2,600), (5,3,500), (5,4,700), (5,5,2000), (5,6,700)
ON DUPLICATE KEY UPDATE price=VALUES(price);
-- Vacuum
INSERT INTO service_pricing (service_id, vehicle_model_id, price) VALUES
  (6,1,200), (6,2,300), (6,3,250), (6,4,400), (6,5,1000), (6,6,400)
ON DUPLICATE KEY UPDATE price=VALUES(price);
-- Full Detail
INSERT INTO service_pricing (service_id, vehicle_model_id, price) VALUES
  (7,1,1500), (7,2,2000), (7,3,1700), (7,4,2500), (7,5,6000), (7,6,2500)
ON DUPLICATE KEY UPDATE price=VALUES(price);

-- Default admin user (password: Admin@123)
-- bcrypt hash of 'Admin@123' with 12 rounds
INSERT INTO users (branch_id, first_name, last_name, phone, email, password_hash, role) VALUES
  (1, 'Lex', 'Admin', '0700000000', 'admin@lexcarwash.co.ke',
   '$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewKqCJFl9N8WK7Ky', 'DIRECTOR')
ON DUPLICATE KEY UPDATE phone=VALUES(phone);
