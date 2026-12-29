# Sentinel Database Owner Handoff

**Audience:** The Mac MySQL database owner.

**Status:** Developer preparation complete. **NO-GO for live execution until this
owner-authorized isolated rehearsal starts.** No SSH, database connection,
migration, account, privilege, fixture or application write has been attempted.

All data must be synthetic. Do not use the original application database or port
3306. Run only on the approved isolated loopback instance.

## A. Obtain the integrated project

Repository: `https://github.com/simran-s-patil/Banking-Fraud-Detection`

Branch: `integration/sentinel-fraud-response`

Reviewed commit: `e67f65af0049f984cf7cf3857c6c74fa04bcda7a`

Use a separate checkout:

```sh
git clone https://github.com/simran-s-patil/Banking-Fraud-Detection sentinel-integration
cd sentinel-integration
git switch integration/sentinel-fraud-response
git checkout e67f65af0049f984cf7cf3857c6c74fa04bcda7a
git --no-pager status --short --branch
git rev-parse HEAD
```

The output must end with the reviewed commit. Required files:

- `FRAUD_RESPONSE_PHASE3C_HANDOFF.md`
- `rehearsal/OWNER.md`
- `rehearsal/guard.py`
- `rehearsal/migrate.py`
- `rehearsal/windows.py`
- `rehearsal/tunnel.py`
- `rehearsal/sql_review.py`
- `rehearsal/003_rbac_and_registration.sql`
- `rehearsal/004_three_role_rbac.sql`
- `rehearsal/restricted.json`
- `rehearsal/SHA256SUMS`
- `database/migrations/005_fraud_response.sql`
- `database/migrations/005_fraud_response_preflight.sql`
- `database/migrations/005_fraud_response_validate.sql`
- `database/migrations/005_PRIVILEGES.md`
- `database/migrations/005_SHA256SUMS`

Verify all copied files:

```sh
cd rehearsal
shasum -a 256 -c SHA256SUMS
cd ../database/migrations
shasum -a 256 -c 005_SHA256SUMS
```

## B. Restart and verify the isolated instance

Restart only the previously verified disposable MySQL instance using the owner's
recorded launch mechanism. It must be:

- MySQL 8.x, tested baseline version 26.10.0 by this implementation
- listening only on `127.0.0.1`
- port `33070`
- database `banking_fraud_response_test`
- separate process
- separate server UUID
- separate exact data directory
- separate disposable data directory
- no replication or synchronization
- no real application clients
- no scheduled data integration
- no real financial or credential data

Before DDL, record and privately confirm:

```sql
SELECT VERSION(), @@port, @@server_uuid, @@datadir,
       @@global.read_only, @@global.super_read_only,
       @@log_bin, @@log_bin_trust_function_creators,
       @@partial_revokes, @@default_storage_engine, @@sql_mode;
SELECT COUNT(*) AS base_tables
FROM information_schema.tables
WHERE table_schema='banking_fraud_response_test'
  AND table_type='BASE TABLE';
```

Stop if the UUID, port, data directory, database, process or settings differ from
the separately approved clone. Do not use port 3306.

## C. Prepare the Mac Python environment

The implementation expects Python 3.12. It may use the lock pins for Windows,
but verify package availability instead of assuming every lock line is suitable
for macOS.

```sh
python3.12 --version
python3.12 -m venv .venv-sentinel-owner
source .venv-sentinel-owner/bin/activate
python -m pip install --upgrade pip
python -m pip install mysql-connector-python==26.10.0
python -m pip install -r rehearsal/requirements-windows-py312.lock
python -m pip check
python -m pytest -q --disable-warnings --tb=no \
  --deselect tests/test_stage_a_migration_and_password.py::test_disposable_33070_migration_objects_and_audit_triggers
```

Do not use the Windows virtual environment from the Windows checkout.

## D. Create database accounts

Use a local administrative MySQL session and keep passwords private. Create
unique principals with `@127.0.0.1`, an account lock before or after use as
appropriate, and no inherited roles.

The exact reviewed privilege model is in `rehearsal/OWNER.md`.
Copy-ready key statements follow.

Temporary installer:

