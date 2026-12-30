# Mac owner • isolated Sentinel rehearsal only

**NO-GO now.** This supersedes V2. All instructions below are for later, separately authorized windows. Do not source upstream scripts, run a directory, use the shared instance or reuse a dual-schema account. No credentials, network addresses other than loopback or actual UUIDs belong in this handoff.

## A. What the owner needs to confirm first

Thank you for verifying the backup, ten restored counts, triggers and validator. Keep the verified baseline and checksum. No repeat baseline restore is requested. Please confirm availability of the same disposable instance, its original launch mechanism, unique server UUID, dedicated data directory and port, no replication or synchronization, no production clients and no real data. Supply only sanitized confirmation to the team. Keep the exact identifiers in the operator terminal.

Restart using the previously verified isolated launch configuration only. Its service label and paths are unknown here. Do not start the default service or guess a launch command. After authorized restart on the Mac, check the PID and files locally.

```sh
lsof -nP -iTCP:33070 -sTCP:LISTEN
lsof -nP -iTCP:3306 -sTCP:LISTEN
mysql --no-defaults --protocol=TCP --host=127.0.0.1 --port=33070 --skip-reconnect --database=banking_fraud_response_test --user="$FR_OWNER" --password
```

Set FR_OWNER privately to the authorized local owner username first. Require different PIDs, separate datadir, socket, logs and PID file. For **every** SQL connection type `SELECT DATABASE();` alone first and stop unless exactly `banking_fraud_response_test`. Inspect the next results locally and compare to independent records of this exact disposable instance.

```sql
SELECT @@server_uuid,@@port,@@datadir,@@socket,@@pid_file,@@bind_address,VERSION(),
       CURRENT_USER(),@@log_bin,@@log_bin_trust_function_creators,@@partial_revokes,
       @@sql_mode,@@foreign_key_checks,@@unique_checks,@@transaction_isolation;
SHOW REPLICA STATUS;
SHOW REPLICAS;
SELECT routine_name,security_type FROM information_schema.routines WHERE routine_schema=DATABASE();
SELECT trigger_name,event_object_table FROM information_schema.triggers WHERE trigger_schema=DATABASE();
SELECT table_name,engine FROM information_schema.tables WHERE table_schema=DATABASE();
```

Stop on replication, unexpected objects or identity mismatch. Verify scheduled automation, external sync, application routing and access rules independently. Require loopback-only MySQL for these commands. Remote participation may use an owner-approved Tailscale-only management session restricted to the named Windows peer by tailnet policy and host firewall. Run the tools on the Mac. No public listener, public forwarding, wildcard accounts or remote 33070 exposure required. If direct tailnet SQL is later requested, require separate review of explicit bind address, single peer firewall rule and host-specific reader, plus a revised guard. Do not change global settings. Owner must confirm the binary logging policy permits trigger creation with the proposed privileges. Stop if elevated rights appear necessary.

## B. Pre-installation • future owner approval only

Run from a reviewed checkout containing the complete package. Verify the application environment, not the Windows-only lock on Mac. Use Python 3.12 with the integrated requirements and pytest installed for the probe. Pin the exact values from the owner record, including the trailing slash of @@datadir. Keep them outside project files.

```sh
(cd rehearsal && shasum -a 256 -c SHA256SUMS) &&
(cd database/migrations && shasum -a 256 -c 005_SHA256SUMS)
export FR_DATABASE=banking_fraud_response_test FR_PORT=33070
printf 'Approved isolated server UUID: '; read -r FR_CLONE_UUID
printf 'Approved isolated datadir: '; read -r FR_CLONE_DIR
export FR_CLONE_UUID FR_CLONE_DIR
```

Stop on any failed check. Each run additionally prompts for a scope-specific phrase and hidden password. Written permission from both parties remains mandatory. Use fresh accounts in the owner's private account manager on the clone with unique generated credentials, no inherited roles, proxy access or existing grants. Use exactly the TCP loopback account hosts below. Check SHOW GRANTS and CURRENT_ROLE locally. No schema patterns beyond the literal test name. Backslash escapes on database-wide grants assume partial_revokes OFF. Stop if it differs.

