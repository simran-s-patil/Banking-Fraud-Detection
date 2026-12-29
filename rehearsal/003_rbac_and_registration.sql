-- =====================================================================
-- Migration 003: Staff RBAC, Registration Approval, Audit Logs & Reset Tokens
-- Target: MySQL 26.10.0 (compatible with MySQL 8.0.29+), InnoDB, utf8mb4
--
-- Objects owned exclusively by Migration 003:
--   - Tables: audit_logs, password_reset_tokens
--   - Triggers: trg_audit_logs_no_update, trg_audit_logs_no_delete
--   - Columns on users: full_name, department, employee_id, requested_role,
--     status, reviewed_by, reviewed_at, rejection_reason,
--     failed_login_count, locked_until, password_changed_at
--   - Constraints/Indexes on users: fk_users_reviewed_by, idx_users_status
--   - Widened ENUM on users.role (retains legacy Analyst, Investigator)
--
-- Hash-chain limitation notice:
--   audit_logs.prev_hash and audit_logs.row_hash are storage columns only.
--   MySQL does NOT compute or verify the SHA-256 chain on INSERT; chain
--   integrity is enforced in Stage B by transactional application writes
--   (SELECT ... FOR UPDATE on latest row) and verified via audit-log verify.
-- =====================================================================

-- Trial copy only. Never source directly. The guarded runner selects the test schema.

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_verify_003_preconditions$$
CREATE PROCEDURE sp_verify_003_preconditions()
BEGIN
    DECLARE v_audit_exists INT DEFAULT 0;
    DECLARE v_audit_sig_cols INT DEFAULT 0;
    DECLARE v_prt_exists INT DEFAULT 0;
    DECLARE v_prt_sig_cols INT DEFAULT 0;
    DECLARE v_trg_upd_exists INT DEFAULT 0;
    DECLARE v_trg_upd_valid INT DEFAULT 0;
    DECLARE v_trg_del_exists INT DEFAULT 0;
    DECLARE v_trg_del_valid INT DEFAULT 0;

    -- 1. Check audit_logs pre-existence and structure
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
                SET MESSAGE_TEXT = 'Pre-existing audit_logs table does not match Migration 003 structure';
        END IF;
    END IF;

    -- 2. Check password_reset_tokens pre-existence and structure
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
                SET MESSAGE_TEXT = 'Pre-existing password_reset_tokens table does not match Migration 003 structure';
        END IF;
    END IF;

    -- 3. Verify existing trigger definitions if already present
    SELECT COUNT(*) INTO v_trg_upd_exists
    FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME = 'trg_audit_logs_no_update';

    IF v_trg_upd_exists > 0 THEN
        SELECT COUNT(*) INTO v_trg_upd_valid
        FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA = DATABASE()
          AND TRIGGER_NAME = 'trg_audit_logs_no_update'
          AND LOWER(EVENT_OBJECT_TABLE) = 'audit_logs'
          AND EVENT_MANIPULATION = 'UPDATE'
          AND ACTION_TIMING = 'BEFORE'
          AND ACTION_STATEMENT LIKE '%SIGNAL%'
          AND ACTION_STATEMENT LIKE '%append-only%';
        IF v_trg_upd_valid <> 1 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Existing trg_audit_logs_no_update trigger has unexpected definition';
        END IF;
    END IF;

    SELECT COUNT(*) INTO v_trg_del_exists
    FROM information_schema.TRIGGERS
    WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME = 'trg_audit_logs_no_delete';

    IF v_trg_del_exists > 0 THEN
        SELECT COUNT(*) INTO v_trg_del_valid
        FROM information_schema.TRIGGERS
        WHERE TRIGGER_SCHEMA = DATABASE()
          AND TRIGGER_NAME = 'trg_audit_logs_no_delete'
          AND LOWER(EVENT_OBJECT_TABLE) = 'audit_logs'
          AND EVENT_MANIPULATION = 'DELETE'
          AND ACTION_TIMING = 'BEFORE'
          AND ACTION_STATEMENT LIKE '%SIGNAL%'
          AND ACTION_STATEMENT LIKE '%append-only%';
        IF v_trg_del_valid <> 1 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Existing trg_audit_logs_no_delete trigger has unexpected definition';
        END IF;
    END IF;
END$$

DELIMITER ;

CALL sp_verify_003_preconditions();
DROP PROCEDURE IF EXISTS sp_verify_003_preconditions;

