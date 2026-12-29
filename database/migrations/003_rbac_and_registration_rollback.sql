-- =====================================================================
-- Rollback 003: Revert RBAC, Registration, Audit Logs & Reset Tokens
--
-- Ownership & safety guarantees:
-- 1. Verifies that audit_logs and password_reset_tokens match Migration 003's
--    signature columns before dropping; refuses with SIGNAL 45000 otherwise.
-- 2. Preserves pre-existing users and auth_sessions rows.
-- 3. Role preservation: before shrinking users.role ENUM, any rows holding
--    new roles ('SUPER_ADMIN','FRAUD_ANALYST','SECURITY_ANALYST','AUDITOR')
--    are backed up into users_role_backup_003(user_id, username, original_role,
--    status, reviewed_by, reviewed_at, backed_up_at) and then mapped to
--    'Analyst' so MySQL permits narrowing the ENUM without data loss.
--
-- Irreversible operations / limitations:
--   - Dropping audit_logs and password_reset_tokens permanently removes
--     audit events and pending reset tokens created after Migration 003.
--   - Dropping added users columns removes registration metadata, lockout
--     counters, and approval timestamps.
-- =====================================================================

USE banking_fraud_detection;

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_verify_003_rollback_ownership$$
CREATE PROCEDURE sp_verify_003_rollback_ownership()
BEGIN
    DECLARE v_audit_exists INT DEFAULT 0;
    DECLARE v_audit_sig_cols INT DEFAULT 0;
    DECLARE v_prt_exists INT DEFAULT 0;
    DECLARE v_prt_sig_cols INT DEFAULT 0;

    SELECT COUNT(*) INTO v_audit_exists
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'audit_logs';

    IF v_audit_exists > 0 THEN
        SELECT COUNT(*) INTO v_audit_sig_cols
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND LOWER(TABLE_NAME) = 'audit_logs'
          AND LOWER(COLUMN_NAME) IN ('id', 'prev_hash', 'row_hash');
        IF v_audit_sig_cols <> 3 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Refusing rollback: audit_logs ownership cannot be verified';
        END IF;
    END IF;

    SELECT COUNT(*) INTO v_prt_exists
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'password_reset_tokens';

    IF v_prt_exists > 0 THEN
        SELECT COUNT(*) INTO v_prt_sig_cols
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND LOWER(TABLE_NAME) = 'password_reset_tokens'
          AND LOWER(COLUMN_NAME) IN ('id', 'user_id', 'token_hash', 'expires_at', 'used_at');
        IF v_prt_sig_cols <> 5 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Refusing rollback: password_reset_tokens ownership cannot be verified';
        END IF;
    END IF;
END$$

DELIMITER ;

CALL sp_verify_003_rollback_ownership();
DROP PROCEDURE IF EXISTS sp_verify_003_rollback_ownership;

-- 1. Drop triggers and Migration 003 tables (ownership verified above)
DROP TRIGGER IF EXISTS trg_audit_logs_no_update;
DROP TRIGGER IF EXISTS trg_audit_logs_no_delete;
DROP TABLE IF EXISTS password_reset_tokens;
DROP TABLE IF EXISTS audit_logs;

-- 2. Preserve new-role assignments before dropping added columns / shrinking ENUM
CREATE TABLE IF NOT EXISTS users_role_backup_003 (
    backup_id     BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id       INT UNSIGNED NOT NULL,
    username      VARCHAR(50)  NOT NULL,
    original_role VARCHAR(32)  NOT NULL,
    status_val    VARCHAR(32)  NULL,
    reviewed_by   INT UNSIGNED NULL,
    reviewed_at   DATETIME     NULL,
    backed_up_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

SET @has_status_col = (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'status'
);

SET @backup_sql = IF(
    @has_status_col > 0,
    'INSERT INTO users_role_backup_003 (user_id, username, original_role, status_val, reviewed_by, reviewed_at)
     SELECT user_id, username, role, status, reviewed_by, reviewed_at
     FROM users
     WHERE role IN (''SUPER_ADMIN'',''FRAUD_ANALYST'',''SECURITY_ANALYST'',''AUDITOR'')',
    'INSERT INTO users_role_backup_003 (user_id, username, original_role)
     SELECT user_id, username, role
     FROM users
     WHERE role IN (''SUPER_ADMIN'',''FRAUD_ANALYST'',''SECURITY_ANALYST'',''AUDITOR'')'
);
PREPARE bkp_stmt FROM @backup_sql; EXECUTE bkp_stmt; DEALLOCATE PREPARE bkp_stmt;

-- 3. Drop FK, index, and columns added to users by Migration 003
SET @sql = IF(
    EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND CONSTRAINT_NAME = 'fk_users_reviewed_by'),
    'ALTER TABLE users DROP FOREIGN KEY fk_users_reviewed_by',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND INDEX_NAME = 'idx_users_status'),
    'ALTER TABLE users DROP INDEX idx_users_status',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'password_changed_at'), 'ALTER TABLE users DROP COLUMN password_changed_at', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'locked_until'), 'ALTER TABLE users DROP COLUMN locked_until', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'failed_login_count'), 'ALTER TABLE users DROP COLUMN failed_login_count', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'rejection_reason'), 'ALTER TABLE users DROP COLUMN rejection_reason', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'reviewed_at'), 'ALTER TABLE users DROP COLUMN reviewed_at', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'reviewed_by'), 'ALTER TABLE users DROP COLUMN reviewed_by', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'status'), 'ALTER TABLE users DROP COLUMN status', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'requested_role'), 'ALTER TABLE users DROP COLUMN requested_role', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'employee_id'), 'ALTER TABLE users DROP COLUMN employee_id', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'department'), 'ALTER TABLE users DROP COLUMN department', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @sql = IF(EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'full_name'), 'ALTER TABLE users DROP COLUMN full_name', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. Map new roles back to legacy 'Analyst' (originals preserved in users_role_backup_003)
UPDATE users SET role = 'Analyst' WHERE role IN ('SUPER_ADMIN','FRAUD_ANALYST','SECURITY_ANALYST','AUDITOR');

ALTER TABLE users
    MODIFY COLUMN role ENUM('Analyst', 'Investigator') NOT NULL DEFAULT 'Analyst';
