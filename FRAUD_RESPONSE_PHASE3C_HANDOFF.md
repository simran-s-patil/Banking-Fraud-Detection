# Sentinel Phase 3C handoff

**GO for offline review. NO-GO for live work.** The earlier read-only check saw 001 and 002 only. The isolated listener was unavailable. Shared connectivity does not establish clone readiness. No database, tunnel, login, fixture, migration or application startup was exercised in this finalization. No authorization carries forward. Use only synthetic data on a disposable server. Never use port 3306, a shared account, a normal application launch or a fallback connection.

The integration branch builds on 0b3be83. The two rehearsal copies remove upstream schema selection. Original migrations remain untouched. The runner pins the three forward files, handles routine delimiters and the reviewed prepared statements, and checks each stage before and after execution. Its splitter is specific to those exact bytes. The fixture and test modules use separate principals. Windows has four fixed operations and no DDL command. The API wrapper replaces the connection factory before loading routes and uses a temporary authentication key. A dedicated Vite configuration keeps its proxy separate.

## Offline reproduction from the integration root

The verified Python 3.12.10 interpreter was at `%TEMP%\sentinel-3c-0b3be83\Scripts\python.exe`. This temporary directory can disappear. Use a fresh persistent environment outside the checkout for future runs. The lock is for Windows Python 3.12. Use a clean checkout without local environment files. Install frontend dependencies with `npm.cmd ci` inside frontend only in a fresh independent checkout. Do not replace a linked node_modules directory.

```powershell
$venv = Join-Path $HOME 'venvs\sentinel-integration'
py -3.12 -m venv $venv
$py = Join-Path $venv 'Scripts\python.exe'
& $py -VV
& $py -m pip install -r rehearsal/requirements-windows-py312.lock
& $py -m pip check
$env:PYTHON_DOTENV_DISABLED='1'
$env:SENTINEL_RESPONSE='0'
@'
from importlib.metadata import version
import sys, warnings, pathlib
from unittest.mock import patch
print(sys.version.split()[0])
for f in ['requirements.txt','ml/requirements.txt']:
 for l in pathlib.Path(f).read_text().splitlines():
  if '==' in l:
   p,v=l.split('==')
   assert version(p)==v,(p,v)
 print('matched',f)
with patch('mysql.connector.connect',side_effect=AssertionError('no DB')):
 import backend.scoring_service as s
 from sklearn.exceptions import InconsistentVersionWarning
 warnings.simplefilter('error', InconsistentVersionWarning)
 for key in s.MODEL_REGISTRY:
  b=s._load_model_bundle(key)
  print(key,len(b['feature_columns']),type(b['pipeline']).__name__,getattr(b['pipeline'],'n_features_in_',None))
'@ | & $py -
& $py -m pytest -q --disable-warnings --tb=no --deselect tests/test_stage_a_migration_and_password.py::test_disposable_33070_migration_objects_and_audit_triggers
Push-Location frontend
node --test response-preview/fixture.test.mjs
npm.cmd run type-check
node node_modules/typescript/bin/tsc --noEmit --skipLibCheck --module ESNext --target ES2022 --moduleResolution bundler vite.rehearsal.ts
$out=Join-Path $env:TEMP ('sentinel-build-'+[guid]::NewGuid())
npm.cmd run build -- --outDir "$out/app"
node node_modules/vite/bin/vite.js build --config vite.response.ts --mode response-preview --outDir "$out/preview"
node node_modules/vite/bin/vite.js build --config vite.rehearsal.ts --outDir "$out/rehearsal"
npm.cmd run lint
Pop-Location
```

Check each exit code separately. Only load trusted repository artifacts. All four saved pipelines loaded without scoring, with 30, 30, 29 and 29 features. Both requirements lists matched and pip check passed. Backend 311 passed (+16 guard cases), 10 warnings, one live test deliberately deselected. Frontend 7/7 unchanged, both type checks and app, preview and rehearsal builds passed. Lint exits 1 on six existing warnings in AuthContext, CustomerSearch, NetworkIntelligence and TransactionSearch. For the standalone offline UI use `node node_modules/vite/bin/vite.js --config vite.response.ts --mode response-preview` inside frontend and open http://127.0.0.1:5184/response-preview/.

## Mac owner only, future windows

1. Restart only the known isolated instance using its recorded launch mechanism. Keep MySQL bound to 127.0.0.1 on 33070. Confirm the separate process, UUID, directory, no replication, synchronization, real clients or scheduled tasks. Compare the previously restore-tested baseline, checksums, ten tables, counts, triggers and validator. Stop on drift. Keep operational values and backups private.
2. Use the same reviewed commit in a clean Mac checkout and an activated Python 3.12 environment with the pinned MySQL connector. Review [owner permissions](rehearsal/OWNER.md). Confirm server version 26.10.0, strict InnoDB, checks enabled, binary logging on and trust setting off. **Trigger creation may be blocked by binary logging policy.** Resolve feasibility with the owner before DDL. Stop if extra global privileges or changed server settings would be required. Keep installer credentials on the Mac. Only the owner can inspect full definitions and enforce isolation and restore readiness.
3. Verify all seven files locally. Set the exact values from independent owner records including the trailing directory separator. For each command type APPROVE- followed by the requested phase, a hyphen and the canonical lowercase UUID. This confirmation is echoed. Use a private terminal without recording. Passwords are prompted separately.

```sh
(cd rehearsal && shasum -a 256 -c SHA256SUMS)
(cd database/migrations && shasum -a 256 -c 005_SHA256SUMS)
export FR_DATABASE=banking_fraud_response_test FR_PORT=33070
export FR_CLONE_UUID='<approved UUID>' FR_CLONE_DIR='<exact isolated datadir>'
FR_SCOPE=003 python3 -m rehearsal.migrate 003
```

