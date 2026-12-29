-- =====================================================================
-- Migration 004: Final Three-Role RBAC (CUSTOMER, BANK_MANAGER, FRAUD_ANALYST)
--                + Customer Linking + Audit Chain Head Lock Table
-- Target: MySQL 26.10.0 (compatible with MySQL 8.0.29+), InnoDB, utf8mb4
-- Prerequisite: Migration 003 (users.status, users.requested_role, audit_logs)
--
-- Ownership & schema verification:
--   - migration_004_owned_objects includes registry_marker
--     ('BFD_MIGRATION_004_REGISTRY_V1') and a ('REGISTRY','migration_004_owned_objects')
--     self-record created on first run. A pre-existing table without this
--     exact schema and self-record causes an immediate abort (SIGNAL 45000).
--   - Every 004 object (users_legacy_role_backup_004, audit_chain_head,
--     users.phone, users.customer_id, uq_users_customer_id, fk_users_customer)
--     must either not exist yet, or be recorded as owned by 004 AND pass
--     definition verification before reuse.
-- =====================================================================

-- Trial copy only. Never source directly. The guarded runner selects the test schema.

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_verify_004_preconditions$$
CREATE PROCEDURE sp_verify_004_preconditions()
BEGIN
    DECLARE v_003_cols INT DEFAULT 0;
    DECLARE v_cust_table INT DEFAULT 0;
    DECLARE v_cust_pk_type VARCHAR(64) DEFAULT '';
    DECLARE v_audit_table INT DEFAULT 0;
    DECLARE v_unmapped_roles INT DEFAULT 0;
    DECLARE v_unmapped_req_roles INT DEFAULT 0;

    DECLARE v_reg_exists INT DEFAULT 0;
    DECLARE v_reg_cols INT DEFAULT 0;
    DECLARE v_reg_marker INT DEFAULT 0;

    DECLARE v_leg_exists INT DEFAULT 0;
    DECLARE v_leg_owned INT DEFAULT 0;
    DECLARE v_leg_cols INT DEFAULT 0;

    DECLARE v_phone_exists INT DEFAULT 0;
    DECLARE v_phone_owned INT DEFAULT 0;
    DECLARE v_custid_exists INT DEFAULT 0;
    DECLARE v_custid_owned INT DEFAULT 0;

    DECLARE v_uq_exists INT DEFAULT 0;
    DECLARE v_uq_owned INT DEFAULT 0;
    DECLARE v_uq_valid INT DEFAULT 0;

    DECLARE v_fk_exists INT DEFAULT 0;
    DECLARE v_fk_owned INT DEFAULT 0;
    DECLARE v_fk_valid INT DEFAULT 0;

    DECLARE v_head_exists INT DEFAULT 0;
    DECLARE v_head_owned INT DEFAULT 0;

    -- 1. Prerequisite 003 columns on users
    SELECT COUNT(*) INTO v_003_cols
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND LOWER(TABLE_NAME) = 'users'
      AND LOWER(COLUMN_NAME) IN ('status', 'requested_role');
    IF v_003_cols <> 2 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Migration 004 aborted: requires Migration 003 (users.status, users.requested_role)';
    END IF;

    -- 2. Prerequisite audit_logs table
    SELECT COUNT(*) INTO v_audit_table
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'audit_logs';
    IF v_audit_table <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Migration 004 aborted: requires audit_logs table from Migration 003';
    END IF;

    -- 3. Customer.CustomerID FK type compatibility (INT UNSIGNED)
    SELECT COUNT(*) INTO v_cust_table
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'customer';
    IF v_cust_table <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Migration 004 aborted: Customer table not found';
    END IF;

    SELECT COLUMN_TYPE INTO v_cust_pk_type
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND LOWER(TABLE_NAME) = 'customer'
      AND LOWER(COLUMN_NAME) = 'customerid'
    LIMIT 1;
    IF LOWER(v_cust_pk_type) NOT LIKE 'int%unsigned%' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Migration 004 aborted: Customer.CustomerID type incompatible with users.customer_id INT UNSIGNED';
    END IF;

    -- 4. Inspect existing users.role values: abort on unmapped roles
    SELECT COUNT(*) INTO v_unmapped_roles
    FROM users
    WHERE role NOT IN ('Analyst', 'Investigator', 'CUSTOMER', 'BANK_MANAGER', 'FRAUD_ANALYST');
    IF v_unmapped_roles > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Migration 004 aborted: users.role contains unmapped role(s) requiring manual review';
    END IF;

    -- 5. Inspect existing users.requested_role values: preserve NULL; abort on unmapped values
    SELECT COUNT(*) INTO v_unmapped_req_roles
    FROM users
    WHERE requested_role IS NOT NULL
      AND requested_role NOT IN ('CUSTOMER', 'BANK_MANAGER', 'FRAUD_ANALYST');
    IF v_unmapped_req_roles > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Migration 004 aborted: users.requested_role contains unmapped value(s) requiring manual review';
    END IF;

    -- 6. Protect migration_004_owned_objects registry itself
    SELECT COUNT(*) INTO v_reg_exists
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'migration_004_owned_objects';

    IF v_reg_exists > 0 THEN
        SELECT COUNT(*) INTO v_reg_cols
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND LOWER(TABLE_NAME) = 'migration_004_owned_objects'
          AND LOWER(COLUMN_NAME) IN ('object_type', 'object_name', 'created_by_004', 'registry_marker', 'recorded_at');
        IF v_reg_cols <> 5 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing migration_004_owned_objects has unexpected schema';
        END IF;

        SELECT COUNT(*) INTO v_reg_marker
        FROM migration_004_owned_objects
        WHERE object_type = 'REGISTRY'
          AND object_name = 'migration_004_owned_objects'
          AND created_by_004 = 1
          AND registry_marker = 'BFD_MIGRATION_004_REGISTRY_V1';
        IF v_reg_marker <> 1 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing migration_004_owned_objects is not owned by Migration 004';
        END IF;
    END IF;

    -- 7. Protect users_legacy_role_backup_004
    SELECT COUNT(*) INTO v_leg_exists
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users_legacy_role_backup_004';
    IF v_leg_exists > 0 THEN
        IF v_reg_exists = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing users_legacy_role_backup_004 is not owned by Migration 004';
        END IF;
        SELECT COUNT(*) INTO v_leg_owned
        FROM migration_004_owned_objects
        WHERE object_type = 'TABLE' AND object_name = 'users_legacy_role_backup_004' AND created_by_004 = 1;
        IF v_leg_owned = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing users_legacy_role_backup_004 is not owned by Migration 004';
        END IF;
        SELECT COUNT(*) INTO v_leg_cols
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND LOWER(TABLE_NAME) = 'users_legacy_role_backup_004'
          AND LOWER(COLUMN_NAME) IN ('user_id', 'username', 'legacy_role', 'backed_up_at');
        IF v_leg_cols <> 4 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: users_legacy_role_backup_004 has unexpected schema';
        END IF;
    END IF;

    -- 8. Protect users.phone
    SELECT COUNT(*) INTO v_phone_exists
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'phone';
    IF v_phone_exists > 0 THEN
        IF v_reg_exists = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing users.phone is not owned by Migration 004';
        END IF;
        SELECT COUNT(*) INTO v_phone_owned
        FROM migration_004_owned_objects
        WHERE object_type = 'COLUMN' AND object_name = 'users.phone' AND created_by_004 = 1;
        IF v_phone_owned = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing users.phone is not owned by Migration 004';
        END IF;
    END IF;

    -- 9. Protect users.customer_id
    SELECT COUNT(*) INTO v_custid_exists
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'customer_id';
    IF v_custid_exists > 0 THEN
        IF v_reg_exists = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing users.customer_id is not owned by Migration 004';
        END IF;
        SELECT COUNT(*) INTO v_custid_owned
        FROM migration_004_owned_objects
        WHERE object_type = 'COLUMN' AND object_name = 'users.customer_id' AND created_by_004 = 1;
        IF v_custid_owned = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing users.customer_id is not owned by Migration 004';
        END IF;
    END IF;

    -- 10. Protect uq_users_customer_id (ownership + exact definition)
    SELECT COUNT(*) INTO v_uq_exists
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND INDEX_NAME = 'uq_users_customer_id';
    IF v_uq_exists > 0 THEN
        IF v_reg_exists = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing uq_users_customer_id is not owned by Migration 004';
        END IF;
        SELECT COUNT(*) INTO v_uq_owned
        FROM migration_004_owned_objects
        WHERE object_type = 'INDEX' AND object_name = 'users.uq_users_customer_id' AND created_by_004 = 1;
        IF v_uq_owned = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing uq_users_customer_id is not owned by Migration 004';
        END IF;
        SELECT COUNT(*) INTO v_uq_valid
        FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND LOWER(TABLE_NAME) = 'users'
          AND INDEX_NAME = 'uq_users_customer_id'
          AND NON_UNIQUE = 0
          AND LOWER(COLUMN_NAME) = 'customer_id';
        IF v_uq_exists <> 1 OR v_uq_valid <> 1 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: owned uq_users_customer_id definition does not match UNIQUE(customer_id)';
        END IF;
    END IF;

    -- 11. Protect fk_users_customer (ownership + exact definition)
    SELECT COUNT(*) INTO v_fk_exists
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND CONSTRAINT_NAME = 'fk_users_customer';
    IF v_fk_exists > 0 THEN
        IF v_reg_exists = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing fk_users_customer is not owned by Migration 004';
        END IF;
        SELECT COUNT(*) INTO v_fk_owned
        FROM migration_004_owned_objects
        WHERE object_type = 'CONSTRAINT' AND object_name = 'users.fk_users_customer' AND created_by_004 = 1;
        IF v_fk_owned = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing fk_users_customer is not owned by Migration 004';
        END IF;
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
                SET MESSAGE_TEXT = 'Migration 004 aborted: owned fk_users_customer definition mismatch';
        END IF;
    END IF;

    -- 12. Protect audit_chain_head
    SELECT COUNT(*) INTO v_head_exists
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'audit_chain_head';
    IF v_head_exists > 0 THEN
        IF v_reg_exists = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing audit_chain_head is not owned by Migration 004';
        END IF;
        SELECT COUNT(*) INTO v_head_owned
        FROM migration_004_owned_objects
        WHERE object_type = 'TABLE' AND object_name = 'audit_chain_head' AND created_by_004 = 1;
        IF v_head_owned = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Migration 004 aborted: pre-existing audit_chain_head is not owned by Migration 004';
        END IF;
    END IF;