```sql
CREATE USER IF NOT EXISTS 'fr_objects'@'127.0.0.1'
  IDENTIFIED BY '<unique temporary password>' ACCOUNT UNLOCK;

GRANT CREATE, ALTER, REFERENCES, INDEX, CREATE VIEW, SHOW VIEW,
      CREATE ROUTINE, ALTER ROUTINE, EXECUTE, TRIGGER, INSERT, SELECT
  ON `banking_fraud_response_test`.* TO 'fr_objects'@'127.0.0.1';
GRANT UPDATE (role) ON banking_fraud_response_test.users
  TO 'fr_objects'@'127.0.0.1';
```

Verify:

```sql
SHOW GRANTS FOR 'fr_objects'@'127.0.0.1';
```

Runtime, fixture and probe accounts are created separately from the exact
owner checklist in `rehearsal/OWNER.md`. Do not grant extra privileges to make
a test pass.

- `fr_test_runtime`: locked until verify/API/test windows; read/execute scope.
- `fr_fixture`: unlocked only for `fixtures`; provisioning scope only.
- `fr_probe`: unlocked only for `tests`; negative-control mutation scope only.
- `fr_objects`: unlocked only for migrations 003/004/005; lock immediately
  afterward.

No account is enabled outside its separately authorized window.

## E. Verify binary logging compatibility

Read-only checks:

```sql
SHOW VARIABLES WHERE Variable_name IN
  ('log_bin','log_bin_trust_function_creators','sql_log_bin',
   'partial_revokes','read_only','super_read_only');
SHOW TRIGGERS FROM banking_fraud_response_test;
SHOW PROCEDURE STATUS WHERE Db='banking_fraud_response_test';
```

Do not weaken global server settings solely to pass the migration. If binary
logging blocks trigger or routine creation, stop and resolve the
`log_bin_trust_function_creators` policy with the owner through an approved
owner-controlled privileged installation. The Windows workflow cannot change
this policy or execute DDL.

## F. Apply migration 003

Requires separate approval, local Mac execution, a clean 002 baseline, and a
unique lowercase approved clone UUID.

Set private environment values:

```sh
export FR_DATABASE='banking_fraud_response_test'
export FR_PORT='33070'
export FR_CLONE_UUID='<approved lowercase UUID>'
export FR_CLONE_DIR='<exact approved data directory>'
export FR_SCOPE='003'
```

Run:

```sh
python3 -m rehearsal.migrate 003
```

The runner requests `APPROVE-003-<approved UUID>` interactively and then prompts
for the `fr_objects` password. It verifies the stage before and after DDL.
Expected after 003:

- 003 audit and reset-token objects present
- role enum retains legacy `Analyst` and `Investigator`
- audit/registration columns and indexes present
- protected audit triggers present
- user baseline remains at the reviewed stage

Stop on partial DDL. Do not retry blindly.

## G. Apply migration 004

Requires separate approval after 003 is verified.

```sh
export FR_SCOPE='004'
python3 -m rehearsal.migrate 004
```

Expected after 004:

- 15 base tables
- legacy role backup table
- audit chain head table
- 004-owned object registry
- customer linkage columns and constraints
- final staff role enum
- two audit triggers plus existing transaction/category triggers

Confirm legacy `Analyst`/`Investigator` users map to `FRAUD_ANALYST`, and the
baseline remains synthetic.

## H. Create and verify the post-004 recovery point

This checkpoint is mandatory and cannot be replaced by the earlier 10-table
baseline.

Create a full logical backup and digest using owner-approved tools:

```sh
mysqldump --host=127.0.0.1 --port=33070 \
  --routines --triggers --events \
  --single-transaction --set-gtid-purged=OFF \
  banking_fraud_response_test > sentinel-post004.sql
shasum -a 256 sentinel-post004.sql
```

Keep the backup private and store the exact lowercase SHA-256 privately.
Restore it to a new independent disposable instance. Verify:

- 15-table baseline
- migration 003 and 004 routines/triggers/views/grants
- audit chain state
- legacy role backup
- row counts
- no real records

Only after this restore test succeeds set the exact verified digest:

```sh
export FR_VERIFIED_POST004_SHA256='<lowercase 64-character digest>'
```

Use this environment only for the 005 stage.

## I. Apply migration 005

Requires explicit separate 005 approval and the verified post-004 digest.

