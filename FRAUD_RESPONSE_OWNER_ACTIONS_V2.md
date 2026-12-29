# Mac owner checklist • 005 • proposed commands only

**Hold installation.** Nothing here grants approval. Use only a disposable isolated MySQL service with synthetic data. No replication, production routing, shared credentials or concurrent schema changes. Keep both flags off. Do not send credentials, raw grants or backups.

## 1. Before migration

With permission for a new read-only preflight, use an existing authorized local profile. From the repository root run these in a terminal.

```sh
(cd database/migrations && shasum -a 256 -c 005_SHA256SUMS)
mysql --skip-reconnect --database=banking_fraud_response_test
```

On **every connection** run `SELECT DATABASE();` alone first. Stop unless the exact value is `banking_fraud_response_test`. Never use a client that continues on errors. Inspect locally.

```sql
SELECT VERSION(), @@version_comment, @@sql_mode, @@default_storage_engine,
       @@foreign_key_checks, @@unique_checks, @@log_bin, @@log_bin_trust_function_creators,
       @@partial_revokes, @@lower_case_table_names, @@transaction_isolation, @@time_zone;
SELECT table_name,engine FROM information_schema.tables WHERE table_schema=DATABASE();
SELECT column_name,column_type,is_nullable,column_default FROM information_schema.columns
 WHERE table_schema=DATABASE() AND table_name='users' ORDER BY ordinal_position;
SELECT routine_name,definer,security_type FROM information_schema.routines WHERE routine_schema=DATABASE();
SHOW CREATE PROCEDURE banking_fraud_response_test.sp_validate_transaction_category;
SHOW CREATE TRIGGER banking_fraud_response_test.trg_txn_category_bi;
SHOW CREATE TRIGGER banking_fraud_response_test.trg_txn_category_bu;
```

Confirm five IN parameters in order (unsigned INT, unsigned BIGINT, VARCHAR(100), unsigned INT, VARCHAR(100)), both category rules, no cross-schema calls or writes and working definer execution. Hidden routines require the actual owner. Never infer absence from an empty catalog. Verify absence of all 005 names and temporary migration routines before DDL.

Before any change, obtain project and owner approval for the operator, target, trial scope and restore window. Take a private baseline backup using an authorized profile. Retain separate restricted records of users, grants and definers. Back up again after 004.

```sh
umask 077
d=$(mktemp -d "$HOME/sentinel-disposable.XXXXXXXX") &&
mysqldump --single-transaction --routines --triggers --events --no-tablespaces --set-gtid-purged=OFF banking_fraud_response_test > "$d/base.sql" &&
shasum -a 256 "$d/base.sql"
```

Require a successful restore on a different isolated server, same test schema, with definitions, row counts, authentication and trigger privileges verified. Confirm MySQL version and trigger policy permit this installation. Do not relax binary logging or grant global privileges.

## 2. Installation window only

Check actual 001–004 effects against [readiness](FRAUD_RESPONSE_MIGRATION_READINESS.md). The upstream files explicitly switch schemas. Never source them as shipped. For missing prerequisites require separately reviewed test-only copies with the schema switch removed, independent hashes and approvals. Use an owner-controlled test-only operator with necessary object privileges and stop on error. Never use the web identity. After 004, repeat the database identity guard and inspect `database/migrations/005_fraud_response_preflight.sql` with the owner. Check all results before 005. Missing staff must be resolved before application trials.

Provision fresh isolated accounts with unique private authentication using your local administrative process. No inherited roles, other grants, wildcard hosts or proxy access. The commands assume local socket identities for installer, runtime and reader. For a remote test client instead substitute its single verified host privately and require protected transport. The fixture script uses Mac loopback TCP. Recheck CURRENT_USER() locally. The schema-grant backslashes require partial_revokes OFF. If different, stop for review. Object-specific names are literal.

### Temporary installer and future definer

```sql
GRANT CREATE, ALTER, REFERENCES, INDEX, CREATE VIEW, SHOW VIEW, CREATE ROUTINE, TRIGGER, INSERT, SELECT ON `banking\_fraud\_response\_test`.* TO 'fr_objects'@'localhost';
```

Run only the reviewed 005 forward file as fr_objects, from the repository root, in a client supporting DELIMITER and configured to stop on error. After the separate target guard use `SOURCE database/migrations/005_fraud_response.sql` once. Capture completed objects. On failure isolate and restore the clean snapshot. Do not retry or run a destructive reversal on partial DDL.

## 3. After installation

### Retain the definer and remove temporary rights

From the owner session lock login and revoke the temporary schema grant. Inspect SHOW GRANTS for automatically assigned ALTER ROUTINE on each new procedure and revoke that right where present. Require the reduced grants below and verify SHOW CREATE for every definer before traffic.