Stop at every boundary. Verify 003 registration, status and audit guards. Take a recoverable checkpoint. After separate approval run `FR_SCOPE=004 python3 -m rehearsal.migrate 004`. Verify 15 tables, legacy role backup, customer relationship and three-role enum. Both former staff roles map to FRAUD_ANALYST. BANK_MANAGER checks decisions.

**Mandatory before 005** disconnect and lock the installer, take a fresh complete post-004 backup and SHA-256, restore to an independent disposable instance and compare counts, definitions, roles, triggers, routines and audit state. Preserve grant records separately. The digest check only validates the operator's attestation format. The original baseline cannot replace this checkpoint. After explicit 005 approval unlock the installer briefly.

```sh
export FR_VERIFIED_POST004_SHA256='<verified lowercase digest>'
FR_SCOPE=005 python3 -m rehearsal.migrate 005
```

Verify 19 base tables, one view, new procedures, trigger bodies, definers, indexes and constraints. Disconnect, lock and reduce fr_objects as documented. Preserve its definer rights including 003 audit guards. Capture a clean post-005 snapshot. DDL can commit partially. On any failure stop clients, preserve private evidence, restore the last verified checkpoint and verify identity and grants again. Never retry in place or run rollback against retained audit history.

## Optional Windows access after installation

The owner must allow only the approved Windows node to reach Mac OpenSSH over Tailscale using tailnet policy and firewall. Use a dedicated public-key-only forwarding account with local forwarding only, PermitOpen 127.0.0.1:33070, no shell, sessions, agent, X11 or remote forwarding. Keep SQL loopback-only. Authorize a dedicated key and exchange the exact peer IPv4, stable node ID, SSH login, Ed25519 host public key, clone UUID and directory through a trusted private channel. Never accept a key on first connection. The developer needs no administrator or installer credentials.

Windows requires standard Tailscale, OpenSSH, PowerShell listener inspection and a free loopback 33070. Place the protected matching key at `$HOME\.ssh\sentinel_clone` and exactly one ASCII line `<approved-IP> ssh-ed25519 <verified-public-key>` in `$HOME\.ssh\sentinel_clone_hosts`. Use the SSH agent. Set $py as above. Enter all identifiers privately.

```powershell
ssh-add "$HOME\.ssh\sentinel_clone"
$env:FR_DATABASE='banking_fraud_response_test'
$env:FR_PORT='33070'
$env:FR_CLONE_UUID=Read-Host 'Approved UUID'
$env:FR_CLONE_DIR=Read-Host 'Exact clone datadir'
$env:FR_PEER_IP=Read-Host 'Approved Tailscale IPv4'
$env:FR_PEER_ID=Read-Host 'Approved stable peer ID'
$env:FR_SSH_USER=Read-Host 'Restricted SSH login'
$env:FR_SCOPE='verify'
& $py -m rehearsal.windows verify
```

Each invocation opens and closes its own pinned tunnel. Verify uses the write-capable runtime identity with a read-only transaction for the count. It checks principal, roles, exact direct privileges and visible 002–005 markers including routines and unique indexes. This cannot certify all trigger bodies or backup quality. Stop on hidden metadata, mismatched grant formatting or missing approval. Never broaden privileges to pass. Without approved SSH use Mac-local commands below or defer Windows testing.

## Separate approved windows, one at a time

* **Fixtures** require fr_test_runtime for fixture_check and temporary fr_fixture for fixtures. Confirm two eligible synthetic senders and the validator. Supply three new private staff passwords at prompts. Expect one maker, two checkers and four synthetic cases. Close and revoke fixture access. Verify and snapshot this clean seeded state before trials.
* **Tests** require fr_test_runtime for tests and temporary fr_probe for probe. Its audit mutation rights are for negative controls only. Use an exclusive window with no API clients and Python assertions enabled. The suite checks audit protections, lock contention, competing decisions and positions, recovery limits, replay, injected failures, journal consistency and legacy row fingerprints. Rollbacks and closed connections release test locks. Committed winners and audit records persist. A stalled worker may require owner intervention. Stop all workers, revoke probe access, preserve evidence and restore the seeded snapshot even after success. Never clean up with audit deletes.
* **API** requires separate approval for login and writes, a clean seeded snapshot and runtime only. Recheck verify after restore. Run the last command in a fresh process. Start the frontend in a second terminal from the integration root.

```powershell
$env:FR_SCOPE='fixtures'
& $py -m rehearsal.windows fixtures
```

```powershell
$env:FR_SCOPE='tests'
& $py -m rehearsal.windows tests
```

```powershell
$env:FR_SCOPE='api'
& $py -m rehearsal.windows api
```

```powershell
Set-Location frontend
node node_modules/vite/bin/vite.js --config vite.rehearsal.ts
```

Use isolated browser profiles at http://127.0.0.1:5185/response with the local API on 18005. Check sign-in, CSRF rejection, analyst submission and own cancellation, manager approval and rejection, separation of duties, replay, history and logout. Verify customer denial only with an approved synthetic customer. Stay within auth and containment. Unrelated dashboard calls may lack grants. Stop both processes, close the tunnel, disable access, preserve evidence privately and restore the disposable snapshot. Confirm grants separately after each restore.

Mac alternatives for the two write windows in the same guarded environment are `FR_SCOPE=fixtures python3 -m backend.response_fixtures --database banking_fraud_response_test --confirm-disposable` and `FR_SCOPE=tests python3 -m rehearsal.exercise`. No generic remote SQL or unguarded API fallback is approved. Live compatibility, privilege sufficiency, SSH forwarding, race outcomes and browser behavior remain unverified.
