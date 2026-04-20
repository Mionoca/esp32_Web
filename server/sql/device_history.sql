CREATE TABLE IF NOT EXISTS `device_history` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `device_id` VARCHAR(128) NOT NULL,
  `lockState` TINYINT(1) NULL,
  `vibrationAlarm` TINYINT(1) NULL,
  `gasRaw` DOUBLE NULL,
  `gasVoltageMv` DOUBLE NULL,
  `temperature` DOUBLE NULL,
  `humidity` DOUBLE NULL,
  `raw_properties` JSON NULL,
  `report_time` DATETIME(3) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_device_report_time` (`device_id`, `report_time`),
  KEY `idx_device_report_time` (`device_id`, `report_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