```sql
ALTER USER 'fr_objects'@'localhost' ACCOUNT LOCK;
REVOKE CREATE, ALTER, REFERENCES, INDEX, CREATE VIEW, SHOW VIEW, CREATE ROUTINE, TRIGGER, INSERT, SELECT ON `banking\_fraud\_response\_test`.* FROM 'fr_objects'@'localhost';
SHOW GRANTS FOR 'fr_objects'@'localhost';
```

Only for entries actually granted automatically, revoke individually.

```sql
REVOKE ALTER ROUTINE ON PROCEDURE banking_fraud_response_test.sp_lock_response_sender FROM 'fr_objects'@'localhost';
REVOKE ALTER ROUTINE ON PROCEDURE banking_fraud_response_test.sp_apply_response FROM 'fr_objects'@'localhost';
```

```sql
GRANT LOCK TABLES ON `banking\_fraud\_response\_test`.* TO 'fr_objects'@'localhost';
GRANT SELECT (AccountNumber) ON `banking_fraud_response_test`.`Account` TO 'fr_objects'@'localhost';
GRANT SELECT (InvestigationID, AlertID, Outcome, ResolutionStatus) ON `banking_fraud_response_test`.`Investigation` TO 'fr_objects'@'localhost';
GRANT SELECT (AlertID, TransactionID) ON `banking_fraud_response_test`.`Fraud_Alert` TO 'fr_objects'@'localhost';
GRANT SELECT (TransactionID, SenderAccountNumber, Amount) ON `banking_fraud_response_test`.`Transaction` TO 'fr_objects'@'localhost';
GRANT SELECT (user_id, role, is_active, status, locked_until) ON `banking_fraud_response_test`.`users` TO 'fr_objects'@'localhost';
GRANT SELECT, TRIGGER ON `banking_fraud_response_test`.`Containment_Request` TO 'fr_objects'@'localhost';
GRANT SELECT, TRIGGER ON `banking_fraud_response_test`.`Action_Approval` TO 'fr_objects'@'localhost';
GRANT TRIGGER ON `banking_fraud_response_test`.`Fraud_Audit_Log` TO 'fr_objects'@'localhost';
GRANT SELECT, INSERT (open_id, held_transaction, restricted_account, activated_at), UPDATE (closed_by, closed_at) ON `banking_fraud_response_test`.`Response_Position` TO 'fr_objects'@'localhost';
GRANT EXECUTE ON PROCEDURE `banking_fraud_response_test`.sp_lock_response_sender TO 'fr_objects'@'localhost';
GRANT EXECUTE ON PROCEDURE `banking_fraud_response_test`.sp_apply_response TO 'fr_objects'@'localhost';
```

The sender helper needs SELECT plus a locking privilege. The retained schema LOCK TABLES avoids granting financial updates. Confirm this works on the actual server and keep the definer locked.

### Test runtime for legacy reads, authentication and simulation only