```sh
export FR_SCOPE='005'
python3 -m rehearsal.migrate 005
```

After the runner completes, execute the read-only validation:

```sh
mysql --protocol=TCP --host=127.0.0.1 --port=33070 \
  --database=banking_fraud_response_test \
  < database/migrations/005_fraud_response_validate.sql
```

Expected:

- 19 tables total
- four response base tables:
  `Containment_Request`, `Action_Approval`, `Response_Position`,
  `Fraud_Audit_Log`
- `Response_Resources` view
- five response triggers
- `sp_lock_response_sender`
- `sp_apply_response`
- final `users.role` enum:
  `CUSTOMER`, `BANK_MANAGER`, `FRAUD_ANALYST`
- active-position unique indexes

## J. Finalize privileges

Immediately after 005:

```sql
ALTER USER 'fr_objects'@'127.0.0.1' ACCOUNT LOCK;
REVOKE UPDATE (role) ON banking_fraud_response_test.users
  FROM 'fr_objects'@'127.0.0.1';
REVOKE CREATE, ALTER, REFERENCES, INDEX, CREATE VIEW, SHOW VIEW,
       CREATE ROUTINE, ALTER ROUTINE, EXECUTE, TRIGGER, INSERT, SELECT
  ON `banking_fraud_response_test`.* FROM 'fr_objects'@'127.0.0.1';
SHOW GRANTS FOR 'fr_objects'@'127.0.0.1';
```

Retain only narrowly required definer privileges. The exact definer grant
statement set is in `rehearsal/OWNER.md`.

Configure `fr_test_runtime`, `fr_fixture`, and `fr_probe` using the exact
grants in `rehearsal/OWNER.md`. Lock and revoke each temporary account after its
approved window. Verify effective grants for every account:

```sql
SHOW GRANTS FOR 'fr_objects'@'127.0.0.1';
SHOW GRANTS FOR 'fr_test_runtime'@'127.0.0.1';
SHOW GRANTS FOR 'fr_fixture'@'127.0.0.1';
SHOW GRANTS FOR 'fr_probe'@'127.0.0.1';
```

No account may have global privileges or `GRANT OPTION`.

## K. Configure restricted SSH forwarding

1. Use Tailscale tailnet policy to allow only the independently approved Windows
   node to reach Mac OpenSSH.
2. Create a dedicated SSH identity for forwarding only.
3. Install only its public key.
4. Configure an account or Match User with:
   - public-key authentication
   - no shell or SFTP unless separately required
   - no agent forwarding
   - no X11 forwarding
   - no remote forwarding
   - local forwarding denied by policy except `127.0.0.1:33070`
5. Use OpenSSH `PermitOpen 127.0.0.1:33070`.
6. Deny forwarding to `127.0.0.1:3306` and every destination not explicitly
   approved.
7. Keep MySQL loopback-only.
8. Keep Mac firewall and Tailscale restrictions active.
9. Independently verify and return the SSH Ed25519 host public key.

Do not expose MySQL to the tailnet or internet.

## L. Information to return privately

Required owner response:

- approved Tailscale IPv4
- approved stable Tailscale peer ID
- restricted SSH username
- independently verified Ed25519 SSH host public key
- isolated clone server UUID
- exact isolated clone data directory
- isolated database name
- migration 003/004/005 completion status
- post-004 backup SHA-256 and restore-test status
- clean post-005 snapshot status
- account availability and retirement status
- confirmation that the original database was untouched

Safe for project discussion: branch, commit, migration status, 19-table result,
and public SSH host key format.

Privately transfer: passwords, private SSH key material, backup files, exact
data directory and server UUID.

Never email or chat private key contents or passwords.

## M. Failure handling

Stop if:

- the server identity differs
- the database or port differs
- migration prerequisites fail
- binary logging policy blocks trigger creation
- extra privileges or globals would be required
- a migration returns a partial or uncertain DDL state
- the post-004 restore test fails
- account grants exceed the approved matrix

Record sanitized error text and MySQL errno. Preserve private audit evidence.
Do not retry a DDL stage in place. Restore the verified recovery point before
retrying. Lock temporary accounts immediately. Close sessions and restore the
clean snapshot before any later window.

Every write is write-capable and requires separate approval.
