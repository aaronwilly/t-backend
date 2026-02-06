-- Migration: Create change_logs table for tracking attribute changes
-- This table logs all changes to apartment_attributes, multiunit_attributes, buildings, and listings

CREATE TABLE IF NOT EXISTS change_logs (
  id INT AUTO_INCREMENT,
  table_name VARCHAR(100) NOT NULL,
  record_id VARCHAR(255) NOT NULL,
  field_name VARCHAR(100) NOT NULL,
  old_value TEXT,
  new_value TEXT,
  changed_by VARCHAR(255),
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source VARCHAR(100),
  reservation_id VARCHAR(100),
  ip_address VARCHAR(45),
  user_agent TEXT,
  metadata JSON,
  PRIMARY KEY (id),
  INDEX idx_table_record (table_name, record_id),
  INDEX idx_field (field_name),
  INDEX idx_changed_by (changed_by),
  INDEX idx_changed_at (changed_at),
  INDEX idx_reservation (reservation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

