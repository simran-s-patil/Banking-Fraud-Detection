# Phase 3B offline regression • 29 December 2026

| Check | Actual result |
|---|---|
| Backend | 289 passed, 1 live test explicitly deselected, 9 warnings, 13.27 seconds. Previous 238 plus eight teammate offline checks and 43 added cases |
| Node synthetic fixtures | 7 passed, previously 6. No additional teammate frontend suite |
| TypeScript | npm run type-check and production tsc -b passed |
| Default production build | Passed with response disabled |
| Isolated preview | Passed with separate response-preview HTML and synthetic bundle |
| Temporary enabled frontend | Passed using mock API only |
| ESLint | 0 errors, same 6 warnings. Exit 1 under --max-warnings 0. No new warnings |
| Whitespace | Integrated patch checked against the teammate parent. Existing Markdown line breaks in teammate reports are retained relative to main |

Existing warnings are AuthContext.tsx Fast Refresh, CustomerSearch.tsx and TransactionSearch.tsx initialQuery, and NetworkIntelligence.tsx loadGlobal, loadAccountFocus and txnInput. Build output was directed to unique temporary directories. Vite reported it would not empty those external directories.

## Reproduction

Use the project virtual environment. The teammate added requirements.txt, including zxcvbn==4.5.0. That dependency alone was missing and installed with approval into a temporary directory. No installed packages were upgraded. Existing FastAPI 0.169.0 vs pin 0.165.0, uvicorn 0.58.0 vs 0.54.0, python-dotenv 1.2.5 vs 1.2.4 and networkx 3.7 vs 3.6.1 differ. A clean pinned environment still needs verification. Frontend used the existing dependency tree via a local junction. No lockfile edits.

PowerShell from the integration root with the intended venv activated and existing frontend dependencies available. Use a new temporary dependency path when missing.

```powershell
$env:PYTHONPATH = Join-Path $env:TEMP ('sentinel-test-' + [guid]::NewGuid())
python -m pip install --no-deps --target $env:PYTHONPATH zxcvbn==4.5.0
$env:PYTHON_DOTENV_DISABLED='1'
$env:SENTINEL_RESPONSE='0'
python -m pytest -q --disable-warnings --tb=no --deselect tests/test_stage_a_migration_and_password.py::test_disposable_33070_migration_objects_and_audit_triggers
Set-Location frontend
$env:npm_config_offline='true'
$env:VITE_SENTINEL_RESPONSE='0'
$out=Join-Path $env:TEMP ('sentinel-build-'+[guid]::NewGuid())
node --test response-preview/fixture.test.mjs
npm.cmd run type-check
npm.cmd run build -- --outDir "$out/app"
node node_modules/vite/bin/vite.js build --config vite.response.ts --mode response-preview --outDir "$out/preview"
npm.cmd run lint
Set-Location ..
git diff --check
git diff --cached --check
```

tests/conftest.py blocks Connector/Python before collection. The deselected upstream test opens a disposable connection and tries audit DML. It remains intact. Do not run it against shared data. No SQLite substitute, migration, fixture execution, training or rescoring. The fixture source was parsed only.

Updated tests/test_auth.py, test_containment.py, test_api_routes.py, test_explainability.py, test_graph_service.py and frontend/response-preview/fixture.test.mjs. Exercises cover role changes, inactive, suspended, pending, rejected and locked users, expired, invalid and revoked sessions, disabled routes, CSRF, actor spoofing, manager restrictions, self-decision, all read scopes and immutable field SQL structure. Existing tests exercise idempotency, stale decisions, invalid cases, recovery limits, partial failures at each write and commit, simulated deadlocks/timeouts, event order and replay. SQL inspection does not prove MySQL enforcement.

## Browser checks

Temporary headless Chrome profiles loaded local build outputs from a loopback stub. With only the temporary UI build flag enabled at 1280px, both staff identities saw navigation and the workspace. Only the analyst saw New request. The customer saw staff denial after one mock identity request and no workspace calls. With the flag disabled the analyst saw neither navigation nor workspace. At 390px the isolated preview rendered synthetic cases and made zero API requests. These DOM checks do not certify all layouts, form interactions or real cookie transport. See the migration readiness report for required two-session MySQL races, definer checks, restore, role-change and live browser trials.
