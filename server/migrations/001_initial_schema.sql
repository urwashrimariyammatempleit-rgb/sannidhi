CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  mobile VARCHAR(32) NOT NULL,
  username VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_users_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS user_permissions (
  user_id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_user_permissions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS user_permission_roles (
  user_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  role_key VARCHAR(40) NOT NULL,
  PRIMARY KEY (user_id, role_key),
  CONSTRAINT fk_user_roles_permission FOREIGN KEY (user_id) REFERENCES user_permissions(user_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS user_permission_modules (
  user_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  module_key VARCHAR(80) NOT NULL,
  PRIMARY KEY (user_id, module_key),
  CONSTRAINT fk_user_modules_permission FOREIGN KEY (user_id) REFERENCES user_permissions(user_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE IF NOT EXISTS deities (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  name VARCHAR(240) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_deities_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS nitya_sevas (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  seva_number INT NULL,
  deity_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  seva_name VARCHAR(240) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  token_prefix VARCHAR(80) NOT NULL,
  bhat_seva_payment DECIMAL(14,2) NOT NULL,
  actual_expense DECIMAL(14,2) NOT NULL,
  seva_to_god DECIMAL(14,2) NOT NULL,
  minimum_amount DECIMAL(14,2) NOT NULL,
  ledger_name VARCHAR(240) NOT NULL,
  is_amount_editable BOOLEAN NOT NULL,
  require_sevedar_details BOOLEAN NOT NULL,
  disable_seva_date BOOLEAN NOT NULL,
  is_capping BOOLEAN NOT NULL,
  link_with_inventory BOOLEAN NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_nitya_seva_number (seva_number),
  KEY ix_nitya_sevas_deity (deity_id),
  CONSTRAINT fk_nitya_sevas_deity FOREIGN KEY (deity_id) REFERENCES deities(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS shashwatha_sevas (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  deity_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  seva_name VARCHAR(240) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  token_prefix VARCHAR(80) NOT NULL,
  bhat_seva_payment DECIMAL(14,2) NOT NULL,
  actual_expense DECIMAL(14,2) NOT NULL,
  seva_to_god DECIMAL(14,2) NOT NULL,
  minimum_amount DECIMAL(14,2) NOT NULL,
  ledger_name VARCHAR(240) NOT NULL,
  is_amount_editable BOOLEAN NOT NULL,
  require_sevedar_details BOOLEAN NOT NULL,
  disable_seva_date BOOLEAN NOT NULL,
  is_capping BOOLEAN NOT NULL,
  link_with_inventory BOOLEAN NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY ix_shashwatha_sevas_deity (deity_id),
  CONSTRAINT fk_shashwatha_sevas_deity FOREIGN KEY (deity_id) REFERENCES deities(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS donation_types (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  donation_type VARCHAR(240) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  is_corpus_fund BOOLEAN NOT NULL,
  ledger_name VARCHAR(240) NOT NULL,
  link_with_inventory BOOLEAN NOT NULL,
  token_prefix VARCHAR(80) NULL,
  token_prefix_history JSON NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_donation_types_name (donation_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS coupon_groups (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  name VARCHAR(240) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_coupon_groups_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS coupons (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  serial_prefix VARCHAR(32) NOT NULL,
  name_kn VARCHAR(240) NOT NULL,
  group_id VARCHAR(64) COLLATE utf8mb4_bin NULL,
  group_name_snapshot VARCHAR(240) NULL,
  deity_id VARCHAR(64) COLLATE utf8mb4_bin NULL,
  deity_name_snapshot VARCHAR(240) NULL,
  function_key VARCHAR(4) NULL,
  bhat_seva_payment DECIMAL(14,2) NOT NULL,
  rate DECIMAL(14,2) NOT NULL,
  is_active BOOLEAN NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_coupons_serial_prefix (serial_prefix),
  UNIQUE KEY uq_coupons_function_key (function_key),
  KEY ix_coupons_group (group_id),
  KEY ix_coupons_deity (deity_id),
  CONSTRAINT fk_coupons_group FOREIGN KEY (group_id) REFERENCES coupon_groups(id) ON DELETE RESTRICT,
  CONSTRAINT fk_coupons_deity FOREIGN KEY (deity_id) REFERENCES deities(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS banks (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  bank_name VARCHAR(240) NOT NULL,
  branch VARCHAR(240) NOT NULL,
  account_ciphertext VARBINARY(512) NOT NULL,
  account_nonce BINARY(12) NOT NULL,
  account_auth_tag BINARY(16) NOT NULL,
  account_key_version VARCHAR(32) NOT NULL,
  ifsc_code VARCHAR(32) NOT NULL,
  is_active BOOLEAN NOT NULL,
  is_default_coupon_bank BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY ix_banks_active_default (is_active, is_default_coupon_bank)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS sales_items (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  name VARCHAR(240) NOT NULL,
  price DECIMAL(14,2) NOT NULL,
  gst_percent DECIMAL(5,2) NOT NULL,
  is_active BOOLEAN NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_sales_items_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS miscellaneous_receipt_item_master (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  name VARCHAR(240) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_misc_item_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS hall_floors (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  name VARCHAR(240) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_hall_floors_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS halls (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  name VARCHAR(240) NOT NULL,
  floor_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  floor_name_snapshot VARCHAR(240) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_halls_name (name),
  KEY ix_halls_floor (floor_id),
  CONSTRAINT fk_halls_floor FOREIGN KEY (floor_id) REFERENCES hall_floors(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS hall_charges (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  hall_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  hall_name_snapshot VARCHAR(240) NOT NULL,
  charge_name VARCHAR(240) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  cgst_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  sgst_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_hall_charge_name (hall_id, charge_name),
  CONSTRAINT fk_hall_charges_hall FOREIGN KEY (hall_id) REFERENCES halls(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS receipt_sequences (
  series VARCHAR(8) NOT NULL,
  financial_year_start SMALLINT UNSIGNED NOT NULL,
  current_number BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (series, financial_year_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS coupon_sequences (
  coupon_prefix VARCHAR(32) NOT NULL,
  current_number BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (coupon_prefix)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS nitya_seva_token_sequences (
  nitya_seva_id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  next_number BIGINT UNSIGNED NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_nitya_token_sequence_seva FOREIGN KEY (nitya_seva_id) REFERENCES nitya_sevas(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS financial_receipts (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  receipt_type VARCHAR(16) NOT NULL,
  receipt_number VARCHAR(40) NOT NULL,
  financial_year_start SMALLINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL,
  created_by_user_id VARCHAR(64) COLLATE utf8mb4_bin NULL,
  total_amount DECIMAL(14,2) NOT NULL,
  status ENUM('ACTIVE', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE',
  cancelled_at DATETIME(3) NULL,
  cancelled_by_user_id VARCHAR(64) COLLATE utf8mb4_bin NULL,
  cancellation_reason TEXT NULL,
  UNIQUE KEY uq_financial_receipts_number (receipt_number),
  KEY ix_financial_receipts_date_type (created_at, receipt_type, status),
  KEY ix_financial_receipts_creator (created_by_user_id, created_at),
  CONSTRAINT fk_receipts_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_receipts_cancelled_by FOREIGN KEY (cancelled_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS idempotency_requests (
  operation_scope VARCHAR(32) NOT NULL,
  key_hash BINARY(32) NOT NULL,
  request_fingerprint BINARY(32) NOT NULL,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY (operation_scope, key_hash),
  UNIQUE KEY uq_idempotency_receipt (receipt_id),
  CONSTRAINT fk_idempotency_receipt FOREIGN KEY (receipt_id) REFERENCES financial_receipts(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS receipt_payments (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  mode VARCHAR(32) NOT NULL,
  bank_id VARCHAR(64) COLLATE utf8mb4_bin NULL,
  bank_name_snapshot VARCHAR(240) NULL,
  bank_account_ciphertext VARBINARY(512) NULL,
  bank_account_nonce BINARY(12) NULL,
  bank_account_auth_tag BINARY(16) NULL,
  bank_account_key_version VARCHAR(32) NULL,
  transaction_reference VARCHAR(240) NULL,
  cheque_number VARCHAR(120) NULL,
  cheque_date DATE NULL,
  total_amount DECIMAL(14,2) NOT NULL,
  amount_received DECIMAL(14,2) NOT NULL,
  balance_amount DECIMAL(14,2) NOT NULL,
  payment_status VARCHAR(16) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_receipt_payment (receipt_id),
  KEY ix_receipt_payments_bank_date (bank_id, created_at),
  CONSTRAINT fk_receipt_payments_receipt FOREIGN KEY (receipt_id) REFERENCES financial_receipts(id) ON DELETE RESTRICT,
  CONSTRAINT fk_receipt_payments_bank FOREIGN KEY (bank_id) REFERENCES banks(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS receipt_cancellation_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  cancelled_by_user_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  cancelled_at DATETIME(3) NOT NULL,
  reason TEXT NOT NULL,
  KEY ix_cancellation_receipt_date (receipt_id, cancelled_at),
  CONSTRAINT fk_cancellation_receipt FOREIGN KEY (receipt_id) REFERENCES financial_receipts(id) ON DELETE RESTRICT,
  CONSTRAINT fk_cancellation_user FOREIGN KEY (cancelled_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS coupon_transactions (
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  payment_method VARCHAR(16) NOT NULL,
  bank_id VARCHAR(64) COLLATE utf8mb4_bin NULL,
  CONSTRAINT fk_coupon_transaction_receipt FOREIGN KEY (receipt_id) REFERENCES financial_receipts(id) ON DELETE RESTRICT,
  CONSTRAINT fk_coupon_transaction_bank FOREIGN KEY (bank_id) REFERENCES banks(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS coupon_transaction_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  coupon_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  coupon_name_snapshot VARCHAR(240) NOT NULL,
  group_name_snapshot VARCHAR(240) NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(14,2) NOT NULL,
  line_total DECIMAL(14,2) NOT NULL,
  UNIQUE KEY uq_coupon_transaction_item (receipt_id, coupon_id),
  KEY ix_coupon_transaction_items_coupon (coupon_id),
  CONSTRAINT fk_coupon_tx_items_receipt FOREIGN KEY (receipt_id) REFERENCES coupon_transactions(receipt_id) ON DELETE RESTRICT,
  CONSTRAINT fk_coupon_tx_items_coupon FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS coupon_unit_serials (
  serial_number VARCHAR(64) NOT NULL PRIMARY KEY,
  coupon_prefix VARCHAR(32) NOT NULL,
  sequence_number BIGINT UNSIGNED NOT NULL,
  coupon_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  UNIQUE KEY uq_coupon_unit_sequence (coupon_prefix, sequence_number),
  KEY ix_coupon_unit_receipt (receipt_id),
  KEY ix_coupon_unit_coupon (coupon_id),
  CONSTRAINT fk_coupon_unit_coupon FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE RESTRICT,
  CONSTRAINT fk_coupon_unit_receipt FOREIGN KEY (receipt_id) REFERENCES coupon_transactions(receipt_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS sevedars (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  first_name VARCHAR(160) NOT NULL,
  last_name VARCHAR(160) NOT NULL,
  primary_mobile VARCHAR(32) NOT NULL,
  address TEXT NOT NULL,
  pan_ciphertext VARBINARY(512) NOT NULL,
  pan_nonce BINARY(12) NOT NULL,
  pan_auth_tag BINARY(16) NOT NULL,
  pan_key_version VARCHAR(32) NOT NULL,
  family_code VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY ix_sevedars_name (last_name, first_name),
  KEY ix_sevedars_mobile (primary_mobile)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS nitya_seva_bookings (
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  sevedar_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  sevedar_first_name_snapshot VARCHAR(160) NOT NULL,
  sevedar_last_name_snapshot VARCHAR(160) NOT NULL,
  sevedar_mobile_snapshot VARCHAR(32) NOT NULL,
  sevedar_address_snapshot TEXT NOT NULL,
  sevedar_pan_ciphertext VARBINARY(512) NOT NULL,
  sevedar_pan_nonce BINARY(12) NOT NULL,
  sevedar_pan_auth_tag BINARY(16) NOT NULL,
  sevedar_pan_key_version VARCHAR(32) NOT NULL,
  sevedar_family_code_snapshot VARCHAR(80) NOT NULL,
  seva_in_name_of VARCHAR(240) NOT NULL,
  remarks TEXT NOT NULL,
  send_prasad BOOLEAN NOT NULL,
  KEY ix_nitya_bookings_sevedar_date (sevedar_id, receipt_id),
  CONSTRAINT fk_nitya_booking_receipt FOREIGN KEY (receipt_id) REFERENCES financial_receipts(id) ON DELETE RESTRICT,
  CONSTRAINT fk_nitya_booking_sevedar FOREIGN KEY (sevedar_id) REFERENCES sevedars(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS nitya_seva_booking_items (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  nitya_seva_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  deity_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  deity_name_snapshot VARCHAR(240) NOT NULL,
  seva_name_snapshot VARCHAR(240) NOT NULL,
  token_prefix VARCHAR(80) NOT NULL,
  token_number BIGINT UNSIGNED NULL,
  performance_date DATE NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_amount DECIMAL(14,2) NOT NULL,
  line_total DECIMAL(14,2) NOT NULL,
  KEY ix_nitya_items_seva_date (nitya_seva_id, performance_date),
  KEY ix_nitya_items_deity_date (deity_id, performance_date),
  KEY ix_nitya_items_receipt (receipt_id),
  CONSTRAINT fk_nitya_items_receipt FOREIGN KEY (receipt_id) REFERENCES nitya_seva_bookings(receipt_id) ON DELETE RESTRICT,
  CONSTRAINT fk_nitya_items_seva FOREIGN KEY (nitya_seva_id) REFERENCES nitya_sevas(id) ON DELETE RESTRICT,
  CONSTRAINT fk_nitya_items_deity FOREIGN KEY (deity_id) REFERENCES deities(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS shashwatha_seva_bookings (
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  sevedar_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  sevedar_first_name_snapshot VARCHAR(160) NOT NULL,
  sevedar_last_name_snapshot VARCHAR(160) NOT NULL,
  sevedar_mobile_snapshot VARCHAR(32) NOT NULL,
  sevedar_address_snapshot TEXT NOT NULL,
  sevedar_pan_ciphertext VARBINARY(512) NOT NULL,
  sevedar_pan_nonce BINARY(12) NOT NULL,
  sevedar_pan_auth_tag BINARY(16) NOT NULL,
  sevedar_pan_key_version VARCHAR(32) NOT NULL,
  sevedar_family_code_snapshot VARCHAR(80) NOT NULL,
  seva_in_name_of VARCHAR(240) NOT NULL,
  remarks TEXT NOT NULL,
  send_prasad BOOLEAN NOT NULL,
  KEY ix_shashwatha_bookings_sevedar_date (sevedar_id, receipt_id),
  CONSTRAINT fk_shashwatha_booking_receipt FOREIGN KEY (receipt_id) REFERENCES financial_receipts(id) ON DELETE RESTRICT,
  CONSTRAINT fk_shashwatha_booking_sevedar FOREIGN KEY (sevedar_id) REFERENCES sevedars(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS shashwatha_seva_booking_items (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  shashwatha_seva_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  deity_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  deity_name_snapshot VARCHAR(240) NOT NULL,
  seva_name_snapshot VARCHAR(240) NOT NULL,
  token_prefix VARCHAR(80) NOT NULL,
  performance_date DATE NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_amount DECIMAL(14,2) NOT NULL,
  line_total DECIMAL(14,2) NOT NULL,
  KEY ix_shashwatha_items_seva_date (shashwatha_seva_id, performance_date),
  KEY ix_shashwatha_items_deity_date (deity_id, performance_date),
  KEY ix_shashwatha_items_receipt (receipt_id),
  CONSTRAINT fk_shashwatha_items_receipt FOREIGN KEY (receipt_id) REFERENCES shashwatha_seva_bookings(receipt_id) ON DELETE RESTRICT,
  CONSTRAINT fk_shashwatha_items_seva FOREIGN KEY (shashwatha_seva_id) REFERENCES shashwatha_sevas(id) ON DELETE RESTRICT,
  CONSTRAINT fk_shashwatha_items_deity FOREIGN KEY (deity_id) REFERENCES deities(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS donation_bookings (
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  sevedar_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  sevedar_first_name_snapshot VARCHAR(160) NOT NULL,
  sevedar_last_name_snapshot VARCHAR(160) NOT NULL,
  sevedar_mobile_snapshot VARCHAR(32) NOT NULL,
  sevedar_address_snapshot TEXT NOT NULL,
  sevedar_pan_ciphertext VARBINARY(512) NOT NULL,
  sevedar_pan_nonce BINARY(12) NOT NULL,
  sevedar_pan_auth_tag BINARY(16) NOT NULL,
  sevedar_pan_key_version VARCHAR(32) NOT NULL,
  sevedar_family_code_snapshot VARCHAR(80) NOT NULL,
  donation_in VARCHAR(32) NULL,
  remarks TEXT NULL,
  KEY ix_donation_bookings_sevedar_date (sevedar_id, receipt_id),
  CONSTRAINT fk_donation_booking_receipt FOREIGN KEY (receipt_id) REFERENCES financial_receipts(id) ON DELETE RESTRICT,
  CONSTRAINT fk_donation_booking_sevedar FOREIGN KEY (sevedar_id) REFERENCES sevedars(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS donation_booking_items (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  donation_type_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  donation_type_snapshot VARCHAR(240) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_amount DECIMAL(14,2) NOT NULL,
  line_total DECIMAL(14,2) NOT NULL,
  is_corpus_fund BOOLEAN NOT NULL,
  ledger_name_snapshot VARCHAR(240) NOT NULL,
  link_with_inventory BOOLEAN NOT NULL,
  KEY ix_donation_items_type (donation_type_id),
  KEY ix_donation_items_receipt (receipt_id),
  CONSTRAINT fk_donation_items_receipt FOREIGN KEY (receipt_id) REFERENCES donation_bookings(receipt_id) ON DELETE RESTRICT,
  CONSTRAINT fk_donation_items_type FOREIGN KEY (donation_type_id) REFERENCES donation_types(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS miscellaneous_receipts (
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  sevedar_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  sevedar_first_name_snapshot VARCHAR(160) NOT NULL,
  sevedar_last_name_snapshot VARCHAR(160) NOT NULL,
  sevedar_mobile_snapshot VARCHAR(32) NOT NULL,
  sevedar_address_snapshot TEXT NOT NULL,
  sevedar_pan_ciphertext VARBINARY(512) NOT NULL,
  sevedar_pan_nonce BINARY(12) NOT NULL,
  sevedar_pan_auth_tag BINARY(16) NOT NULL,
  sevedar_pan_key_version VARCHAR(32) NOT NULL,
  sevedar_family_code_snapshot VARCHAR(80) NOT NULL,
  remarks TEXT NOT NULL,
  KEY ix_misc_receipts_sevedar_date (sevedar_id, receipt_id),
  CONSTRAINT fk_misc_receipt_header FOREIGN KEY (receipt_id) REFERENCES financial_receipts(id) ON DELETE RESTRICT,
  CONSTRAINT fk_misc_receipt_sevedar FOREIGN KEY (sevedar_id) REFERENCES sevedars(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS miscellaneous_receipt_lines (
  id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  item_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  item_name_snapshot VARCHAR(240) NOT NULL,
  income_head_snapshot VARCHAR(240) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  KEY ix_misc_lines_item (item_id),
  KEY ix_misc_lines_receipt (receipt_id),
  CONSTRAINT fk_misc_lines_receipt FOREIGN KEY (receipt_id) REFERENCES miscellaneous_receipts(receipt_id) ON DELETE RESTRICT,
  CONSTRAINT fk_misc_lines_item FOREIGN KEY (item_id) REFERENCES miscellaneous_receipt_item_master(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS sales_transactions (
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  payment_method VARCHAR(16) NOT NULL,
  bank_id VARCHAR(64) COLLATE utf8mb4_bin NULL,
  taxable_amount DECIMAL(14,2) NOT NULL,
  gst_amount DECIMAL(14,2) NOT NULL,
  CONSTRAINT fk_sales_transaction_receipt FOREIGN KEY (receipt_id) REFERENCES financial_receipts(id) ON DELETE RESTRICT,
  CONSTRAINT fk_sales_transaction_bank FOREIGN KEY (bank_id) REFERENCES banks(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS sales_transaction_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  sales_item_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  item_name_snapshot VARCHAR(240) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(14,2) NOT NULL,
  gst_percent DECIMAL(5,2) NOT NULL,
  taxable_amount DECIMAL(14,2) NOT NULL,
  gst_amount DECIMAL(14,2) NOT NULL,
  line_total DECIMAL(14,2) NOT NULL,
  UNIQUE KEY uq_sales_transaction_item (receipt_id, sales_item_id),
  KEY ix_sales_tx_items_master (sales_item_id),
  CONSTRAINT fk_sales_tx_items_receipt FOREIGN KEY (receipt_id) REFERENCES sales_transactions(receipt_id) ON DELETE RESTRICT,
  CONSTRAINT fk_sales_tx_items_master FOREIGN KEY (sales_item_id) REFERENCES sales_items(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS hall_bookings (
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin PRIMARY KEY,
  booking_date DATE NOT NULL,
  event_name VARCHAR(240) NOT NULL,
  first_name VARCHAR(160) NOT NULL,
  last_name VARCHAR(160) NOT NULL,
  mobile_number VARCHAR(32) NOT NULL,
  city VARCHAR(160) NOT NULL,
  pincode VARCHAR(32) NOT NULL,
  address TEXT NOT NULL,
  comments TEXT NOT NULL,
  rent_amount DECIMAL(14,2) NOT NULL,
  cgst_amount DECIMAL(14,2) NOT NULL,
  sgst_amount DECIMAL(14,2) NOT NULL,
  amount_paid DECIMAL(14,2) NOT NULL,
  balance_amount DECIMAL(14,2) NOT NULL,
  payment_status VARCHAR(16) NOT NULL,
  KEY ix_hall_bookings_date_status (booking_date, payment_status),
  CONSTRAINT fk_hall_booking_receipt FOREIGN KEY (receipt_id) REFERENCES financial_receipts(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS hall_booking_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  hall_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  hall_name_snapshot VARCHAR(240) NOT NULL,
  floor_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  floor_name_snapshot VARCHAR(240) NOT NULL,
  charge_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  charge_name_snapshot VARCHAR(240) NOT NULL,
  base_amount DECIMAL(14,2) NOT NULL,
  cgst_percent DECIMAL(5,2) NOT NULL,
  cgst_amount DECIMAL(14,2) NOT NULL,
  sgst_percent DECIMAL(5,2) NOT NULL,
  sgst_amount DECIMAL(14,2) NOT NULL,
  line_total DECIMAL(14,2) NOT NULL,
  UNIQUE KEY uq_hall_booking_line (receipt_id, hall_id, charge_id),
  KEY ix_hall_booking_lines_hall (hall_id),
  KEY ix_hall_booking_lines_floor (floor_id),
  KEY ix_hall_booking_lines_charge (charge_id),
  CONSTRAINT fk_hall_booking_line_receipt FOREIGN KEY (receipt_id) REFERENCES hall_bookings(receipt_id) ON DELETE RESTRICT,
  CONSTRAINT fk_hall_booking_line_hall FOREIGN KEY (hall_id) REFERENCES halls(id) ON DELETE RESTRICT,
  CONSTRAINT fk_hall_booking_line_floor FOREIGN KEY (floor_id) REFERENCES hall_floors(id) ON DELETE RESTRICT,
  CONSTRAINT fk_hall_booking_line_charge FOREIGN KEY (charge_id) REFERENCES hall_charges(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS hall_booking_slot_claims (
  hall_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  booking_date DATE NOT NULL,
  receipt_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL,
  PRIMARY KEY (hall_id, booking_date),
  UNIQUE KEY uq_hall_slot_receipt (receipt_id, hall_id),
  CONSTRAINT fk_hall_slot_hall FOREIGN KEY (hall_id) REFERENCES halls(id) ON DELETE RESTRICT,
  CONSTRAINT fk_hall_slot_booking FOREIGN KEY (receipt_id) REFERENCES hall_bookings(receipt_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
