# Stage A Completion & Stage B Readiness — Banking Fraud Detection System

## 1. Objective

Complete all outstanding Stage A security, database and migration-readiness tasks for the Banking Fraud Detection System.

The objective is to:

1. Verify the existing MySQL installation.
2. Establish an isolated disposable MySQL instance on port `33070`.
3. Restore a verified backup of the development database into the disposable instance.
4. Verify database compatibility and migration prerequisites.
5. Review and complete password security improvements.
6. Produce the complete migration SQL and corresponding rollback SQL.
7. Produce a route-by-route authorization and permission matrix based on the actual backend implementation.
8. Execute appropriate tests against the disposable database.
9. Produce a comprehensive Stage A completion report and Stage B readiness assessment.

**Do not execute production/development database migrations or make irreversible changes without explicit approval.**

---

## 2. Existing Environment — Verified Information

The developer's Mac currently has the following MySQL configuration:

| Property | Verified value |
|---|---|
| Operating system | macOS 15 |
| Architecture | ARM64 |
| MySQL installation | `/usr/local/mysql` |
| MySQL binary | `/usr/local/mysql/bin/mysql` |
| MySQL server binary | `/usr/local/mysql/bin/mysqld` |
| MySQL dump utility | `/usr/local/mysql/bin/mysqldump` |
| Server version | 26.10.0 |
| Server type | MySQL Community Server - GPL |
| Existing server port | 3306 |
| Existing database | banking_fraud_detection |
| Existing data directory | `/usr/local/mysql/data/` |
| Existing process user | `_mysql` |
| GTID mode | ON |

The current server is running independently of Homebrew.

`brew services list` reports no services available to control.

The existing MySQL process is running from:

`/usr/local/mysql/bin/mysqld`

### Important distinction

The installed version is MySQL 26.10.0, an Innovation release.

Do not assume that it is an LTS release.

Verify the actual server and client versions using executable commands rather than relying only on assumptions.

The migration's minimum compatibility requirement is MySQL 8.0.29 or later, but verify every specific SQL feature used in the migration against the actual server.

---

## 3. Existing Backup

A database backup has already been created successfully.

Location:

`backups/banking_fraud_backup.sql`

The backup was generated using:

```bash
/usr/local/mysql/bin/mysqldump \
-u root -p \
--single-transaction \
--routines \
--triggers \
--events \
--set-gtid-purged=OFF \
--databases banking_fraud_detection \
> backups/banking_fraud_backup.sql
```

The command completed successfully.

The earlier backup was approximately 3.6 MB.

### Required actions

1. Verify that the backup file exists and is non-empty.
2. Inspect its SQL structure.
3. Check that it contains the expected database and schema objects.
4. Verify that tables, indexes, triggers, routines and events are represented as expected.
5. Identify whether the dump contains sensitive information.
6. Do not expose database records, credentials, tokens or personal information in reports.
7. Do not commit the backup to GitHub.
8. Do not overwrite the backup without preserving the existing copy.

If a new backup is required, explain why and preserve the original.

---

## 4. Task A — Configure the Disposable MySQL Instance

### Objective

Create a completely separate MySQL instance on port `33070`.

Proposed configuration:

| Property | Value |
|---|---|
| Port | 33070 |
| Data directory | `/usr/local/mysql-test/data/` |
| Installation | `/usr/local/mysql` |
| Server binary | `/usr/local/mysql/bin/mysqld` |
| Database to restore | banking_fraud_detection |

### Requirements

1. Do not stop, restart, overwrite or modify the existing MySQL server on port 3306.
2. Do not reuse the existing production/development data directory.
3. Initialize a new independent data directory.
4. Configure an independent root account with a secure password.
5. Prefer binding the disposable server to `127.0.0.1`.
6. Use a separate socket, PID file and error log.
7. Ensure the instance does not automatically conflict with the existing server.
8. Confirm that port 33070 is available before starting it.
9. Start the second server using its independent configuration.
10. Verify both servers independently.

### Expected verification

```bash
lsof -i :3306
lsof -i :33070
```

Check the disposable instance:

```bash
mysql -h 127.0.0.1 -P 33070 -u root -p \
-e "SELECT VERSION(), @@port, @@datadir, @@hostname;"
```

Check the existing instance:

```bash
mysql -u root -p \
-e "SELECT VERSION(), @@port, @@datadir;"
```

The two instances must have independent data directories.

Their server versions must be compatible with the migration.

### Restore backup

Restore:

`backups/banking_fraud_backup.sql`

Only into the disposable instance.

Verify that the restored database contains the expected schema and objects.

Never restore the backup into the existing instance as part of this task.

### Failure handling

If the disposable instance cannot be initialized or started:

- Report the exact error.
- Do not modify the original MySQL installation.
- Do not silently change the database port.
- Do not claim that the disposable environment is ready.
- Provide the exact manual steps needed to resolve the problem.

---

## 5. Task B — Database Migration Design

Inspect the complete existing backend and database implementation.

Identify:

