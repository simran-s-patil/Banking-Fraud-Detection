# Sentinel prototype quickstart

Use this guide for the isolated college demonstration. It supersedes older installation instructions. Keep the original service, schema and .env untouched. Use synthetic records only. Stop at any failed check. No direct database exposure, no default MySQL commands, no hand-edited migrations.

## Part A — Mac owner

### Verify the checkout and recovery point

From a separate clean integration checkout, obtain the approved full commit ID independently from the developer. Use the verified clean 002 backup and its private checksum. Confirm the owner can restore it before proceeding.

```sh
printf 'Approved commit: '; read -r approved
git switch integration/sentinel-fraud-response
git status --short --branch
test "$(git rev-parse HEAD)" = "$approved" &&
(cd rehearsal && shasum -a 256 -c SHA256SUMS) &&
(cd database/migrations && shasum -a 256 -c 005_SHA256SUMS)
```

Require clean tracked files, an exact commit match and seven OK entries. Only the runner chooses SQL files. The original 003 and 004 scripts explicitly select a different schema.

### Identify the server and keep an emergency session open

In terminal A, run the following. Repeat the helper definition and owner login prompt in terminal B for shell commands. Use an existing password-authenticated local administrator with account/grant, backup, metadata and dynamic global variable administration rights.

```sh
sudo lsof -nP -iTCP:33070 -sTCP:LISTEN
printf 'Local admin username: '; read -r FR_OWNER
sentinel_mysql() {
  mysql --no-defaults --protocol=TCP --host=127.0.0.1 --port=33070 \
    --skip-reconnect --user="$FR_OWNER" --password \
    --database=banking_fraud_response_test "$@"
}
sentinel_mysql
```

Run the first query alone. Require banking_fraud_response_test. Compare the process, UUID, directory, socket and PID file with independent records. Repeat identification on reconnect.

```sql
SELECT DATABASE();
SELECT VERSION(), @@port, @@server_uuid, @@datadir, @@socket, @@pid_file,
       @@bind_address, CURRENT_USER(), @@log_bin, @@session.sql_log_bin,
       @@global.log_bin_trust_function_creators, @@partial_revokes,
       @@global.read_only, @@global.super_read_only, @@default_storage_engine,
       @@foreign_key_checks, @@unique_checks, @@sql_mode, @@lower_case_table_names;
SHOW GRANTS FOR CURRENT_USER;
SHOW REPLICA STATUS;
SHOW REPLICAS;
SHOW PROCESSLIST;
SELECT table_name,engine FROM information_schema.tables WHERE table_schema=DATABASE();
SELECT trigger_name,definer FROM information_schema.triggers WHERE trigger_schema=DATABASE();
SELECT routine_name,definer FROM information_schema.routines WHERE routine_schema=DATABASE();
```

Require exact server version 26.10.0, only 127.0.0.1:33070, dedicated disposable instance, both logging flags 1, trust 0, partial revokes and read-only flags 0, InnoDB, strict transactions, both checks 1. Require ten exact-case tables, two category triggers and the category validator. No replication, external sync, unrelated clients or jobs. Confirm SYSTEM_VARIABLES_ADMIN or equivalent. Keep Windows disconnected during installation.

**Emergency procedure** — Keep terminal A connected and attended throughout 003 and 005. Trust is instance-wide. On interruption, lost acknowledgement, crash or missing restoration message, stop the runner, recheck identity in A and immediately run the following on the verified clone only.

```sql
SET GLOBAL log_bin_trust_function_creators = 0;
SELECT @@global.log_bin, @@global.log_bin_trust_function_creators;
```

Require 1 and 0. Never persist the change or disable logging. If unreachable, keep the clone isolated until verified. DDL commits independently. On failure, close installer sessions, lock the installer and restore the verified 002 snapshot for 003/004 or post-004 snapshot for 005 to a clean disposable replacement. Never rerun over uncertain DDL.

### Create the installer and run 003 and 004

In A, store generated passwords directly in the owner's secret manager. Never put them in logs or chat.

```sql
CREATE USER 'fr_objects'@'127.0.0.1' IDENTIFIED BY RANDOM PASSWORD ACCOUNT LOCK;
GRANT CREATE, ALTER, REFERENCES, INDEX, CREATE VIEW, SHOW VIEW, CREATE ROUTINE,
      ALTER ROUTINE, EXECUTE, TRIGGER, INSERT, SELECT
ON `banking\_fraud\_response\_test`.* TO 'fr_objects'@'127.0.0.1';
GRANT UPDATE (role) ON banking_fraud_response_test.users TO 'fr_objects'@'127.0.0.1';
SHOW GRANTS FOR 'fr_objects'@'127.0.0.1';
ALTER USER 'fr_objects'@'127.0.0.1' ACCOUNT UNLOCK;
```

