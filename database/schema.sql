-- LocalLink schema (no accounts, no device table). Pairing by code; history stored in browser localStorage.
CREATE DATABASE IF NOT EXISTS locallink CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE locallink;

CREATE TABLE IF NOT EXISTS transfer_requests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transfer_uuid CHAR(36) NOT NULL,
  code CHAR(12) NOT NULL,
  sender_key CHAR(48) NOT NULL,
  receiver_key CHAR(48) NULL,
  sender_name VARCHAR(100) NOT NULL DEFAULT 'Sender',
  receiver_name VARCHAR(100) NULL,
  status ENUM('pending','accepted','rejected','connecting','transferring','completed','failed','cancelled','expired') NOT NULL DEFAULT 'pending',
  total_size BIGINT UNSIGNED NOT NULL DEFAULT 0,
  file_count INT UNSIGNED NOT NULL DEFAULT 0,
  files_meta_json JSON NULL,
  method VARCHAR(40) NOT NULL DEFAULT 'Direct Local Wi-Fi',
  failure_reason VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  responded_at DATETIME NULL,
  started_at DATETIME NULL,
  completed_at DATETIME NULL,
  duration_seconds INT UNSIGNED NULL,
  expires_at DATETIME NOT NULL,
  UNIQUE KEY uniq_transfer_uuid (transfer_uuid),
  UNIQUE KEY uniq_code (code),
  KEY idx_status_created (status, created_at),
  KEY idx_expires (expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transfer_files (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transfer_id INT UNSIGNED NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  file_size BIGINT UNSIGNED NOT NULL DEFAULT 0,
  file_type VARCHAR(120) NOT NULL DEFAULT '',
  relative_path VARCHAR(500) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_transfer (transfer_id),
  CONSTRAINT fk_tf_transfer FOREIGN KEY (transfer_id) REFERENCES transfer_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS signals (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transfer_id INT UNSIGNED NOT NULL,
  from_role ENUM('sender','receiver') NOT NULL,
  to_role ENUM('sender','receiver') NOT NULL,
  type VARCHAR(40) NOT NULL,
  payload_json JSON NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  consumed_at DATETIME NULL,
  KEY idx_to_consumed (transfer_id, to_role, consumed_at, id),
  CONSTRAINT fk_sig_transfer FOREIGN KEY (transfer_id) REFERENCES transfer_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;