```sql
GRANT SELECT ON `banking_fraud_response_test`.`Account` TO 'fr_test_runtime'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`AccountType` TO 'fr_test_runtime'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Customer` TO 'fr_test_runtime'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Fraud_Alert` TO 'fr_test_runtime'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Investigation` TO 'fr_test_runtime'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Merchant` TO 'fr_test_runtime'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Transaction` TO 'fr_test_runtime'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`TransactionType` TO 'fr_test_runtime'@'localhost';
GRANT SELECT (user_id, username, email, password_hash, role, is_active, status, locked_until) ON `banking_fraud_response_test`.`users` TO 'fr_test_runtime'@'localhost';
GRANT SELECT (session_id, user_id, csrf_token, expires_at, revoked_at), INSERT (session_id, user_id, csrf_token, expires_at, created_at), UPDATE (revoked_at) ON `banking_fraud_response_test`.`auth_sessions` TO 'fr_test_runtime'@'localhost';
GRANT SELECT, INSERT (investigation_id, account_number, action, amount, target_id, reason, maker_id, idem, created_at, transaction_id, original_amount), UPDATE (status, version) ON `banking_fraud_response_test`.`Containment_Request` TO 'fr_test_runtime'@'localhost';
GRANT SELECT, INSERT (request_id, checker_id, decision, reason, decided_at) ON `banking_fraud_response_test`.`Action_Approval` TO 'fr_test_runtime'@'localhost';
GRANT SELECT, INSERT (request_id, actor_id, event, previous_state, new_state, reason, occurred_at) ON `banking_fraud_response_test`.`Fraud_Audit_Log` TO 'fr_test_runtime'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Response_Position` TO 'fr_test_runtime'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Response_Resources` TO 'fr_test_runtime'@'localhost';
GRANT EXECUTE ON PROCEDURE `banking_fraud_response_test`.sp_lock_response_sender TO 'fr_test_runtime'@'localhost';
GRANT EXECUTE ON PROCEDURE `banking_fraud_response_test`.sp_apply_response TO 'fr_test_runtime'@'localhost';
```

No direct position writes, legacy mutations, DDL, account provisioning, audit edits or authentication audit-chain writes. Test the request locking read with column-limited UPDATE. Do not widen permissions to hide a failure. The invoker view requires underlying SELECT.

### Optional reader

```sql
GRANT SELECT ON `banking_fraud_response_test`.`Account` TO 'fr_test_reader'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`AccountType` TO 'fr_test_reader'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Customer` TO 'fr_test_reader'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Fraud_Alert` TO 'fr_test_reader'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Investigation` TO 'fr_test_reader'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Merchant` TO 'fr_test_reader'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`Transaction` TO 'fr_test_reader'@'localhost';
GRANT SELECT ON `banking_fraud_response_test`.`TransactionType` TO 'fr_test_reader'@'localhost';
GRANT SELECT (role, is_active, status, locked_until) ON `banking_fraud_response_test`.`users` TO 'fr_test_reader'@'localhost';
GRANT SELECT (created_at) ON `banking_fraud_response_test`.`auth_sessions` TO 'fr_test_reader'@'localhost';
GRANT SELECT ON banking_fraud_response_test.Containment_Request TO 'fr_test_reader'@'localhost';
GRANT SELECT ON banking_fraud_response_test.Action_Approval TO 'fr_test_reader'@'localhost';
GRANT SELECT ON banking_fraud_response_test.Response_Position TO 'fr_test_reader'@'localhost';
GRANT SELECT ON banking_fraud_response_test.Fraud_Audit_Log TO 'fr_test_reader'@'localhost';
GRANT SELECT ON banking_fraud_response_test.Response_Resources TO 'fr_test_reader'@'localhost';
```

Use COUNT(created_at) for session counts. Owner handles protected metadata and preflight inventory.

### Temporary fixture operator on a disposable clone only

```sql
GRANT SELECT (AccountNumber) ON banking_fraud_response_test.Account TO 'fr_fixture'@'127.0.0.1';
GRANT SELECT (TransactionTypeID, TypeName) ON banking_fraud_response_test.TransactionType TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (username,email,password_hash,role,is_active,status) ON banking_fraud_response_test.users TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (SenderAccountNumber,ReceiverUPIID,TransactionTypeID,Amount,Status) ON banking_fraud_response_test.`Transaction` TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (TransactionID,AlertReason,ReviewStatus) ON banking_fraud_response_test.Fraud_Alert TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (AlertID,InvestigatorName,StartDate,ResolutionDate,Outcome,ResolutionStatus) ON banking_fraud_response_test.Investigation TO 'fr_fixture'@'127.0.0.1';
```

Only after fixture approval, from the repository root on the isolated Mac with the application environment installed, run once interactively.

```sh
python3 -m backend.response_fixtures --database banking_fraud_response_test --confirm-disposable
```

Lock the fixture operator immediately after the run and revoke the grants. Verify no alternate host account remains.

```sql
ALTER USER 'fr_fixture'@'127.0.0.1' ACCOUNT LOCK;
REVOKE SELECT (AccountNumber) ON banking_fraud_response_test.Account FROM 'fr_fixture'@'127.0.0.1';
REVOKE SELECT (TransactionTypeID, TypeName) ON banking_fraud_response_test.TransactionType FROM 'fr_fixture'@'127.0.0.1';
REVOKE INSERT (username,email,password_hash,role,is_active,status) ON banking_fraud_response_test.users FROM 'fr_fixture'@'127.0.0.1';
REVOKE INSERT (SenderAccountNumber,ReceiverUPIID,TransactionTypeID,Amount,Status) ON banking_fraud_response_test.`Transaction` FROM 'fr_fixture'@'127.0.0.1';
REVOKE INSERT (TransactionID,AlertReason,ReviewStatus) ON banking_fraud_response_test.Fraud_Alert FROM 'fr_fixture'@'127.0.0.1';
REVOKE INSERT (AlertID,InvestigatorName,StartDate,ResolutionDate,Outcome,ResolutionStatus) ON banking_fraud_response_test.Investigation FROM 'fr_fixture'@'127.0.0.1';
```

Verify the post-install validation script, negative permissions, trigger behavior and full acceptance plan with the project team. Restore the isolated snapshot for cleanup. Do not delete individual audit or banking records. Confirm no temporary grants survive restoration. Return sanitized pass/fail and checksums only.

## 4. Project team work

We can independently review checksums, run mocked tests and the isolated preview, prepare scope-specific test copies and review the role matrix. Only after authorization can we conduct restricted preflight, application trials and races. The owner controls backup, restoration, routine visibility, grants, policy and final sign-off.