In B, exit the interactive SQL client, retaining the shell helper. Use the same checkout. Enter the exact CURRENT_USER() value including @localhost or @127.0.0.1 for the administrator. Keep the trailing slash on the data directory.

```sh
python3.12 -m venv .venv-sentinel-owner
source .venv-sentinel-owner/bin/activate
python -m pip install mysql-connector-python==26.10.0
python -m pip check
export FR_DATABASE=banking_fraud_response_test FR_PORT=33070
printf 'Approved lowercase UUID: '; read -r FR_CLONE_UUID
printf 'Exact datadir: '; read -r FR_CLONE_DIR
printf 'Owner CURRENT_USER(): '; read -r FR_OWNER_ACCOUNT
export FR_CLONE_UUID FR_CLONE_DIR FR_OWNER_ACCOUNT
FR_SCOPE=003 python -m rehearsal.migrate 003 --temporary-trigger-trust
```

Type APPROVE-003-<UUID> and the installer password. The owner enters TRUST-003 and their own password separately. Repeat with 005 when prompted. The owner connection changes trust only around the two or five triggers. All SQL artifacts execute as fr_objects. Require “Trust restored and verified” for both flagged stages and “Stage verified” for each stage. In A check the following after **each** stage before continuing.

```sql
SELECT @@log_bin, @@global.log_bin_trust_function_creators;
SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE';
SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema=DATABASE() AND constraint_type='FOREIGN KEY';
SELECT trigger_name,definer FROM information_schema.triggers WHERE trigger_schema=DATABASE();
SELECT routine_name,security_type,definer FROM information_schema.routines WHERE routine_schema=DATABASE();
SELECT table_name,security_type,definer FROM information_schema.views WHERE table_schema=DATABASE();
SELECT role,is_active,status FROM users;
```

| Stage | Tables / FKs / triggers / procedures / views | Required result with logging 1 and trust 0 |
|---|---|---|
| 003 | 12 / 13 / 4 / 1 / 0 | Two audit guards, inactive approved Analyst, empty audit and token tables |
| 004 | 15 / 14 / 4 / 1 / 0 | Inactive FRAUD_ANALYST, legacy backup 1, registry 7, zero chain head |
| 005 | 19 / 27 / 9 / 3 / 1 | Four empty response tables, five response guards, two DEFINER procedures, INVOKER view |

Require fr_objects@127.0.0.1 for every new permanent object. Preserve all earlier category definers. Run 004 normally after 003 passes.

```sh
FR_SCOPE=004 python -m rehearsal.migrate 004
sentinel_mysql < database/migrations/005_fraud_response_preflight.sql
```

Check the 004 row above and absence of collisions. No active staff yet.

### Back up, restore-test and run 005

In B, with no concurrent writers, use this helper for all checkpoints. Keep separate records of accounts and grants because schema dumps omit them.

```sh
umask 077
backup_dir=$(mktemp -d "$HOME/sentinel.XXXXXXXX") || exit 1
checkpoint() {
  local file="$backup_dir/$1.sql"
  test ! -e "$file" &&
  mysqldump --no-defaults --protocol=TCP --host=127.0.0.1 --port=33070 \
    --user="$FR_OWNER" --password --single-transaction --no-tablespaces \
    --routines --triggers --events --set-gtid-purged=OFF "$FR_DATABASE" > "$file" &&
  shasum -a 256 "$file" > "$file.sha256" &&
  shasum -a 256 -c "$file.sha256"
}
checkpoint post004
```

Use the owner's proven disposable restore process. For a logical restore, provision a separate empty schema of the same name with matching charset and definer accounts on an independent scratch instance. Never use a default socket. Verify its distinct recorded UUID, datadir and empty inventory before importing. Use the scratch administrator with sufficient definer and trigger creation privileges.

```sh
printf 'Verified scratch socket: '; read -r scratch
scratch_mysql() {
  mysql --no-defaults --protocol=SOCKET --socket="$scratch" --skip-reconnect \
    --user="$FR_OWNER" --password --database="$FR_DATABASE" "$@"
}
scratch_mysql -e 'SELECT DATABASE(),@@server_uuid,@@datadir,@@port; SHOW TABLES;'
```

Only after confirmation, run the import and repeat the stage queries on scratch.

```sh
shasum -a 256 -c "$backup_dir/post004.sql.sha256" &&
scratch_mysql < "$backup_dir/post004.sql"
scratch_mysql < database/migrations/005_fraud_response_preflight.sql
```

Verify the complete 004 inventory, row counts, legacy role, chain head and trigger definitions. After successful restore testing only, return to the verified 33070 clone.

