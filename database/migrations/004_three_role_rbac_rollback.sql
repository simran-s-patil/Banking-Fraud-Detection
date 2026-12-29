-- =====================================================================
-- Rollback 004: Revert Three-Role Stage B RBAC back to Migration 003
--
-- Lossy-rollback notice:
--   - Narrowing users.role back to Migration 003's ENUM requires mapping
--     CUSTOMER, BANK_MANAGER, and non-legacy FRAUD_ANALYST users to 'Analyst'.
--   - Migration 003's users.requested_role ENUM cannot represent CUSTOMER or
--     BANK_MANAGER; those values are preserved in users_role_backup_004 and
--     set to NULL on users before narrowing requested_role (never mapped to
--     FRAUD_ANALYST).
--   - Verifies backup completeness (LEFT JOIN), absence of conflicting backup
--     records, registry marker ('BFD_MIGRATION_004_REGISTRY_V1'), object
--     ownership, and index/FK definitions before any destructive change.
-- =====================================================================

USE banking_fraud_detection;

-- 1. Preserve current role, requested_role, and customer_id links
CREATE TABLE IF NOT EXISTS users_role_backup_004 (
    backup_id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id                 INT UNSIGNED NOT NULL,
    username                VARCHAR(50)  NOT NULL,
    original_role           VARCHAR(32)  NOT NULL,
    original_requested_role VARCHAR(32)  NULL,
    customer_id             INT UNSIGNED NULL,
    backed_up_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

SET @has_cust_col = (
    SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'customer_id'
);

SET @bkp_sql = IF(
    @has_cust_col > 0,
    'INSERT INTO users_role_backup_004 (user_id, username, original_role, original_requested_role, customer_id)
     SELECT u.user_id, u.username, u.role, u.requested_role, u.customer_id
     FROM users u
     LEFT JOIN users_role_backup_004 b
       ON b.user_id = u.user_id
      AND b.original_role = u.role
      AND COALESCE(b.original_requested_role, ''<NULL>'') = COALESCE(u.requested_role, ''<NULL>'')
      AND COALESCE(CAST(b.customer_id AS CHAR), ''<NULL>'') = COALESCE(CAST(u.customer_id AS CHAR), ''<NULL>'')
     WHERE b.backup_id IS NULL',
    'INSERT INTO users_role_backup_004 (user_id, username, original_role, original_requested_role)
     SELECT u.user_id, u.username, u.role, u.requested_role
     FROM users u
     LEFT JOIN users_role_backup_004 b
       ON b.user_id = u.user_id
      AND b.original_role = u.role
      AND COALESCE(b.original_requested_role, ''<NULL>'') = COALESCE(u.requested_role, ''<NULL>'')
     WHERE b.backup_id IS NULL'
);
PREPARE bkp_stmt FROM @bkp_sql; EXECUTE bkp_stmt; DEALLOCATE PREPARE bkp_stmt;

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_verify_004_rollback_safety$$
CREATE PROCEDURE sp_verify_004_rollback_safety()
BEGIN
    DECLARE v_missing_backups INT DEFAULT 0;
    DECLARE v_conflicting_backups INT DEFAULT 0;
    DECLARE v_own_table INT DEFAULT 0;
    DECLARE v_reg_cols INT DEFAULT 0;
    DECLARE v_reg_marker INT DEFAULT 0;
    DECLARE v_unowned_count INT DEFAULT 0;
    DECLARE v_uq_exists INT DEFAULT 0;
    DECLARE v_uq_valid INT DEFAULT 0;
    DECLARE v_fk_exists INT DEFAULT 0;
    DECLARE v_fk_valid INT DEFAULT 0;

    -- A. Every current user_id must have a matching backup row (LEFT JOIN)
    SELECT COUNT(*) INTO v_missing_backups
    FROM users u
    LEFT JOIN users_role_backup_004 b ON u.user_id = b.user_id
    WHERE b.user_id IS NULL;
    IF v_missing_backups > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Rollback 004 aborted: missing backup record(s) in users_role_backup_004';
    END IF;

    -- B. Detect conflicting duplicate backup records for any user_id
    SELECT COUNT(*) INTO v_conflicting_backups
    FROM (
        SELECT user_id
        FROM users_role_backup_004
        GROUP BY user_id
        HAVING COUNT(DISTINCT original_role) > 1
            OR COUNT(DISTINCT COALESCE(original_requested_role, '<NULL>')) > 1
            OR COUNT(DISTINCT COALESCE(CAST(customer_id AS CHAR), '<NULL>')) > 1
    ) conflicts;
    IF v_conflicting_backups > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Rollback 004 aborted: conflicting duplicate backup record(s) in users_role_backup_004';
    END IF;

    -- C. Verify Migration 004 ownership registry schema & self-marker
    SELECT COUNT(*) INTO v_own_table
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'migration_004_owned_objects';
    IF v_own_table <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Rollback 004 aborted: migration_004_owned_objects metadata table missing';
    END IF;

    SELECT COUNT(*) INTO v_reg_cols
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND LOWER(TABLE_NAME) = 'migration_004_owned_objects'
      AND LOWER(COLUMN_NAME) IN ('object_type', 'object_name', 'created_by_004', 'registry_marker', 'recorded_at');
    IF v_reg_cols <> 5 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Rollback 004 aborted: migration_004_owned_objects has unexpected schema';
    END IF;

    SELECT COUNT(*) INTO v_reg_marker
    FROM migration_004_owned_objects
    WHERE object_type = 'REGISTRY'
      AND object_name = 'migration_004_owned_objects'
      AND created_by_004 = 1
      AND registry_marker = 'BFD_MIGRATION_004_REGISTRY_V1';
    IF v_reg_marker <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Rollback 004 aborted: migration_004_owned_objects marker invalid';
    END IF;

    -- D. Verify every existing target object is owned by Migration 004
    SELECT COUNT(*) INTO v_unowned_count
    FROM (
        SELECT 'TABLE' AS t, 'audit_chain_head' AS n
        WHERE EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'audit_chain_head')
        UNION ALL
        SELECT 'COLUMN', 'users.phone'
        WHERE EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'phone')
        UNION ALL
        SELECT 'COLUMN', 'users.customer_id'
        WHERE EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'customer_id')
        UNION ALL
        SELECT 'INDEX', 'users.uq_users_customer_id'
        WHERE EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND INDEX_NAME = 'uq_users_customer_id')
        UNION ALL
        SELECT 'CONSTRAINT', 'users.fk_users_customer'
        WHERE EXISTS (SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND CONSTRAINT_NAME = 'fk_users_customer')
    ) existing_objs
    LEFT JOIN migration_004_owned_objects o
      ON o.object_type = existing_objs.t
     AND o.object_name = existing_objs.n
     AND o.created_by_004 = 1
    WHERE o.object_name IS NULL;

    IF v_unowned_count > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Rollback 004 aborted: one or more target objects are not owned by Migration 004';
    END IF;

    -- E. Verify definitions of uq_users_customer_id and fk_users_customer if present
    SELECT COUNT(*) INTO v_uq_exists
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND INDEX_NAME = 'uq_users_customer_id';
    IF v_uq_exists > 0 THEN
        SELECT COUNT(*) INTO v_uq_valid
        FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND LOWER(TABLE_NAME) = 'users'
          AND INDEX_NAME = 'uq_users_customer_id'
          AND NON_UNIQUE = 0
          AND LOWER(COLUMN_NAME) = 'customer_id';
        IF v_uq_exists <> 1 OR v_uq_valid <> 1 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Rollback 004 aborted: uq_users_customer_id definition does not match Migration 004';
        END IF;
    END IF;

    SELECT COUNT(*) INTO v_fk_exists
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND CONSTRAINT_NAME = 'fk_users_customer';
    IF v_fk_exists > 0 THEN
        SELECT COUNT(*) INTO v_fk_valid
        FROM information_schema.KEY_COLUMN_USAGE k
        JOIN information_schema.REFERENTIAL_CONSTRAINTS r
          ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
         AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
         AND LOWER(r.TABLE_NAME) = LOWER(k.TABLE_NAME)
        WHERE k.TABLE_SCHEMA = DATABASE()
          AND LOWER(k.TABLE_NAME) = 'users'
          AND k.CONSTRAINT_NAME = 'fk_users_customer'
          AND LOWER(k.COLUMN_NAME) = 'customer_id'
          AND LOWER(k.REFERENCED_TABLE_NAME) = 'customer'
          AND LOWER(k.REFERENCED_COLUMN_NAME) = 'customerid'
          AND r.UPDATE_RULE = 'CASCADE'
          AND r.DELETE_RULE = 'SET NULL';
        IF v_fk_valid <> 1 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Rollback 004 aborted: fk_users_customer definition does not match Migration 004';
        END IF;
    END IF;
