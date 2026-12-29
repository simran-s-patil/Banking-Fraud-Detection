# Phase 1 Migration Verification Report (Ownership-Hardened 004 on Port 33070)

**Migration Files Verified:**
- Stage A (untouched): `database/migrations/003_rbac_and_registration.sql`, `database/migrations/003_rbac_and_registration_rollback.sql`
- Stage B Phase 1 (ownership-hardened): `database/migrations/004_three_role_rbac.sql`, `database/migrations/004_three_role_rbac_rollback.sql`

**Target:** Disposable MySQL `127.0.0.1:33070` (`banking_fraud_detection`, MySQL `26.10.0`, datadir `/tmp/mysql-test-33070/data/`), shut down cleanly after testing (`PORT_33070_STOPPED`).  
**Original DB (`127.0.0.1:3306`) & Backup (`backups/banking_fraud_backup.sql`):** Untouched.

---

## 1. Ownership & Safety Checks Implemented in SQL
1. **Ownership Registry (`migration_004_owned_objects`):**
   - Includes `registry_marker = 'BFD_MIGRATION_004_REGISTRY_V1'` and self-registration row `('REGISTRY', 'migration_004_owned_objects', 1, 'BFD_MIGRATION_004_REGISTRY_V1')`.
   - Both `004_three_role_rbac.sql` (`sp_verify_004_preconditions`) and `004_three_role_rbac_rollback.sql` (`sp_verify_004_rollback_safety`) validate the 5-column schema and self-marker row before trusting the registry.
2. **Pre-existing Unowned Object Protection (`sp_verify_004_preconditions`):**
   - Checks `users_legacy_role_backup_004`, `users.phone`, `users.customer_id`, `uq_users_customer_id`, `fk_users_customer`, and `audit_chain_head` against `migration_004_owned_objects` before altering or reusing them; aborts with `SIGNAL SQLSTATE '45000'` if any exists without `created_by_004 = 1`.
3. **Definition Verification for Owned Objects:**
   - `uq_users_customer_id`: verifies `NON_UNIQUE = 0` and single column `customer_id` in `information_schema.STATISTICS`.
   - `fk_users_customer`: verifies `COLUMN_NAME = 'customer_id'`, `REFERENCED_TABLE_NAME = 'Customer'`, `REFERENCED_COLUMN_NAME = 'CustomerID'`, `UPDATE_RULE = 'CASCADE'`, `DELETE_RULE = 'SET NULL'` in `KEY_COLUMN_USAGE` + `REFERENTIAL_CONSTRAINTS`.
   - `users_legacy_role_backup_004`: verifies all 4 expected columns (`user_id`, `username`, `legacy_role`, `backed_up_at`).

---

## 2. Observed SQL Test Outputs on Disposable Port `33070`
1. **Pre-existing unowned `uq_users_customer_id` (intact after abort):**
   ```text
   T1_UNOWNED_UQ: ERROR 1644 (45000) at line 292: Migration 004 aborted: pre-existing uq_users_customer_id is not owned by Migration 004 | INTACT_COL: username
   ```
2. **Pre-existing unowned `fk_users_customer` (intact after abort):**
   ```text
   T2_UNOWNED_FK: ERROR 1644 (45000) at line 292: Migration 004 aborted: pre-existing fk_users_customer is not owned by Migration 004 | INTACT_FK: [('fk_users_customer', 'users')]
   ```
3. **Pre-existing unowned `migration_004_owned_objects` without valid marker (intact after abort):**
   ```text
   T3_UNOWNED_REGISTRY: ERROR 1644 (45000) at line 292: Migration 004 aborted: pre-existing migration_004_owned_objects is not owned by Migration 004 | INTACT_REG: [('COLUMN', 'users.phone', 'FAKE')]
   ```
4. **Pre-existing unowned `users_legacy_role_backup_004` (intact after abort):**
   ```text
   T4_UNOWNED_LEGACY_BKP: ERROR 1644 (45000) at line 292: Migration 004 aborted: pre-existing users_legacy_role_backup_004 is not owned by Migration 004 | INTACT_ROW: [('keep_me',)]
   ```
5. **Incorrect definitions of supposedly owned index & constraint:**
   ```text
   T5A_BAD_OWNED_UQ: ERROR 1644 (45000) at line 292: Migration 004 aborted: owned uq_users_customer_id definition does not match UNIQUE(customer_id)
   T5B_BAD_OWNED_FK: ERROR 1644 (45000) at line 292: Migration 004 aborted: owned fk_users_customer definition mismatch
   ```
6. **Normal first migration & repeat migration:**
   ```text
   T6_FIRST_AND_REPEAT_OK: [(1, 'janvishegde', 'FRAUD_ANALYST', None, 'APPROVED')] | owned_count: 7
   ```
7. **Strict-mode rollback & reapplication:**
   ```text
   T7_ROLLBACK_AND_REAPPLY_OK: after_rb= [(1, 'janvishegde', 'Analyst', None)] | after_reapply= [(1, 'janvishegde', 'FRAUD_ANALYST', None)]
   PORT_33070_STOPPED
   ```

## 3. Remaining Limitations
- Rollback narrowing of `users.role` and `users.requested_role` back to Migration `003` is inherently lossy for new `CUSTOMER`/`BANK_MANAGER` rows at the `users` table level; originals are preserved in `users_role_backup_004`.
- `migration_004_owned_objects` uses an application-level registry marker (`BFD_MIGRATION_004_REGISTRY_V1`) rather than external DDL signatures, which assumes no malicious DBA intentionally mimics both the 5-column schema and the self-marker row.
