-- =====================================================================
-- Migration 002: Add ModelVersion column to Transaction table
-- Target: MySQL 8.x, InnoDB, utf8mb4
-- Additive & idempotent: preserves all existing rows, CHECKs, FKs,
-- triggers, and authentication tables.
-- =====================================================================

USE banking_fraud_detection;

SET @bfd_model_version_sql = IF(
    NOT EXISTS (
        SELECT 1
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND LOWER(TABLE_NAME) = 'transaction'
          AND LOWER(COLUMN_NAME) = 'modelversion'
    ),
    'ALTER TABLE `Transaction` ADD COLUMN ModelVersion VARCHAR(64) NULL AFTER RiskStatus',
    'DO 0'
);

PREPARE bfd_model_version_stmt FROM @bfd_model_version_sql;
EXECUTE bfd_model_version_stmt;
DEALLOCATE PREPARE bfd_model_version_stmt;
