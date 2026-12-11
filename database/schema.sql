-- LocalLink schema
CREATE DATABASE IF NOT EXISTS locallink CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE locallink;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS devices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  device_uuid CHAR(36) NOT NULL,
  device_name VARCHAR(100) NOT NULL,
  device_type VARCHAR(40) NOT NULL DEFAULT 'desktop',
  browser VARCHAR(80) NOT NULL DEFAULT 'Browser',
  last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_online TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_device_uuid (device_uuid),
  KEY idx_user_last_seen (user_id, last_seen),
  CONSTRAINT fk_devices_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transfer_requests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transfer_uuid CHAR(36) NOT NULL,
  sender_user_id INT UNSIGNED NOT NULL,
  sender_device_id INT UNSIGNED NOT NULL,
  receiver_user_id INT UNSIGNED NOT NULL,
  receiver_device_id INT UNSIGNED NOT NULL,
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
  UNIQUE KEY uniq_transfer_uuid (transfer_uuid),
  KEY idx_sender_created (sender_user_id, created_at),
  KEY idx_receiver_created (receiver_user_id, created_at),
  KEY idx_status (status),
  CONSTRAINT fk_tr_sender_user FOREIGN KEY (sender_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_tr_receiver_user FOREIGN KEY (receiver_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_tr_sender_device FOREIGN KEY (sender_device_id) REFERENCES devices(id) ON DELETE CASCADE,
  CONSTRAINT fk_tr_receiver_device FOREIGN KEY (receiver_device_id) REFERENCES devices(id) ON DELETE CASCADE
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
  KEY idx_name (original_name),
  CONSTRAINT fk_tf_transfer FOREIGN KEY (transfer_id) REFERENCES transfer_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS signals (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transfer_id INT UNSIGNED NOT NULL,
  from_device_id INT UNSIGNED NOT NULL,
  to_device_id INT UNSIGNED NOT NULL,
  type VARCHAR(40) NOT NULL,
  payload_json JSON NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  consumed_at DATETIME NULL,
  KEY idx_to_consumed (to_device_id, consumed_at, id),
  KEY idx_transfer (transfer_id, id),
  CONSTRAINT fk_sig_transfer FOREIGN KEY (transfer_id) REFERENCES transfer_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_sig_from FOREIGN KEY (from_device_id) REFERENCES devices(id) ON DELETE CASCADE,
  CONSTRAINT fk_sig_to FOREIGN KEY (to_device_id) REFERENCES devices(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pairing_tokens (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transfer_id INT UNSIGNED NOT NULL,
  token CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_token (token),
  KEY idx_transfer (transfer_id),
  CONSTRAINT fk_pt_transfer FOREIGN KEY (transfer_id) REFERENCES transfer_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;