END$$

DELIMITER ;

CALL sp_verify_004_rollback_safety();
DROP PROCEDURE IF EXISTS sp_verify_004_rollback_safety;

-- 2. Drop audit_chain_head (ownership verified)
DROP TABLE IF EXISTS audit_chain_head;

-- 3. Drop fk_users_customer, uq_users_customer_id, customer_id, and phone (ownership + definition verified)
SET @sql = IF(
    EXISTS (
        SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND CONSTRAINT_NAME = 'fk_users_customer'
    ),
    'ALTER TABLE users DROP FOREIGN KEY fk_users_customer',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    EXISTS (
        SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND INDEX_NAME = 'uq_users_customer_id'
    ),
    'ALTER TABLE users DROP INDEX uq_users_customer_id',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'customer_id'
    ),
    'ALTER TABLE users DROP COLUMN customer_id',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
    EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'phone'
    ),
    'ALTER TABLE users DROP COLUMN phone',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. Correct ENUM conversion order
ALTER TABLE users
    MODIFY COLUMN role ENUM(
        'Analyst',
        'Investigator',
        'SUPER_ADMIN',
        'FRAUD_ANALYST',
        'SECURITY_ANALYST',
        'AUDITOR',
        'CUSTOMER',
        'BANK_MANAGER'
    ) NOT NULL DEFAULT 'FRAUD_ANALYST';

