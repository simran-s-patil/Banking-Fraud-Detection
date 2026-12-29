# Disposable clone permissions for the Mac owner

Future reference only. Follow the [handoff](../FRAUD_RESPONSE_PHASE3C_HANDOFF.md) stage gates. Never source this document. Use a verified local administrative session on the isolated clone only. Create fresh locked principals individually with unique credentials via the owner's secure provisioning tool. Use exactly the loopback accounts below, no inherited roles, wildcard hosts, global privileges or delegation. Verify partial_revokes is OFF for the escaped schema grants. Compare SHOW GRANTS and CURRENT_USER for each window. Unlock only the required identities for that window. Close sessions explicitly before locking, since a lock does not disconnect clients.

## Temporary installer for separately approved stages

```sql
GRANT CREATE, ALTER, REFERENCES, INDEX, CREATE VIEW, SHOW VIEW, CREATE ROUTINE, ALTER ROUTINE, EXECUTE, TRIGGER, INSERT, SELECT ON `banking\_fraud\_response\_test`.* TO 'fr_objects'@'127.0.0.1';
GRANT UPDATE (role) ON banking_fraud_response_test.users TO 'fr_objects'@'127.0.0.1';
SHOW GRANTS FOR 'fr_objects'@'127.0.0.1';
```

## After 005 disconnect and retire installer access

```sql
ALTER USER 'fr_objects'@'127.0.0.1' ACCOUNT LOCK;
REVOKE UPDATE (role) ON banking_fraud_response_test.users FROM 'fr_objects'@'127.0.0.1';
REVOKE CREATE, ALTER, REFERENCES, INDEX, CREATE VIEW, SHOW VIEW, CREATE ROUTINE, ALTER ROUTINE, EXECUTE, TRIGGER, INSERT, SELECT ON `banking\_fraud\_response\_test`.* FROM 'fr_objects'@'127.0.0.1';
SHOW GRANTS FOR 'fr_objects'@'127.0.0.1';
```

## Remove each automatic routine grant only if listed

```sql
REVOKE ALTER ROUTINE ON PROCEDURE banking_fraud_response_test.sp_lock_response_sender FROM 'fr_objects'@'127.0.0.1';
REVOKE ALTER ROUTINE ON PROCEDURE banking_fraud_response_test.sp_apply_response FROM 'fr_objects'@'127.0.0.1';
```

## Keep the locked definer for triggers, routines and view dependencies

```sql
GRANT LOCK TABLES ON `banking\_fraud\_response\_test`.* TO 'fr_objects'@'127.0.0.1';
GRANT SELECT (AccountNumber) ON `banking_fraud_response_test`.`Account` TO 'fr_objects'@'127.0.0.1';
GRANT SELECT (InvestigationID, AlertID, Outcome, ResolutionStatus) ON `banking_fraud_response_test`.`Investigation` TO 'fr_objects'@'127.0.0.1';
GRANT SELECT (AlertID, TransactionID) ON `banking_fraud_response_test`.`Fraud_Alert` TO 'fr_objects'@'127.0.0.1';
GRANT SELECT (TransactionID, SenderAccountNumber, Amount) ON `banking_fraud_response_test`.`Transaction` TO 'fr_objects'@'127.0.0.1';
GRANT SELECT (user_id, role, is_active, status, locked_until) ON `banking_fraud_response_test`.`users` TO 'fr_objects'@'127.0.0.1';
GRANT SELECT, TRIGGER ON `banking_fraud_response_test`.`Containment_Request` TO 'fr_objects'@'127.0.0.1';
GRANT SELECT, TRIGGER ON `banking_fraud_response_test`.`Action_Approval` TO 'fr_objects'@'127.0.0.1';
GRANT TRIGGER ON `banking_fraud_response_test`.`Fraud_Audit_Log` TO 'fr_objects'@'127.0.0.1';
GRANT SELECT, INSERT (open_id, held_transaction, restricted_account, activated_at), UPDATE (closed_by, closed_at) ON `banking_fraud_response_test`.`Response_Position` TO 'fr_objects'@'127.0.0.1';
GRANT EXECUTE ON PROCEDURE `banking_fraud_response_test`.sp_lock_response_sender TO 'fr_objects'@'127.0.0.1';
GRANT EXECUTE ON PROCEDURE `banking_fraud_response_test`.sp_apply_response TO 'fr_objects'@'127.0.0.1';
GRANT TRIGGER ON `banking_fraud_response_test`.`audit_logs` TO 'fr_objects'@'127.0.0.1';
```