- Existing tables.
- Columns and data types.
- Primary keys.
- Foreign keys.
- Unique constraints.
- Indexes.
- Triggers.
- Stored procedures.
- Database relationships.
- Existing migration mechanisms.
- Existing audit and security tables.

Determine which schema changes are actually required by the proposed new features.

Do not invent schema changes without connecting them to a specific requirement.

### Required deliverable 1: Migration SQL

Produce the complete SQL migration file.

Suggested filename:

`migrations/phase2_migration.sql`

Requirements:

1. Include all necessary schema changes.
2. Include appropriate indexes and constraints.
3. Preserve existing data.
4. Handle existing records safely.
5. Avoid destructive operations unless explicitly justified.
6. Use idempotent operations where appropriate.
7. Include validation queries.
8. Include comments explaining significant changes.
9. Verify compatibility with the installed MySQL version.

If using:

`CREATE TRIGGER IF NOT EXISTS`

verify that the exact syntax and behavior are supported by the target server.

Do not assume that an idempotent statement automatically makes the entire migration safe to rerun.

### Required deliverable 2: Rollback SQL

Produce:

`migrations/phase2_rollback.sql`

The rollback must:

1. Reverse the changes introduced by the migration.
2. Avoid deleting pre-existing application data.
3. Drop only objects created by this migration.
4. Restore previous definitions when objects were modified.
5. Document any irreversible changes.
6. Explain limitations where exact rollback is impossible.

Do not use broad commands such as `DROP DATABASE` or `DROP TABLE` without explicit justification and proof that the object was introduced exclusively by this migration.

### Required deliverable 3: Migration verification

Test the following against port 33070:

- Initial schema inspection.
- Migration execution.
- Post-migration schema inspection.
- Constraint validation.
- Index validation.
- Trigger validation.
- Application compatibility.
- Rollback execution.
- Schema comparison after rollback.

Run the migration again on a freshly restored disposable database to test repeatability if the migration is designed to be rerunnable.

Document every failure and correction.

Do not mark migration testing successful without actual execution evidence.

---

## 6. Task C — Route-by-Route Authorization Review

Inspect all backend API routes, authentication middleware, role definitions and authorization dependencies.

Do not generate a generic permission table.

The permission matrix must reflect the actual implementation.

### Required deliverable

Create:

`reports/route_permission_matrix.md`

Use this structure:

| HTTP Method | API Route | Authentication Required | Admin | User | Analyst | Other Roles | Authorization Mechanism |
|---|---|---|---|---|---|---|---|

Include every relevant endpoint.

Cover:

- Authentication.
- User registration.
- Login and logout.
- User management.
- Transaction management.
- Fraud detection.
- Fraud alerts.
- Dashboard.
- Analytics.
- Reports.
- Explainability.
- Model management.
- Model training.
- Audit logs.
- System administration.
- Health checks.

Only include routes that actually exist.

If a route does not exist, do not fabricate it.

### Security verification

Check for:

1. Missing authentication dependencies.
2. Missing role checks.
3. Privilege escalation.
4. Insecure direct object references.
5. Unauthorized access to another user's transactions.
6. Admin-only functionality accessible to ordinary users.
7. Sensitive data exposed in API responses.
8. Inconsistent authorization between related endpoints.
9. Missing ownership validation.
10. Incorrect handling of disabled or inactive accounts.

For each route, identify the actual permission enforcement mechanism.

A route must not be marked protected simply because it appears under an authenticated router. Verify the effective dependency chain.

Include negative authorization tests where possible.

---

## 7. Task D — Password Security Improvements

Implement or prepare the following password security improvements.

### Minimum requirements

1. Minimum password length: 12 characters.
2. Common-password dictionary checking.
3. Password strength estimation using `zxcvbn`.
4. Minimum zxcvbn score: 3.
5. Reject passwords containing the username.
6. Reject passwords containing the email name/local part.
7. Provide clear validation errors without exposing sensitive information.

### Common-password dictionary

Use a legitimate, documented source such as SecLists.

Reference:

https://github.com/danielmiessler/SecLists

Requirements:

- Check the source and licence.
- Download the selected list outside the restricted sandbox if necessary.
- Filter entries to retain passwords of at least 12 characters.
- Preserve the original source attribution.
- Record the exact source URL.
- Record the applicable licence.
- Record the downloaded file's SHA-256 hash.
- Record the filtering procedure.
- Store the filtered dictionary in an appropriate project location.
- Avoid committing an unnecessarily large dictionary to GitHub.

Do not invent or fabricate a password dictionary.

If the dictionary cannot be obtained, clearly report the missing dependency.

### zxcvbn implementation

Pin the dependency version.

Use a minimum score of 3.

Reject passwords containing username or email-local-part information, using case-insensitive matching and appropriate normalization.

Avoid unnecessarily logging passwords or password-derived sensitive data.

### Required tests

Test:

- Password shorter than 12 characters.
- Password of exactly 12 characters.
- Common password.
- Password containing username.
- Password containing email local part.
- Weak zxcvbn score.
- Strong password.
- Missing username/email fields.
- Registration API validation.
- Password-change API validation.