-- 1. Widen users.role enum (keep legacy Analyst, Investigator untouched)
ALTER TABLE users
    MODIFY COLUMN role ENUM(
        'Analyst',
        'Investigator',
        'SUPER_ADMIN',
        'FRAUD_ANALYST',
        'SECURITY_ANALYST',
        'AUDITOR'
    ) NOT NULL DEFAULT 'FRAUD_ANALYST';

-- 2. Add new users columns idempotently
SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'full_name'),
    'ALTER TABLE users ADD COLUMN full_name VARCHAR(120) NULL AFTER email',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'department'),
    'ALTER TABLE users ADD COLUMN department VARCHAR(100) NULL AFTER full_name',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'employee_id'),
    'ALTER TABLE users ADD COLUMN employee_id VARCHAR(64) NULL AFTER department',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'requested_role'),
    'ALTER TABLE users ADD COLUMN requested_role ENUM(''FRAUD_ANALYST'',''SECURITY_ANALYST'',''AUDITOR'') NULL AFTER role',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Add status with DEFAULT 'APPROVED' so existing rows keep access,
-- then switch the column default to 'PENDING_APPROVAL' for new registrations.
SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'status'),
    'ALTER TABLE users ADD COLUMN status ENUM(''PENDING_APPROVAL'',''APPROVED'',''REJECTED'',''SUSPENDED'') NOT NULL DEFAULT ''APPROVED'' AFTER is_active',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

ALTER TABLE users
    MODIFY COLUMN status ENUM('PENDING_APPROVAL','APPROVED','REJECTED','SUSPENDED') NOT NULL DEFAULT 'PENDING_APPROVAL';

SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'reviewed_by'),
    'ALTER TABLE users ADD COLUMN reviewed_by INT UNSIGNED NULL AFTER status',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'reviewed_at'),
    'ALTER TABLE users ADD COLUMN reviewed_at DATETIME NULL AFTER reviewed_by',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'rejection_reason'),
    'ALTER TABLE users ADD COLUMN rejection_reason VARCHAR(255) NULL AFTER reviewed_at',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'failed_login_count'),
    'ALTER TABLE users ADD COLUMN failed_login_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER rejection_reason',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'locked_until'),
    'ALTER TABLE users ADD COLUMN locked_until DATETIME NULL AFTER failed_login_count',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'password_changed_at'),
    'ALTER TABLE users ADD COLUMN password_changed_at DATETIME NULL AFTER locked_until',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND CONSTRAINT_NAME = 'fk_users_reviewed_by'),
    'ALTER TABLE users ADD CONSTRAINT fk_users_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE SET NULL',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND INDEX_NAME = 'idx_users_status'),
    'ALTER TABLE users ADD INDEX idx_users_status (status)',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. Tamper-evident hash-chained audit_logs table + append-only triggers
--    (prev_hash/row_hash chain integrity is enforced by Stage B app writes & verify)
CREATE TABLE IF NOT EXISTS audit_logs (
    id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    occurred_at   DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actor_user_id INT UNSIGNED    NULL,
    action        VARCHAR(64)     NOT NULL,
    target_type   VARCHAR(64)     NULL,
    target_id     VARCHAR(100)    NULL,
    outcome       VARCHAR(32)     NOT NULL,
    ip            VARCHAR(45)     NULL,
    user_agent    VARCHAR(255)    NULL,
    details       JSON            NULL,
    prev_hash     CHAR(64)        NOT NULL,
    row_hash      CHAR(64)        NOT NULL,
    CONSTRAINT fk_audit_logs_actor
        FOREIGN KEY (actor_user_id) REFERENCES users(user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    INDEX idx_audit_occurred (occurred_at),
    INDEX idx_audit_actor    (actor_user_id),
    INDEX idx_audit_action   (action)
) ENGINE=InnoDB;

DELIMITER $$

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
BEFORE UPDATE ON audit_logs FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'audit_logs is append-only; UPDATE is prohibited';
END$$

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
BEFORE DELETE ON audit_logs FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'audit_logs is append-only; DELETE is prohibited';
END$$

DELIMITER ;

-- 4. One-time password_reset_tokens table (SHA-256 token_hash only)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id    INT UNSIGNED    NOT NULL,
    token_hash CHAR(64)        NOT NULL,
    expires_at DATETIME        NOT NULL,
    used_at    DATETIME        NULL,
    created_by INT UNSIGNED    NULL,
    created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_prt_token_hash UNIQUE (token_hash),
    CONSTRAINT fk_prt_user
        FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_prt_created_by
        FOREIGN KEY (created_by) REFERENCES users(user_id)
        ON UPDATE CASCADE ON DELETE SET NULL,
    INDEX idx_prt_user    (user_id),
    INDEX idx_prt_expires (expires_at)
) ENGINE=InnoDB;
