# Phase 3C • integrated read-only preflight • 29 December 2026

**GO for offline preparation only. NO-GO for DDL, account changes, application login, fixtures and write tests.** First rehearsal belongs on the separate 33070 clone. Never use the dual-schema connection for changes. This local record has no credentials or network addresses.

## Evidence boundary

Checked clean integration/sentinel-fraud-response at 0b3be838109a2f14bcf07455085fe0b5d7392470 before preparation. All five LF digests matched database/migrations/005_SHA256SUMS. Reviewed the integration, readiness, owner V2 and regression reports, all migrations including reversals, authorization, fixture and privilege code. The [final checklist](FRAUD_RESPONSE_OWNER_FINAL_SETUP.md) supersedes V2 for the rehearsal, in particular its old fixture target and local account hosts.

Tailscale running, expected laptop address matched, Mac online. TCP 3306 reachable. TCP 33070 unavailable, consistent with reported shutdown. No MySQL session on 33070. No dedicated reader reported. One explicitly approved connection on 3306 used the existing account with a literal test schema, independently pinned endpoint and no application startup. First application query SELECT DATABASE() matched banking_fraud_response_test. Checked socket peer, server port, authenticated principal and role. Started Connector/Python REPEATABLE READ with readonly=True. Inspected a fixed list of metadata, own grants and aggregate SELECTs only, rolled back and closed. No application authentication data values retrieved. No original schema access.

At 10:54:45 UTC, MySQL Community Server - GPL 26.10.0, InnoDB, REPEATABLE-READ, SYSTEM / IST, utf8mb4_0900_ai_ci, lower_case_table_names 2. Binary logging on, log_bin_trust_function_creators 0, partial_revokes 0, foreign_key_checks and unique_checks 1. SQL mode includes ONLY_FULL_GROUP_BY, STRICT_TRANS_TABLES, NO_ZERO_IN_DATE, NO_ZERO_DATE, ERROR_FOR_DIVISION_BY_ZERO and NO_ENGINE_SUBSTITUTION. Repeat independently on 33070. Metadata does not certify DDL, locking or trigger compatibility.

No active role. Global USAGE and test SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES, INDEX, ALTER, CREATE TEMPORARY TABLES, SHOW VIEW and TRIGGER. No test CREATE VIEW, CREATE ROUTINE, ALTER ROUTINE or EXECUTE observed. Existing wider access is unacceptable even if missing privileges were added.

## Exact baseline on 3306

| InnoDB table | Columns | Rows |
|---|---:|---:|
| Customer | 8 | 500 |
| AccountType | 3 | 2 |
| Account | 6 | 800 |
| Merchant | 5 | 60 |
| TransactionType | 3 | 2 |
| Transaction | 18 | 20,000 |
| Fraud_Alert | 6 | 25 |
| Investigation | 8 | 1 |
| users | 7 | 1 |
| auth_sessions | 6 | 0 |

70 columns, 10 primary keys, 8 unique constraints, 9 FKs, 9 CHECKs, all reported enforced. 30 visible indexes, 18 unique including PKs and 12 nonunique. FKs stay in the test schema. Account references Customer and AccountType, sessions reference users, investigation references alert, alert references transaction and transaction references Merchant, TransactionType and two accounts. Checks cover balance, alert risk, case dates/resolution, positive amount, token format, score range, scoring consistency and distinct accounts. No views. No nonpositive amount. 636 non-null scores and 636 non-null model versions. One P2P_UPI type. One resolved confirmed case with linked positive transaction and sender, none matching 1000.00.

| Step | Actual effects |
|---|---|
| 001 | Present. Required unsigned INT users PK, unique username and email, legacy Analyst/Investigator enum, active tinyint, session CHAR(64) PK, unsigned FK and expiration/revocation fields |
| 002 | Present. Transaction.ModelVersion nullable VARCHAR(64) |
| 003 | Missing. No status, lock or registration fields, audit_logs, password_reset_tokens or audit guards |
| 004 | Missing. Legacy enum, no customer_id or phone, backup, registry or audit_chain_head. Existing CustomerID is unsigned INT as required |
| 005 | No tables, view, response triggers or named indexes visible. No visible routine rows. Procedure availability and helper collisions require owner visibility |

The investigation and alert PKs and unique alert link are non-null unsigned INT. Transaction link, transaction and account PKs and sender FK are non-null unsigned BIGINT. Amount is required DECIMAL(15,2). Outcomes PENDING, CONFIRMED_FRAUD, FALSE_POSITIVE, INCONCLUSIVE and states OPEN, IN_PROGRESS, RESOLVED match the service. One inactive Analyst, no active maker or checker. Avoid the post-004 preflight role query until the new fields exist. Integrated authentication depends on 004 even when the response flags are disabled.

Both BEFORE transaction triggers reference the expected validator. The current principal saw no routines or parameter rows. That cannot establish absence. **Owner-reported only** — checksum-verified test backup, restore into an independent instance on 33070, all ten row counts matched, both triggers and five procedure parameters verified, clone stopped, original untouched. No need to repeat that completed restore now. Confirm the same restored instance and unchanged object scope when restarting. Separate post-004 recovery point still required. No dedicated identities created or response migration reported.

See [rehearsal gates](FRAUD_RESPONSE_REHEARSAL_PLAN.md), [future test acceptance](FRAUD_RESPONSE_REAL_MYSQL_TEST_PLAN.md) and [dependency report](FRAUD_RESPONSE_DEPENDENCY_REPORT.md).