```sh
export FR_VERIFIED_POST004_SHA256="$(awk '{print $1}' "$backup_dir/post004.sql.sha256")"
FR_SCOPE=005 python -m rehearsal.migrate 005 --temporary-trigger-trust
sentinel_mysql < database/migrations/005_fraud_response_validate.sql
```

Check the 005 row above. Require Containment_Request, Action_Approval, Response_Position, Fraud_Audit_Log, Response_Resources, sp_lock_response_sender and sp_apply_response. Check enforced constraints, both active unique indexes and zero anomaly rows.

### Retire installer access and prepare limited users

After installer disconnect, in A lock fr_objects and remove temporary grants. Use the exact SQL printed by the commands below in B. Review each block and paste its SQL individually into A. Never source Markdown. No roles, global rights, wildcard accounts, delegation or extra DML for any fr_ identity.

```sh
grant_block() {
  awk -v wanted="$1" '/^## / {active=(index($0,"## " wanted)==1)}
    active && /^(ALTER USER|GRANT |REVOKE |SHOW GRANTS)/ {print}' rehearsal/OWNER.md
}
grant_block 'After 005'
```

Inspect residual grants. Apply only listed automatic ALTER ROUTINE revocations, then the entire locked definer block. Keep fr_objects locked and present. It retains schema LOCK TABLES, selected reads, trigger privileges, narrow position writes and procedure execution.

```sh
grant_block 'Remove each automatic'
grant_block 'Keep the locked definer'
```

In A, create only missing accounts with private generated passwords. Inspect existing accounts before retaining them.

```sql
SHOW GRANTS FOR 'fr_objects'@'127.0.0.1';
CREATE USER 'fr_test_runtime'@'127.0.0.1' IDENTIFIED BY RANDOM PASSWORD ACCOUNT LOCK;
CREATE USER 'fr_fixture'@'127.0.0.1' IDENTIFIED BY RANDOM PASSWORD ACCOUNT LOCK;
CREATE USER 'fr_probe'@'127.0.0.1' IDENTIFIED BY RANDOM PASSWORD ACCOUNT LOCK;
```

Print and apply these three grant blocks. Runtime has legacy reads, limited sessions and response writes, view reads and procedure execution. Only the fixture account provisions data. Only the probe gets negative-test mutations. Verify all SHOW GRANTS against the printed statements.

```sh
grant_block 'Runtime for checks'
grant_block 'Temporary provisioning'
grant_block 'Temporary destructive'
checkpoint clean-post005
```

### SSH over Tailscale

Allow only the approved Windows peer to reach the Mac OpenSSH service through Tailscale. Enable Remote Login for a dedicated non-admin login. Restrict that login in the active sshd configuration, replacing sentinel_demo with its real name.

```text
Match User sentinel_demo
    AuthenticationMethods publickey
    AllowTcpForwarding local
    PermitOpen 127.0.0.1:33070
    AllowStreamLocalForwarding no
    AllowAgentForwarding no
    X11Forwarding no
    MaxSessions 0
```

Validate before activation and verify the effective Match rules. Never probe the original service. Install only the Windows public key from Part B in that dedicated account.

