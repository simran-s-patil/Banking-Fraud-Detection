# Rehearsal plan • 33070 only

**Not approved for execution.** Use [the consolidated Mac operator checklist](FRAUD_RESPONSE_OWNER_FINAL_SETUP.md). The shared Mac service on 3306 is excluded from every write. Use a separate disposable process and storage, unique UUID, no replication or application traffic. Only the operator on the Mac connects via loopback. No public exposure. Never use the original application settings.

## Source review

The upstream 001 forward and rollback, 002, both 003 and both 004 scripts each explicitly select the shared database. Client default selection cannot override those statements. The 3306 baseline already has 001 authentication and 002 ModelVersion effects. Do not rerun either or source the migration directory. Verify the clone independently. If its state differs, stop. No extra copies of 001 or 002 are supplied.

| Stage | Static review and risks |
|---|---|
| 001 | Two CREATE TABLE IF NOT EXISTS with session FK and indexes. No backfill or dynamic statements. Rollback drops sessions and users and destroys credentials |
| 002 | One prepared conditional ALTER based on INFORMATION_SCHEMA with DATABASE(). Adds nullable ModelVersion without rewriting existing model values. No reversal supplied |
| 003 | Temporary sp_verify_003_preconditions checks signatures and guard ownership. DROP PROCEDURE IF EXISTS before and after, CALL, direct role and status ALTERs, 13 prepared statements using literal ALTER or DO 0. Initial APPROVED backfill, later PENDING_APPROVAL default. Two authentication tables and two audit triggers. Rollback has 14 prepared operations, helper and backup plus destructive drops and role conversion |
| 004 | Temporary sp_verify_004_preconditions checks prerequisites, existing objects, role values and ownership. Four prepared ALTER choices. Registry and legacy backup inserts, enum expansion, user role UPDATE, narrowing, nullable requested role, phone, customer FK and unique index, singleton chain head. Rollback has six prepared operations plus safety helper, lossy mapping, backup and object removal |
| 005 | Four tables, target FK ALTER, invoker view, five guards and two definer procedures. No schema switch, grants, dynamic SQL or legacy writes. Nine destructive reversal statements including removal of the circular FK. Remaining triggers disappear with tables |

The reviewed copies under rehearsal replace only the single USE line with a warning. SQL names resolve inside the selected schema. Metadata queries scope object checks by DATABASE(). No explicit outside schema or foreign definer is introduced. The CALLs in the prerequisites target their own temporary helpers. The legacy category triggers and validator require owner-visible scope verification. Never assume a hidden object is absent. Check for all helper collisions before the initial DROP. DDL commits implicitly. Partial runs cannot be repaired by rolling back a transaction.

## Artifact integrity and guard

- 003_rbac_and_registration.sql SHA-256 191f56060e9af850d30e8c180c5ef0c0f31a7e2fcdafb92bd9182583dcfc9c62
- 004_three_role_rbac.sql SHA-256 7d475f4cc44b37a946fe304f48b4418d5a40110402f3470fc6a04dd18eb3e668
- Forward 005 stays at database/migrations/005_fraud_response.sql SHA-256 370fc323378b3a17ecbc5e35706548b56eba2c1e5b73208e4402183802fb97ae. Verify both manifests including 005 auxiliaries.

Never source the copies directly. rehearsal/sql_review.py reads only the pinned bytes, splits the exact DELIMITER $$ blocks as complete statements and separates known one-line prepared sequences. Connector/Python receives no client directives. No arbitrary input script, rollback or grant is accepted. Python rehearsal.migrate accepts one stage at a time. No retries or reconnects. Review the package and validate against a trusted distribution before running. The checksums protect against drift, not a modified runner.

rehearsal/guard.py requires explicit schema, port, exact scope, interactive confirmation bound to the owner-recorded UUID and hidden password. Verifies DATABASE() first, server port, UUID, datadir, specific CURRENT_USER host, role, grant scope and server settings. Stage checks use a read-only transaction on the same connection before autocommit DDL. Role grants, global powers, unexpected schemas, wrong counts, changed enum, unexpected objects, helper conflicts or incomplete routine visibility stop the run. Manual owner checks cover effective least privilege, replication and full definitions. Guard values must come from the independent clone record. Do not derive them automatically from an unverified endpoint.

## Recovery sequence

1. Retain the verified original recovery point. Confirm the restarted process is the exact isolated clone. Verify the ten-table [baseline](FRAUD_RESPONSE_PHASE3C_PREFLIGHT.md), nine local FKs, allowed routine, counts, account, no views or sessions. No live clone evidence has yet been collected.
2. Apply only reviewed 003 after authorization. Inspect all 11 added user columns, default and backfill, unchanged active flag, two new tables, two append-only triggers and 13 FKs. Verify temporary helper removed. Save stage evidence.
3. Apply 004 after review. Require legacy backup and converted inactive FRAUD_ANALYST, final role enum, account status, ownership registry, customer FK, singleton chain and 14 FKs. Verify no unrelated row changes. Create and restore-test a post-004 recovery point before separate 005 approval.
4. Run 005 preflight as owner. After approval apply 005, reduce grants and run validation. Verify 19 tables, 27 FKs, Response_Resources, two new procedures and five new triggers. Preserve post-install recovery point. Provision fixtures only with approval. Preserve a clean post-fixture point. Execute [real trials](FRAUD_RESPONSE_REAL_MYSQL_TEST_PLAN.md) only on that clone.
5. On error stop traffic and close clients, record last completed statement and sanitized error, inventory actual state and restore the last known clean snapshot. No automatic replay or cleanup DML. Account grants and definer identity must be checked after every restore. Separately rehearse the complete 005 reversal on another disposable copy only after approval. Require exact target check, flags off, evidence retention and full 005 inventory. Verify post-004 objects and data survive. Never use the older reversal scripts here.

## 005 review

The three actor FKs reference unchanged unsigned INT users.user_id. Submission and owner cancellation require FRAUD_ANALYST, decision requires a different BANK_MANAGER. Service actor comes from the session. CUSTOMER denied. SQL tests active status, APPROVED and lock expiry. The transition trigger compares all payload fields including nulls and binary text. Only status and version are writable by runtime. The decision PK and generated unique open account and transaction slots protect uniqueness. Request and case locks precede the exclusive sender lock and position checks. Settlement can upgrade locks. Recovery consumes one whole open hold. The procedure subtracts prior recoveries when checking capacity under service ordering. Calls contain no transaction control. Write service commits decision, simulated effect, journal and final version together. Account balances, transaction amounts, predictions, scores, alerts and investigations are only read. Journal UPDATE and DELETE are blocked. Current usernames remain labels, not historical snapshots. Trusted clients could fabricate inserts. Real locking, effective grants, atomicity, validator behavior and MySQL syntax remain unverified.