## Runtime for checks and approved application operations

```sql
GRANT SELECT ON `banking_fraud_response_test`.`Account` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`AccountType` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Customer` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Fraud_Alert` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Investigation` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Merchant` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Transaction` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`TransactionType` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT (user_id, username, email, password_hash, role, is_active, status, locked_until) ON `banking_fraud_response_test`.`users` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT (session_id, user_id, csrf_token, expires_at, revoked_at), INSERT (session_id, user_id, csrf_token, expires_at, created_at), UPDATE (revoked_at) ON `banking_fraud_response_test`.`auth_sessions` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT, INSERT (investigation_id, account_number, action, amount, target_id, reason, maker_id, idem, created_at, transaction_id, original_amount), UPDATE (status, version) ON `banking_fraud_response_test`.`Containment_Request` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT, INSERT (request_id, checker_id, decision, reason, decided_at) ON `banking_fraud_response_test`.`Action_Approval` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT, INSERT (request_id, actor_id, event, previous_state, new_state, reason, occurred_at) ON `banking_fraud_response_test`.`Fraud_Audit_Log` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Response_Position` TO 'fr_test_runtime'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Response_Resources` TO 'fr_test_runtime'@'127.0.0.1';
GRANT EXECUTE ON PROCEDURE `banking_fraud_response_test`.sp_lock_response_sender TO 'fr_test_runtime'@'127.0.0.1';
GRANT EXECUTE ON PROCEDURE `banking_fraud_response_test`.sp_apply_response TO 'fr_test_runtime'@'127.0.0.1';
SHOW GRANTS FOR 'fr_test_runtime'@'127.0.0.1';
```

## Close fr_test_runtime after its last approved use

```sql
ALTER USER 'fr_test_runtime'@'127.0.0.1' ACCOUNT LOCK;
REVOKE SELECT ON `banking_fraud_response_test`.`Account` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT ON `banking_fraud_response_test`.`AccountType` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT ON `banking_fraud_response_test`.`Customer` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT ON `banking_fraud_response_test`.`Fraud_Alert` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT ON `banking_fraud_response_test`.`Investigation` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT ON `banking_fraud_response_test`.`Merchant` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT ON `banking_fraud_response_test`.`Transaction` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT ON `banking_fraud_response_test`.`TransactionType` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT (user_id, username, email, password_hash, role, is_active, status, locked_until) ON `banking_fraud_response_test`.`users` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT (session_id, user_id, csrf_token, expires_at, revoked_at), INSERT (session_id, user_id, csrf_token, expires_at, created_at), UPDATE (revoked_at) ON `banking_fraud_response_test`.`auth_sessions` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT, INSERT (investigation_id, account_number, action, amount, target_id, reason, maker_id, idem, created_at, transaction_id, original_amount), UPDATE (status, version) ON `banking_fraud_response_test`.`Containment_Request` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT, INSERT (request_id, checker_id, decision, reason, decided_at) ON `banking_fraud_response_test`.`Action_Approval` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT, INSERT (request_id, actor_id, event, previous_state, new_state, reason, occurred_at) ON `banking_fraud_response_test`.`Fraud_Audit_Log` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT ON `banking_fraud_response_test`.`Response_Position` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE SELECT ON `banking_fraud_response_test`.`Response_Resources` FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE EXECUTE ON PROCEDURE `banking_fraud_response_test`.sp_lock_response_sender FROM 'fr_test_runtime'@'127.0.0.1';
REVOKE EXECUTE ON PROCEDURE `banking_fraud_response_test`.sp_apply_response FROM 'fr_test_runtime'@'127.0.0.1';
```

## Temporary provisioning window

```sql
GRANT SELECT (AccountNumber) ON banking_fraud_response_test.Account TO 'fr_fixture'@'127.0.0.1';
GRANT SELECT (TransactionTypeID, TypeName) ON banking_fraud_response_test.TransactionType TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (username,email,password_hash,role,is_active,status) ON banking_fraud_response_test.users TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (SenderAccountNumber,ReceiverUPIID,TransactionTypeID,Amount,Status) ON banking_fraud_response_test.`Transaction` TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (TransactionID,AlertReason,ReviewStatus) ON banking_fraud_response_test.Fraud_Alert TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (AlertID,InvestigatorName,StartDate,ResolutionDate,Outcome,ResolutionStatus) ON banking_fraud_response_test.Investigation TO 'fr_fixture'@'127.0.0.1';
GRANT SELECT (request_id) ON `banking_fraud_response_test`.`Containment_Request` TO 'fr_fixture'@'127.0.0.1';
GRANT SELECT (user_id) ON `banking_fraud_response_test`.`users` TO 'fr_fixture'@'127.0.0.1';
SHOW GRANTS FOR 'fr_fixture'@'127.0.0.1';
```

## Close fr_fixture after its last approved use

```sql
ALTER USER 'fr_fixture'@'127.0.0.1' ACCOUNT LOCK;
REVOKE SELECT (AccountNumber) ON banking_fraud_response_test.Account FROM 'fr_fixture'@'127.0.0.1';
REVOKE SELECT (TransactionTypeID, TypeName) ON banking_fraud_response_test.TransactionType FROM 'fr_fixture'@'127.0.0.1';
REVOKE INSERT (username,email,password_hash,role,is_active,status) ON banking_fraud_response_test.users FROM 'fr_fixture'@'127.0.0.1';
REVOKE INSERT (SenderAccountNumber,ReceiverUPIID,TransactionTypeID,Amount,Status) ON banking_fraud_response_test.`Transaction` FROM 'fr_fixture'@'127.0.0.1';
REVOKE INSERT (TransactionID,AlertReason,ReviewStatus) ON banking_fraud_response_test.Fraud_Alert FROM 'fr_fixture'@'127.0.0.1';
REVOKE INSERT (AlertID,InvestigatorName,StartDate,ResolutionDate,Outcome,ResolutionStatus) ON banking_fraud_response_test.Investigation FROM 'fr_fixture'@'127.0.0.1';
REVOKE SELECT (request_id) ON `banking_fraud_response_test`.`Containment_Request` FROM 'fr_fixture'@'127.0.0.1';
REVOKE SELECT (user_id) ON `banking_fraud_response_test`.`users` FROM 'fr_fixture'@'127.0.0.1';
```

## Temporary destructive negative tests only

```sql
GRANT SELECT (user_id,role,is_active,status,full_name,department,employee_id,requested_role,reviewed_by,reviewed_at,rejection_reason,failed_login_count,locked_until,password_changed_at), UPDATE (role,is_active,status) ON `banking_fraud_response_test`.`users` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT (id), INSERT (action,outcome,prev_hash,row_hash), UPDATE (outcome), DELETE ON `banking_fraud_response_test`.`audit_logs` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT (id) ON `banking_fraud_response_test`.`password_reset_tokens` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT, UPDATE (status,version,reason) ON `banking_fraud_response_test`.`Containment_Request` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT, INSERT ON `banking_fraud_response_test`.`Action_Approval` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Response_Position` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT, UPDATE (reason), DELETE ON `banking_fraud_response_test`.`Fraud_Audit_Log` TO 'fr_probe'@'127.0.0.1';
SHOW GRANTS FOR 'fr_probe'@'127.0.0.1';
```