```sh
sudo /usr/sbin/sshd -t
tailscale ip -4
tailscale status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["ID"])'
sudo cat /etc/ssh/ssh_host_ed25519_key.pub
sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

As the dedicated local account, before enforcing forwarding-only access, install the verified single public key once.

```sh
mkdir -p ~/.ssh
chmod 700 ~/.ssh
printf 'Windows public key: '; read -r pub
printf '%s\n' "$pub" >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```

Privately provide Windows the approved commit, tailnet IPv4, stable peer ID, SSH login, host public key and independently confirmed fingerprint, clone UUID, exact datadir and snapshot status. Use a secret manager for runtime and short-lived fixture/probe passwords or enter them interactively. Keep owner and installer credentials and private keys local.

## Part B — Windows developer

Use the existing Python 3.12 integration environment and installed frontend dependencies. Verify the same approved commit. Leave .env alone. In PowerShell terminal 1 run the following.

```powershell
Set-Location 'C:\Users\Sharvani M\Documents\clg\Sentinel-Phase3B'
git rev-parse HEAD
$py = '.\.venv-integration\Scripts\python.exe'
& $py -m pip check
New-Item -ItemType Directory -Force "$HOME\.ssh" | Out-Null
$key = "$HOME\.ssh\sentinel_clone"
if (!(Test-Path $key)) { ssh-keygen -t ed25519 -f $key -C sentinel-demo }
Get-Content "$key.pub"
```

Use a passphrase. Give only the public key to the owner. If the OpenSSH agent is disabled, run Set-Service ssh-agent -StartupType Manual and Start-Service ssh-agent in elevated PowerShell first.

```powershell
$env:FR_DATABASE='banking_fraud_response_test'
$env:FR_PORT='33070'
$env:FR_CLONE_UUID=Read-Host 'Approved UUID'
$env:FR_CLONE_DIR=Read-Host 'Exact datadir'
$env:FR_PEER_IP=Read-Host 'Mac Tailscale IPv4'
$env:FR_PEER_ID=Read-Host 'Mac peer ID'
$env:FR_SSH_USER=Read-Host 'SSH login'
$env:PYTHON_DOTENV_DISABLED='1'
$hostsFile="$HOME\.ssh\sentinel_clone_hosts"
if (!(Test-Path $hostsFile)) {
    $body=Read-Host 'Mac Ed25519 public key base64 field only'
    "$env:FR_PEER_IP ssh-ed25519 $body" | Set-Content -Encoding ascii $hostsFile
}
Get-Content $hostsFile
ssh-keygen -lf $hostsFile
& "$env:ProgramFiles\Tailscale\tailscale.exe" status
ssh-add $key
Get-NetTCPConnection -State Listen -LocalPort 33070 -ErrorAction SilentlyContinue
```

Require exactly one matching pinned key, independent fingerprint match, online peer and unused local port. The launcher creates and closes the sole loopback forward. Never open a second tunnel.

### Coordinate one stage at a time

The owner runs each corresponding unlock in A only when needed. Wait for the prior stage to finish before proceeding. The launcher requests APPROVE-<scope>-<UUID> and hidden passwords. Stop on any error.

1. Owner runs `ALTER USER 'fr_test_runtime'@'127.0.0.1' ACCOUNT UNLOCK;` after confirming logging 1, trust 0 and clean post-005 backup. Require zero requests.

```powershell
$env:FR_SCOPE='verify'
& $py -m rehearsal.windows verify
```

2. Owner runs `ALTER USER 'fr_fixture'@'127.0.0.1' ACCOUNT UNLOCK;` for one provisioning run. Approve fixture_check with runtime credentials then fixtures with fixture credentials. Enter four distinct private passwords twice each.

```powershell
$env:FR_SCOPE='fixtures'
& $py -m rehearsal.windows fixtures
```

Expect one analyst, two managers, one customer and four synthetic cases. Record case IDs privately. After disconnect the owner prints and applies `grant_block 'Close fr_fixture'`, then runs `checkpoint clean-fixtures` in B. Confirm backup success before testing.

3. Owner runs `ALTER USER 'fr_probe'@'127.0.0.1' ACCOUNT UNLOCK;`. Approve tests and probe. This changes disposable data.

```powershell
$env:FR_SCOPE='tests'
& $py -m rehearsal.windows tests
```

Require “Disposable trials passed” and owner validation with zero anomalies. On success or failure stop all clients, have the owner apply `grant_block 'Close fr_probe'` and lock runtime. Restore clean-fixtures using the verified disposable restore process from Part A, substituting clean-fixtures for post004. Never import over a populated schema. Recheck identities, grants, four fixtures, four cases, zero response rows and trust 0 before resuming. Update approved UUID and directory if replaced. Repeat step 1. Do not provision twice.

4. Start FastAPI in terminal 1. Keep it running on 127.0.0.1:18005.

```powershell
$env:FR_SCOPE='api'
& $py -m rehearsal.windows api
```

Start React in terminal 2.

```powershell
Set-Location 'C:\Users\Sharvani M\Documents\clg\Sentinel-Phase3B\frontend'
node node_modules/vite/bin/vite.js --config vite.rehearsal.ts
```

### Acceptance and shutdown

Open http://127.0.0.1:5185/response in separate browser profiles. Keep normal sessions and CSRF protection.

- [ ] Verified 19 tables, 27 FKs, nine triggers, three procedures, one view, restricted definers and trust 0.
- [ ] response_maker submits HOLD 100 on the confirmed 1000 case. Verify pending status, no self-approval and rejection of negative, zero and excessive amounts.
- [ ] response_checker_a approves once. Verify one position, no duplicate approval and one winner in the automated race with response_checker_b.
- [ ] Analyst submits RECOVER 100 against that hold, manager approves. Repeat HOLD on another eligible case and settle via RELEASE. Verify historical state and outstanding amounts.
- [ ] Sign in as response_customer. Confirm authenticated session and blocked staff UI. Visit http://127.0.0.1:5185/api/v1/containment/summary and require HTTP 403, not 401.
- [ ] Confirm exercise evidence for immutable audit, rollback, replay and unchanged ordered legacy fingerprints. Compare Account balances and Transaction amounts by ID before and after the browser demo using owner-side snapshots.
- [ ] Stop both terminals with Ctrl+C. In terminal 1 run `ssh-add -d $key` and confirm the local listener is gone. Owner closes sessions, locks runtime and confirms fixture, probe and installer logins locked. Retain private backups and sanitized results only.
