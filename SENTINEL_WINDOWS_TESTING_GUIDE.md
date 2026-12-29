# Sentinel Windows Testing Guide

Follow [Part B of the prototype quickstart](SENTINEL_PROTOTYPE_QUICKSTART.md) for the approved checkout, SSH pinning and owner coordination. Require logging on and trust restored to zero before connecting. The temporary trust flag is Mac-only.

**Status:** NO-GO until the database owner completes the isolated setup.
All commands are owner-authorized, synthetic-only, and read-only unless a stage
is explicitly marked write-capable.

The original `.env` and the original project virtual environment are not used.

## Stage 1: Activate the permanent environment

Workspace:

```text
C:\Users\Sharvani M\Documents\clg\Sentinel-Phase3B
```

PowerShell:

```powershell
Set-Location "C:\Users\Sharvani M\Documents\clg\Sentinel-Phase3B"
.\.venv-integration\Scripts\Activate.ps1
python -VV
python -m pip check
```

CMD:

```bat
cd /d C:\Users\Sharvani M\Documents\clg\Sentinel-Phase3B
.venv-integration\Scripts\activate.bat
python -VV
python -m pip check
```

The environment is Python 3.12.10 and uses
`rehearsal/requirements-windows-py312.lock`.

## Stage 2: Configure private connection details

Do not edit `.env`. In the private terminal enter owner-provided values:

```powershell
$env:FR_DATABASE='banking_fraud_response_test'
$env:FR_PORT='33070'
$env:FR_CLONE_UUID=Read-Host 'Approved clone UUID'
$env:FR_CLONE_DIR=Read-Host 'Exact clone datadir'
$env:FR_PEER_IP=Read-Host 'Approved Tailscale IPv4'
$env:FR_PEER_ID=Read-Host 'Approved Tailscale peer ID'
$env:FR_SSH_USER=Read-Host 'Restricted SSH login'
$env:PYTHON_DOTENV_DISABLED='1'
```

The private key must be at:

```text
%USERPROFILE%\.ssh\sentinel_clone
```

The one-line host key file must be:

```text
<approved Tailscale IPv4> ssh-ed25519 <independently verified public key>
```

Store it at:

```text
%USERPROFILE%\.ssh\sentinel_clone_hosts
```

Do not use `ssh-keyscan` as the only verification source.

## Stage 3: Verify SSH forwarding

Verify Tailscale without opening SSH:

```powershell
& "$env:ProgramFiles\Tailscale\tailscale.exe" status --self
& "$env:ProgramFiles\Tailscale\tailscale.exe" status --json
Get-Content "$HOME\.ssh\sentinel_clone_hosts"
```

Load the dedicated key:

```powershell
ssh-add "$HOME\.ssh\sentinel_clone"
```

Set the verify scope and run it. This opens and closes one pinned tunnel:

```powershell
$env:FR_SCOPE='verify'
python -m rehearsal.windows verify
```

The command prompts for `APPROVE-verify-<UUID>`, then the
`fr_test_runtime` password.

It verifies:

- local Tailscale peer and stable node ID
- known SSH host key
- local listener owned by the SSH process
- exact loopback forwarding target
- database name
- server port
- server UUID
- data directory
- principal
- required 002-005 markers
- restricted runtime grants

Stop on any mismatch. No migration or SQL write is available in this mode.

Close tunnel and remove environment values:

```powershell
ssh-add -d "$HOME\.ssh\sentinel_clone"
Remove-Item Env:FR_CLONE_UUID,Env:FR_CLONE_DIR,Env:FR_PEER_IP,
  Env:FR_PEER_ID,Env:FR_SSH_USER,Env:FR_DATABASE,Env:FR_PORT,
  Env:FR_SCOPE -ErrorAction SilentlyContinue
```

## Stage 4: Read-only schema validation

After the owner confirms migrations 003-005 and snapshot readiness:

```powershell
$env:FR_SCOPE='verify'
python -m rehearsal.windows verify
```

Expected visible contract:

- 19 base tables
- migration 002 `Transaction.ModelVersion`
- migration 003/004 authentication and role objects
- four response tables
- `Response_Resources` view
- five response triggers
- two response procedures
- no cross-schema foreign keys
- runtime principal has only the approved object grants

The owner should run
`database/migrations/005_fraud_response_validate.sql` locally because the Windows
workflow has no arbitrary SQL mode.

## Stage 5: Synthetic fixture provisioning

Write-capable scope. Requires separate owner approval and a clean baseline
snapshot.