## Close fr_probe after its last approved use

```sql
ALTER USER 'fr_probe'@'127.0.0.1' ACCOUNT LOCK;
REVOKE SELECT (user_id,role,is_active,status,full_name,department,employee_id,requested_role,reviewed_by,reviewed_at,rejection_reason,failed_login_count,locked_until,password_changed_at), UPDATE (role,is_active,status) ON `banking_fraud_response_test`.`users` FROM 'fr_probe'@'127.0.0.1';
REVOKE SELECT (id), INSERT (action,outcome,prev_hash,row_hash), UPDATE (outcome), DELETE ON `banking_fraud_response_test`.`audit_logs` FROM 'fr_probe'@'127.0.0.1';
REVOKE SELECT (id) ON `banking_fraud_response_test`.`password_reset_tokens` FROM 'fr_probe'@'127.0.0.1';
REVOKE SELECT, UPDATE (status,version,reason) ON `banking_fraud_response_test`.`Containment_Request` FROM 'fr_probe'@'127.0.0.1';
REVOKE SELECT, INSERT ON `banking_fraud_response_test`.`Action_Approval` FROM 'fr_probe'@'127.0.0.1';
REVOKE SELECT ON `banking_fraud_response_test`.`Response_Position` FROM 'fr_probe'@'127.0.0.1';
REVOKE SELECT, UPDATE (reason), DELETE ON `banking_fraud_response_test`.`Fraud_Audit_Log` FROM 'fr_probe'@'127.0.0.1';
```
