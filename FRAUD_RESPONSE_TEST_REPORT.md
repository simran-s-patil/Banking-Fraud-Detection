# Phase 2.5 offline verification • 28 December 2026

[Code review and screenshots](FRAUD_RESPONSE_CODE_REVIEW.md) · [Disposable integration checklist](FRAUD_RESPONSE_INTEGRATION_PLAN.md)

| Audit rerun | Observed |
|---|---|
| Original regression files | 140 passed in 16.69 s. 9 warnings, details suppressed. |
| Containment tests | 98 passed in 4.42 s, including 31 additional cases. |
| Backend total | 238 passed across two guarded runs, zero failures. |
| Node preview fixture suite | 6 passed including four new tests. |
| Frontend checks | Type-check and tsc -b + Vite build passed. Vite completed in 6.68 s. No preview output directory or fixture markers found. |
| Chrome | Nine synthetic screenshots at desktop and mobile widths. Zero observed API requests or uncaught exceptions. |
| Lint | Failed under the zero-warning rule. Six pre-existing warnings and zero errors. |
| Whitespace | git diff --check passed. New text files separately scanned for trailing whitespace. |

The baseline and containment tests ran separately with the environment below. The first used `--ignore=tests/test_containment.py` and the second selected `tests/test_containment.py`. The existing 67 cases were reviewed and their mock rows adapted to the new stored transaction evidence and sender-lock CALL. New cases exercise every read path without a session, decision CSRF, injected failures across 12 operation points, changed transaction and amount, target binding, lock order, clock rollback, inclusive UTC cutoffs, missing activation and settlement filters. Fixture tests add decimal and date boundaries, simultaneous pending intents, settlement search and time replay. The two pending decisions are evaluated sequentially. Actual database concurrency is untested.

## Phase 2 baseline retained for comparison

Branch `feature/fraud-response-audit`, based on `39a9c69`. **Offline implementation verified. MySQL integration unverified.** No shared connection, login, DDL, seed script, training, scoring or business-data operation was attempted in Phase 2.

| Check | Observed result |
|---|---|
| Original Python suite under connection guard | 140 passed, 9 warnings |
| Final full pytest suite | 207 passed, 9 warnings in 11.35 s. Includes 67 new tests. No test failures. Warning details suppressed. |
| Fixture tests on Node 24.11.1 | 2 passed, 0 failed |
| TypeScript | npm type-check passed. The root config references projects, so the build's tsc -b is the more complete check. |
| Production build | Passed. Initial missing checker_id type corrected. Final Vite build completed in 6.74 s. No synthetic fixture, identity-switch or synthetic review markers found in dist. |
| Headless Chrome | Passed twice. Submitted ₹450 on case 73, checked same-ID denial, approved with a second identity, recovered the hold, loaded timeline and reconstructed state. Zero /api requests and zero uncaught JS exceptions observed. |
| ESLint | Command failed under --max-warnings 0. Zero errors and six known warnings in existing files. No new warnings. |
| Git | git diff --check passed. Existing lockfile edits and both Phase 1 reports preserved. |

## Reproduce offline

From the repository root in PowerShell with the existing .venv and frontend dependencies

```powershell
$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD='1'
$env:PYTHON_DOTENV_DISABLED='1'
$env:SENTINEL_RESPONSE='0'
.\.venv\Scripts\python.exe -m pytest -q --tb=short --disable-warnings
node --test frontend/response-preview/fixture.test.mjs
Set-Location frontend
npm.cmd run type-check
npm.cmd run build
npm.cmd run lint
Set-Location ..
git diff --check
```

The test process also had empty BANKING_DB_HOST, BANKING_DB_PASSWORD and BANKING_DB_USER. `tests/conftest.py` clears these process variables, disables dotenv and replaces Connector/Python connection entry points before collection. The guard records a violation even if calling code catches its assertion and fails the pytest session. It is scoped to Connector/Python, not an operating-system network firewall. HTTP tests use FastAPI TestClient with synthetic session dependencies and the actual CSRF dependency. Fixtures validate service SQL construction and control flow. No SQL was sent for execution.

## Coverage and boundaries
- `tests/test_containment.py` covers disabled routing, unauthenticated access, CSRF, role separation, invalid fields and amounts, creator identity, idempotency, stale decisions, eligibility and sender mismatch, duplicate positions, capacity after recovery, release after reclassification, cancellation, rejection, approval and settlement events.
- Parameterized failure tests inject connector errors at the activation journal insert after a simulated successful procedure call. Assertions require rollback, no commit and cleanup. Additional checks cover final update failure, missing tables, session lookup failure, paging, binding, ordered history, date normalization, summaries and detail lookup.
- `frontend/response-preview/fixture.test.mjs` denies fetch and verifies replay, stale versions, self-approval rejection, caps, hold and restriction lifecycles, release, recovery, rejection, cancellation, history and isolation between fixture instances. The browser used a fresh profile on the isolated 5184 endpoint. The first background Vite process lost its output pipe during reload. Relaunching with separate stdout and stderr files fixed the background process. The foreground demo command needs no redirection.
- These results cannot demonstrate MySQL syntax acceptance, real key or CHECK behavior, procedure result handling, definer access, isolation, trigger execution, simultaneous requests or durable rollback. Four proposed tables, five triggers, two procedures and a view await the [integration plan](FRAUD_RESPONSE_INTEGRATION_PLAN.md). Do not mark the live module complete based on fixture results.

## Unrelated Phase 1 findings retained
The default graph and local SHAP requests previously exceeded Axios's timeout. The original sp_validate_transaction_category was invisible to the shared account. Server version 26.10.0 remains inconsistent with the documented MySQL 8.x target. A second authorized application identity is needed for live maker-checker tests. ESLint warnings remain in AuthContext.tsx (Fast Refresh), CustomerSearch.tsx and TransactionSearch.tsx (initialQuery), and NetworkIntelligence.tsx (loadGlobal, loadAccountFocus and txnInput). No unrelated fixes were made.