Before running, re-run the verify scope and confirm fixture baseline counts:

```text
users=1
Investigation=1
Transaction=20000
Fraud_Alert=25
Containment_Request=0
```

Run:

```powershell
$env:FR_SCOPE='fixtures'
python -m rehearsal.windows fixtures
```

The fixture process prompts for:

- `APPROVE-fixture_check-<UUID>`
- `fr_test_runtime` password
- `APPROVE-fixtures-<UUID>`
- `fr_fixture` password
- one unique password for `response_maker`
- one unique password for `response_checker_a`
- one unique password for `response_checker_b`
- one unique password for `response_customer`

Never log or print fixture passwords.

Expected:

- three synthetic staff users and one approved CUSTOMER
- one maker
- two bank managers
- four synthetic response cases
- no existing fixture set

Do not rerun provisioning over an existing fixture set. The owner must lock
and revoke `fr_fixture` after the window.

## Stage 6: Real MySQL integration testing

Write-capable scope. Requires a clean fixture snapshot and temporary
`fr_probe` authorization.

```powershell
$env:FR_SCOPE='tests'
python -m rehearsal.windows tests
```

The process requires runtime and probe approvals/passwords interactively.

The suite covers:

- foreign keys and checks
- trigger execution and audit protection
- stored procedures
- view and role state
- self-approval prevention
- immutable requests
- append-only audit behavior
- atomic rollback and injected failures
- concurrent decisions
- concurrent cancellation
- duplicate holds
- hold/release/recover races
- deadlocks
- lock timeouts
- repeatable-read behavior
- historical state reconstruction
- legacy financial row protection

After success or failure:

1. stop all workers
2. save sanitized evidence privately
3. owner locks `fr_probe`
4. owner revokes probe privileges
5. owner restores the clean fixture snapshot
6. rerun verify

Never clean audit rows with DML. Never use `TRUNCATE`, `DELETE` or rollback
against a retained audit history.

## Stage 7: Start the integrated backend

Requires separate API approval, `fr_test_runtime`, and the clean fixture
snapshot.

```powershell
$env:FR_SCOPE='api'
python -m rehearsal.windows api
```

The backend binds only to `127.0.0.1:18005`. It replaces the database factory
before route imports, sets an ephemeral authentication secret and enables
`SENTINEL_RESPONSE=1` only for this process.

Do not use a normal shared database launcher or fall back to the original
application database.

## Stage 8: Start the integrated frontend

In a second terminal:

```powershell
Set-Location "C:\Users\Sharvani M\Documents\clg\Sentinel-Phase3B\frontend"
node node_modules/vite/bin/vite.js --config vite.rehearsal.ts
```

The rehearsal frontend is:

- URL: `http://127.0.0.1:5185/response`
- backend: `http://127.0.0.1:18005`
- proxy: `/api` to port 18005
- feature flag: `VITE_SENTINEL_RESPONSE=1`
- CSRF: use the application login/session flow; do not bypass it

Test accounts are the four synthetic fixture identities only.

## Stage 9: Manual website walkthrough

Use an isolated browser profile.

1. Login as `response_maker` (`FRAUD_ANALYST`) using the private fixture
   password.
2. Open `http://127.0.0.1:5185/response`.
3. Select or open a confirmed synthetic fraud case.
4. Submit a simulated HOLD or RESTRICT containment request.
5. Verify the request is pending and no simulated position is active yet.
6. Attempt a self-approval and verify it is denied.
7. Logout.
8. Login as `response_checker_a` (`BANK_MANAGER`).
9. Approve the pending request.
10. Verify the HOLD/RESTRICT position and audit events.
11. As the analyst, submit and have a manager approve a RECOVER/RELEASE request for
    the open position.
12. Inspect historical state and verify the original investigation and
    transaction amounts remain unchanged.
13. Log out and sign in as `response_customer`. Verify staff UI denial and HTTP 403 from `/api/v1/containment/summary` in that authenticated browser.

Do not test any unsupported route or attempt real financial operations.

## Stage 10: Shutdown and cleanup

In each terminal:

```text
Ctrl+C
```

Close both backend and frontend processes, then close the tunnel:

```powershell
ssh-add -d "$HOME\.ssh\sentinel_clone"
Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort 33070
```

Owner actions:

- lock `fr_probe`
- lock `fr_test_runtime` if no more API/test work is approved
- lock `fr_fixture`
- revoke temporary privileges
- restore the clean post-fixture snapshot
- preserve sanitized logs and evidence

Do not use a generic remote SQL shell or start port 3306.