SET @has_legacy_bkp = (
    SELECT COUNT(*) FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users_legacy_role_backup_004'
);
SET @restore_sql = IF(
    @has_legacy_bkp > 0,
    'UPDATE users u
     INNER JOIN users_legacy_role_backup_004 b ON u.user_id = b.user_id
     SET u.role = b.legacy_role',
    'DO 0'
);
PREPARE r_stmt FROM @restore_sql; EXECUTE r_stmt; DEALLOCATE PREPARE r_stmt;

UPDATE users
SET role = 'Analyst'
WHERE role IN ('CUSTOMER', 'BANK_MANAGER', 'FRAUD_ANALYST');

ALTER TABLE users
    MODIFY COLUMN role ENUM(
        'Analyst',
        'Investigator',
        'SUPER_ADMIN',
        'FRAUD_ANALYST',
        'SECURITY_ANALYST',
        'AUDITOR'
    ) NOT NULL DEFAULT 'FRAUD_ANALYST';

-- 5. Preserve requested_role: never map CUSTOMER or BANK_MANAGER to FRAUD_ANALYST
UPDATE users
SET requested_role = NULL
WHERE requested_role IN ('CUSTOMER', 'BANK_MANAGER');

ALTER TABLE users
    MODIFY COLUMN requested_role ENUM(
        'FRAUD_ANALYST',
        'SECURITY_ANALYST',
        'AUDITOR'
    ) NULL DEFAULT NULL;

-- 6. Clean up Migration 004 legacy backup & ownership registry (originals preserved in users_role_backup_004)
DROP TABLE IF EXISTS users_legacy_role_backup_004;
DROP TABLE IF EXISTS migration_004_owned_objects;