END$$

DELIMITER ;

CALL sp_verify_004_preconditions();
DROP PROCEDURE IF EXISTS sp_verify_004_preconditions;

-- Create ownership registry (if first run) and record self-marker
CREATE TABLE IF NOT EXISTS migration_004_owned_objects (
    object_type     VARCHAR(32)  NOT NULL,
    object_name     VARCHAR(128) NOT NULL,
    created_by_004  TINYINT(1)   NOT NULL DEFAULT 1,
    registry_marker VARCHAR(64)  NOT NULL DEFAULT 'BFD_MIGRATION_004_REGISTRY_V1',
    recorded_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (object_type, object_name)
) ENGINE=InnoDB;

INSERT IGNORE INTO migration_004_owned_objects (object_type, object_name, created_by_004, registry_marker)
VALUES ('REGISTRY', 'migration_004_owned_objects', 1, 'BFD_MIGRATION_004_REGISTRY_V1');

-- 1. Preserve legacy Analyst / Investigator role labels before mapping to FRAUD_ANALYST
CREATE TABLE IF NOT EXISTS users_legacy_role_backup_004 (
    user_id      INT UNSIGNED NOT NULL PRIMARY KEY,
    username     VARCHAR(50)  NOT NULL,
    legacy_role  VARCHAR(32)  NOT NULL,
    backed_up_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT IGNORE INTO migration_004_owned_objects (object_type, object_name, created_by_004)
VALUES ('TABLE', 'users_legacy_role_backup_004', 1);

INSERT IGNORE INTO users_legacy_role_backup_004 (user_id, username, legacy_role)
SELECT user_id, username, role
FROM users
WHERE role IN ('Analyst', 'Investigator');

-- 2. Widen users.role to union of legacy + 3-role ENUM first so mapping works under strict SQL mode,
--    then map Analyst / Investigator -> FRAUD_ANALYST, then narrow to the 3 active roles.
ALTER TABLE users
    MODIFY COLUMN role ENUM(
        'Analyst',
        'Investigator',
        'CUSTOMER',
        'BANK_MANAGER',
        'FRAUD_ANALYST'
    ) NOT NULL DEFAULT 'CUSTOMER';

UPDATE users
SET role = 'FRAUD_ANALYST'
WHERE role IN ('Analyst', 'Investigator');

ALTER TABLE users
    MODIFY COLUMN role ENUM('CUSTOMER', 'BANK_MANAGER', 'FRAUD_ANALYST') NOT NULL DEFAULT 'CUSTOMER';

-- Keep requested_role DEFAULT NULL so existing approved users never get a misleading requested_role.
ALTER TABLE users
    MODIFY COLUMN requested_role ENUM('CUSTOMER', 'BANK_MANAGER', 'FRAUD_ANALYST') NULL DEFAULT NULL;

-- 3. Add phone, customer_id, uq_users_customer_id, fk_users_customer idempotently & record ownership
SET @sql = IF(
    NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'phone'
    ),
    'ALTER TABLE users ADD COLUMN phone VARCHAR(20) NULL AFTER email',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
INSERT IGNORE INTO migration_004_owned_objects (object_type, object_name, created_by_004)
VALUES ('COLUMN', 'users.phone', 1);

SET @sql = IF(
    NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND LOWER(COLUMN_NAME) = 'customer_id'
    ),
    'ALTER TABLE users ADD COLUMN customer_id INT UNSIGNED NULL AFTER employee_id',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
INSERT IGNORE INTO migration_004_owned_objects (object_type, object_name, created_by_004)
VALUES ('COLUMN', 'users.customer_id', 1);

SET @sql = IF(
    NOT EXISTS (
        SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND INDEX_NAME = 'uq_users_customer_id'
    ),
    'ALTER TABLE users ADD CONSTRAINT uq_users_customer_id UNIQUE (customer_id)',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
INSERT IGNORE INTO migration_004_owned_objects (object_type, object_name, created_by_004)
VALUES ('INDEX', 'users.uq_users_customer_id', 1);

SET @sql = IF(
    NOT EXISTS (
        SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
        WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'users' AND CONSTRAINT_NAME = 'fk_users_customer'
    ),
    'ALTER TABLE users ADD CONSTRAINT fk_users_customer FOREIGN KEY (customer_id) REFERENCES Customer(CustomerID) ON UPDATE CASCADE ON DELETE SET NULL',
    'DO 0'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
INSERT IGNORE INTO migration_004_owned_objects (object_type, object_name, created_by_004)
VALUES ('CONSTRAINT', 'users.fk_users_customer', 1);

-- 4. Dedicated single-row chain-head lock table for concurrent audit_logs writes
CREATE TABLE IF NOT EXISTS audit_chain_head (
    chain_id    TINYINT UNSIGNED NOT NULL PRIMARY KEY,
    last_log_id BIGINT UNSIGNED  NOT NULL DEFAULT 0,
    last_hash   CHAR(64)         NOT NULL,
    updated_at  DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT IGNORE INTO migration_004_owned_objects (object_type, object_name, created_by_004)
VALUES ('TABLE', 'audit_chain_head', 1);

INSERT IGNORE INTO audit_chain_head (chain_id, last_log_id, last_hash)
VALUES (1, 0, REPEAT('0', 64));