Ensure that all password-setting paths enforce the same policy.

---

## 8. Task E — Application and Security Regression Testing

Inspect the existing test suite before adding tests.

Do not overwrite or discard existing developer changes.

Current Git status previously showed:

`M tests/test_explainability.py`

Preserve this modification unless the developer explicitly approves changes to it.

Run relevant tests for:

- Authentication.
- Authorization.
- Password validation.
- User management.
- Transaction operations.
- Fraud detection.
- Explainability.
- Database connectivity.
- Migration.
- Rollback.

Add appropriate tests where coverage is missing.

Do not change existing test expectations merely to make failing tests pass.

Explain every modified test and the reason for the modification.

---

## 9. Task F — Security and Operational Safeguards

Before declaring Stage A complete:

1. Inspect environment-variable handling.
2. Ensure database credentials are not hardcoded.
3. Verify `.env` is excluded from Git.
4. Ensure password hashes use an appropriate password-hashing algorithm.
5. Check authentication token handling.
6. Review session and token expiration.
7. Check CORS configuration.
8. Check SQL injection exposure.
9. Review error handling and logging.
10. Ensure sensitive information is not exposed through debug endpoints.
11. Check that database operations use parameterized queries or safe ORM mechanisms.
12. Verify that audit logging does not expose credentials or passwords.

Do not print actual secrets in reports.

---

## 10. Required Deliverable Structure

Produce the following files:

```text
Banking-Fraud-Detection/
│
├── migrations/
│   ├── phase2_migration.sql
│   └── phase2_rollback.sql
│
├── reports/
│   ├── stage_a_completion_report.md
│   ├── route_permission_matrix.md
│   ├── migration_verification_report.md
│   └── password_security_report.md
│
├── tests/
│   └── [additional migration and security tests]
│
└── [existing application files]
```

Do not move, rename or delete unrelated project files.

Do not include database dumps, passwords, API keys or secrets in the deliverables.

---

## 11. Stage A Completion Criteria

Stage A is complete only when the following are verified:

| Requirement | Completion condition |
|---|---|
| Existing MySQL | Confirmed accessible |
| Disposable MySQL | Running on port 33070 |
| Database backup | Verified |
| Database restoration | Successful |
| Schema inspection | Completed |
| Migration SQL | Produced and reviewed |
| Rollback SQL | Produced and reviewed |
| Migration execution | Tested on disposable database |
| Rollback execution | Tested on disposable database |
| Permission matrix | Complete and verified against routes |
| Password dictionary | Source, licence and hash documented |
| zxcvbn | Dependency pinned and implementation tested |
| Regression tests | Executed and results documented |
| Security review | Findings documented |
| Git status | Existing unrelated changes preserved |

Clearly distinguish:

- PASS
- FAIL
- BLOCKED
- NOT VERIFIED
- NOT APPLICABLE

Never mark an item PASS based only on an assumption or an unexecuted command.

---

## 12. Stage B Readiness Assessment

Once all Stage A tasks are completed, prepare a final assessment.

Include:

### A. Database readiness

- Both MySQL instances verified.
- Database versions documented.
- Backup verified.
- Migration tested.
- Rollback tested.
- Schema integrity confirmed.

### B. Security readiness

- Password policy implemented.
- Password dictionary documented.
- Role-based authorization reviewed.
- Permission matrix completed.
- Security tests executed.

### C. Application readiness

- Existing features preserved.
- New feature compatibility checked.
- API regression tests completed.
- Frontend/backend integration assessed.
- Existing developer modifications preserved.

### D. Remaining risks

List all unresolved issues, their severity and their recommended resolution.

### E. Final recommendation

Choose exactly one:

1. READY FOR STAGE B APPROVAL.
2. READY WITH DOCUMENTED NON-BLOCKING ISSUES.
3. NOT READY — BLOCKING ISSUES REMAIN.

Explain the decision with evidence.

---

## 13. Execution Rules

Follow these rules throughout the task:

1. Inspect before modifying.
2. Back up before modifying.
3. Preserve existing functionality.
4. Never touch the original MySQL data directory.
5. Never run unreviewed migrations on port 3306.
6. Use port 33070 for migration and rollback testing.
7. Never invent test results.
8. Never fabricate permission rules.
9. Never fabricate password dictionary sources.
10. Preserve existing developer changes.
11. Keep changes minimal and justified.
12. Document all commands and their results.
13. Stop and report if a destructive operation or unexpected database state is encountered.

### Final instruction

Complete the outstanding Stage A work and prepare all required evidence.

You are authorized to inspect the project, implement the necessary code changes, create reports and test against the disposable database.

You are NOT authorized to apply migrations to the original development database or perform irreversible production changes.

**Do not automatically proceed with Stage B implementation.**

When Stage A is complete, present:

- A concise completion summary.
- All generated file paths.
- The complete migration SQL.
- The complete rollback SQL.
- The complete route-by-route permission table.
- Disposable database verification evidence.
- Test results.
- Outstanding blockers.
- Your Stage B readiness recommendation.

Then STOP and wait for explicit developer approval to proceed to Stage B.