Temporarily provision fr_objects only. It creates 003 guard triggers and remains the 005 definer. ALTER ROUTINE and EXECUTE cover the verification helpers. The temporary UPDATE grant is limited to the existing users.role backfill. Only a test schema is in scope. No DROP TABLE privilege.

```sql
GRANT CREATE, ALTER, REFERENCES, INDEX, CREATE VIEW, SHOW VIEW, CREATE ROUTINE, ALTER ROUTINE, EXECUTE, TRIGGER, INSERT, SELECT ON `banking\_fraud\_response\_test`.* TO 'fr_objects'@'127.0.0.1';
GRANT UPDATE (role) ON banking_fraud_response_test.users TO 'fr_objects'@'127.0.0.1';
SHOW GRANTS FOR 'fr_objects'@'127.0.0.1';
```

## C. Approved stages • one at a time, no batching

1. After approved identity and baseline verification run `FR_SCOPE=003 python3 -m rehearsal.migrate 003`. Confirm 12 tables, two new audit guards, approved but inactive legacy account and empty audit/token tables. Review before continuing.
2. With permission run `FR_SCOPE=004 python3 -m rehearsal.migrate 004`. Confirm 15 tables, one legacy backup, seven ownership entries, one zero chain head, three-role enum and inactive converted analyst. Use the SELECT-only 005 preflight as owner after the identity gate. Zero active staff is expected before fixtures. Require name and definer checks.
3. Obtain a **new post-004 recovery point**. Use the same verified private backup process, no concurrent DDL. The following terminal example assumes a verified owner login on this exact port.

```sh
umask 077
d=$(mktemp -d "$HOME/sentinel-post004.XXXXXXXX") &&
mysqldump --no-defaults --protocol=TCP --host=127.0.0.1 --port=33070 --user="$FR_OWNER" --password --single-transaction --routines --triggers --events --no-tablespaces --set-gtid-purged=OFF banking_fraud_response_test > "$d/post004.sql" &&
shasum -a 256 "$d/post004.sql"
```

Record separate definer grants and verify restore on an isolated copy. Lock installer login between windows. After separate 005 approval only, unlock it for `FR_SCOPE=005 python3 -m rehearsal.migrate 005`. Verify 19 tables and one view. On any error isolate and restore. Never retry a partly applied stage.

## D. Post-installation • owner only

Disconnect installer first. Lock login, revoke the temporary scope and inspect residual direct grants. Retain the account as definer. Remove any automatically created procedure ALTER ROUTINE grants individually if listed.

```sql
ALTER USER 'fr_objects'@'127.0.0.1' ACCOUNT LOCK;
REVOKE UPDATE (role) ON banking_fraud_response_test.users FROM 'fr_objects'@'127.0.0.1';
REVOKE CREATE, ALTER, REFERENCES, INDEX, CREATE VIEW, SHOW VIEW, CREATE ROUTINE, ALTER ROUTINE, EXECUTE, TRIGGER, INSERT, SELECT ON `banking\_fraud\_response\_test`.* FROM 'fr_objects'@'127.0.0.1';
SHOW GRANTS FOR 'fr_objects'@'127.0.0.1';
```

Only if each respective grant exists, use the matching line.

```sql
REVOKE ALTER ROUTINE ON PROCEDURE banking_fraud_response_test.sp_lock_response_sender FROM 'fr_objects'@'127.0.0.1';
REVOKE ALTER ROUTINE ON PROCEDURE banking_fraud_response_test.sp_apply_response FROM 'fr_objects'@'127.0.0.1';
```

Retain only these rights. LOCK TABLES is for the sender locking read. The definer never changes financial records. Its audit_logs trigger right preserves the two 003 guards.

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

Run 005_fraud_response_validate.sql as the owner after the identity guard and compare with [acceptance](FRAUD_RESPONSE_REAL_MYSQL_TEST_PLAN.md). Confirm SHOW CREATE for all new objects. Use a newly provisioned fr_test_runtime with only the following rights. No raw audit edits, direct position DML, legacy business updates, user provisioning or writes to authentication audit tables.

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
```

Optional fr_test_reader for selected business reads, session counts via COUNT(created_at), role counts and response inspection. Owner retains protected metadata checks.

```sql
GRANT SELECT ON `banking_fraud_response_test`.`Account` TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`AccountType` TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Customer` TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Fraud_Alert` TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Investigation` TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Merchant` TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Transaction` TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`TransactionType` TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT (role, is_active, status, locked_until) ON `banking_fraud_response_test`.`users` TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT (created_at) ON `banking_fraud_response_test`.`auth_sessions` TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON banking_fraud_response_test.Containment_Request TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON banking_fraud_response_test.Action_Approval TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON banking_fraud_response_test.Response_Position TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON banking_fraud_response_test.Fraud_Audit_Log TO 'fr_test_reader'@'127.0.0.1';
GRANT SELECT ON banking_fraud_response_test.Response_Resources TO 'fr_test_reader'@'127.0.0.1';
```

