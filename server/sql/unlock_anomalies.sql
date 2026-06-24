CREATE TABLE IF NOT EXISTS `unlock_anomalies` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `device_id` VARCHAR(128) NOT NULL,
  `unlock_time` DATETIME(3) NOT NULL,
  `card_uid` VARCHAR(128) NULL,
  `anomaly_type` VARCHAR(32) NOT NULL,
  `level` VARCHAR(16) NOT NULL DEFAULT 'medium',
  `reason` TEXT NOT NULL,
  `ai_summary` TEXT NULL,
  `evidence` JSON NULL,
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_unlock_anomaly_event` (`device_id`, `unlock_time`, `anomaly_type`),
  KEY `idx_unlock_anomaly_unread` (`device_id`, `is_read`, `unlock_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