## E. Fixture window • separate approval

Temporarily provision fr_fixture. Confirm InnoDB, two valid synthetic senders, P2P_UPI and same local validator and trigger definitions. Restore a pre-fixture snapshot if needed.

```sql
GRANT SELECT (AccountNumber) ON banking_fraud_response_test.Account TO 'fr_fixture'@'127.0.0.1';
GRANT SELECT (TransactionTypeID, TypeName) ON banking_fraud_response_test.TransactionType TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (username,email,password_hash,role,is_active,status) ON banking_fraud_response_test.users TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (SenderAccountNumber,ReceiverUPIID,TransactionTypeID,Amount,Status) ON banking_fraud_response_test.`Transaction` TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (TransactionID,AlertReason,ReviewStatus) ON banking_fraud_response_test.Fraud_Alert TO 'fr_fixture'@'127.0.0.1';
GRANT INSERT (AlertID,InvestigatorName,StartDate,ResolutionDate,Outcome,ResolutionStatus) ON banking_fraud_response_test.Investigation TO 'fr_fixture'@'127.0.0.1';
GRANT SELECT (request_id) ON `banking_fraud_response_test`.`Containment_Request` TO 'fr_fixture'@'127.0.0.1';
GRANT SELECT (user_id) ON `banking_fraud_response_test`.`users` TO 'fr_fixture'@'127.0.0.1';
```

Run `FR_SCOPE=fixtures python3 -m backend.response_fixtures --database banking_fraud_response_test --confirm-disposable` only once after approval. Use three distinct private passwords. Check 4 users, 20004 transactions, 29 alerts and 5 investigations. Then retire the temporary account immediately, including after any failure.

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

## F. Trial window • separate destructive test approval

Save a fresh fixture snapshot. Temporarily provision fr_probe for negative controls only. It can attempt audit edits and change fixture role and status inside transactions. Never give these rights to runtime. No other clients may use this instance. Test runner requires both probe and runtime credentials locally.

```sql
GRANT SELECT (user_id,role,is_active,status,full_name,department,employee_id,requested_role,reviewed_by,reviewed_at,rejection_reason,failed_login_count,locked_until,password_changed_at), UPDATE (role,is_active,status) ON `banking_fraud_response_test`.`users` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT (id), INSERT (action,outcome,prev_hash,row_hash), UPDATE (outcome), DELETE ON `banking_fraud_response_test`.`audit_logs` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT (id) ON `banking_fraud_response_test`.`password_reset_tokens` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT, UPDATE (status,version,reason) ON `banking_fraud_response_test`.`Containment_Request` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT, INSERT ON `banking_fraud_response_test`.`Action_Approval` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT ON `banking_fraud_response_test`.`Response_Position` TO 'fr_probe'@'127.0.0.1';
GRANT SELECT, UPDATE (reason), DELETE ON `banking_fraud_response_test`.`Fraud_Audit_Log` TO 'fr_probe'@'127.0.0.1';
```

After explicit permission run `FR_SCOPE=tests python3 -m rehearsal.exercise`. Run owner validation again. Always disconnect, lock and revoke probe rights even on failure.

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

After the window disable runtime and reader access. Retain evidence privately and restore the disposable snapshot. Grants are managed separately from schema backups. For a reversal drill use only a second complete copy with independent approval, a new identity check, owner-only reversal rights and retention approval.

## G. What the project team can do independently

Review the scripts, run offline regressions, check hashes and plan acceptance without access. The authorized operator can run each approved command locally. Report only pass/fail, object counts, SQLSTATEs and checksum decisions. Do not share secrets, raw backups or grant dumps.
