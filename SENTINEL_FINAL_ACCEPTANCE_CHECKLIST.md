# Sentinel Final Acceptance Checklist

Start with [the prototype quickstart](SENTINEL_PROTOTYPE_QUICKSTART.md). Its acceptance list defines the demo minimum. Retain the extended race and rollback rows below as additional evidence. OFF rows record offline results only.

Live MySQL results remain **PENDING** until owner-authorized rehearsal is
executed. Offline completion does not prove live compatibility.

| Test ID | Test scenario | Responsible person | Required environment | Expected result | Actual result | Evidence | Status |
|---|---|---|---|---|---|---|---|
| ADM-001 | Integration branch and commit | Developer | Git checkout | Branch `integration/sentinel-fraud-response`, full approved implementation hash verified on both machines |  | Git status/HEAD | PENDING |
| ADM-TRUST | 003 and 005 owner windows | Owner | Independent local session | Two then five triggers, logging 1 throughout, trust 0 after each stage, no change for 004 | | Runner and independent readback | PENDING |
| ADM-DEF | Object ownership | Owner | Isolated clone | All new definers fr_objects@127.0.0.1, invoker view, definer procedures | | Metadata | PENDING |
| ADM-002 | Original database untouched | Owner + Developer | Isolated clone | No port 3306 or original database writes |  | Owner confirmation | PENDING |
| ADM-003 | Isolated server identity | Owner | Port 33070 | Approved UUID, datadir, loopback-only process |  | Private owner record | PENDING |
| ADM-004 | Restore-tested post-004 backup | Owner | Disposable instance | 15-table baseline restores and verifies |  | Backup + checksum | PENDING |
| ADM-005 | Migration 003 | Owner | Local Mac MySQL | 003 objects and guards verified exactly once |  | Owner runner log | PENDING |
| ADM-006 | Migration 004 | Owner | Local Mac MySQL | 15-table 004 state and role migration verified |  | Owner runner log | PENDING |
| ADM-007 | Migration 005 | Owner | Local Mac MySQL | 19-table response schema created once |  | Owner runner log | PENDING |
| ADM-008 | Account privileges | Owner | Local Mac MySQL | Exact restricted grants, no global/GRANT OPTION |  | SHOW GRANTS | PENDING |
| ADM-009 | Temporary account retirement | Owner | Post-test snapshot | installer, fixture, probe and runtime closed |  | SHOW GRANTS/status | PENDING |
| SSH-001 | Tailscale peer | Owner + Developer | Tailscale + Windows | Exact approved peer/ID only |  | status --json | PENDING |
| SSH-002 | SSH host key | Owner + Developer | OpenSSH | Independently verified Ed25519 key |  | known-host entry | PENDING |
| SSH-003 | Restricted forwarding | Owner + Developer | Tailscale + OpenSSH | Only 127.0.0.1:33070 allowed |  | SSH config and negative test | PENDING |
| SSH-004 | Port 3306 denied | Owner + Developer | Tunnel | Only isolated destination allowed, never attempt original connection |  | Effective SSH configuration | PENDING |
| SSH-005 | Tunnel cleanup | Developer | Windows | Listener closes and child process terminates |  | Task/network evidence | PENDING |
| SCH-001 | 19-table baseline | Owner + Developer | Isolated MySQL | Exact 19 tables plus response objects |  | information_schema | PENDING |
| SCH-002 | Migration 003 effects | Owner | Isolated MySQL | audit/reset/RBAC objects present |  | Validation | PENDING |
| SCH-003 | Migration 004 effects | Owner | Isolated MySQL | 15-table contract, legacy backup, chain head |  | Validation | PENDING |
| SCH-004 | Migration 005 effects | Owner | Isolated MySQL | Four response tables, view, 5 triggers, 2 procedures |  | validate.sql | PENDING |
| SCH-005 | Response role contract | Owner + Developer | Isolated MySQL | CUSTOMER/BANK_MANAGER/FRAUD_ANALYST enum |  | SHOW COLUMNS | PENDING |
| FIX-001 | Clean fixture baseline | Developer | Verify scope | Required row counts and zero Containment_Request |  | Launcher output | PENDING |
| FIX-002 | Fixture provisioning | Developer | Fixtures scope | Three staff, one CUSTOMER and four synthetic cases |  | Counts and sanitized evidence | PENDING |
| FIX-003 | No fixture password disclosure | Developer | Fixtures scope | Passwords never printed or committed |  | Terminal/git review | PENDING |
| FIX-004 | Fixture account retirement | Owner | Post-fixture | fr_fixture locked and privileges revoked |  | SHOW GRANTS | PENDING |
| DB-001 | Foreign keys | Developer | Tests scope | Cross-reference constraints enforced |  | exercise output | PENDING |
| DB-002 | CHECK constraints | Developer | Tests scope | invalid amounts/reasons/relationships refused |  | exercise output | PENDING |
| DB-003 | Trigger execution | Developer | Tests scope | submission, decision, transition and audit guards execute |  | exercise output | PENDING |
| DB-004 | Stored procedures | Developer | Tests scope | lock and apply procedures succeed atomically |  | exercise output | PENDING |
| DB-005 | Response view | Developer | Tests scope | outstanding/recovered values reconcile |  | validate.sql | PENDING |
| AUTH-001 | Role authorization | Developer | Tests/API scope | CUSTOMER denied; staff roles enforced |  | Exercise/browser evidence | PENDING |
| AUTH-002 | Self-approval | Developer | Tests/API scope | maker cannot approve own request |  | Negative test | PENDING |
| AUTH-003 | Request immutability | Developer | Tests scope | immutable fields cannot be changed |  | Probe rejection | PENDING |
| AUTH-004 | Audit append-only | Developer | Tests scope | update/delete denied or protected |  | Probe rejection | PENDING |
| ACID-001 | Transaction atomicity | Developer | Tests scope | injected failure leaves no partial state |  | State snapshot | PENDING |
| CON-001 | Concurrent approvals | Developer | Tests scope | exactly one winner |  | Race evidence | PENDING |
| CON-002 | Concurrent cancellation | Developer | Tests scope | cancellation and decision cannot conflict |  | Race evidence | PENDING |
| CON-003 | Duplicate holds | Developer | Tests scope | only one active hold per target |  | Unique key evidence | PENDING |
| CON-004 | Recovery/release races | Developer | Tests scope | no conflicting position release |  | Race evidence | PENDING |
| CON-005 | Deadlocks | Developer | Tests scope | one victim, one successful controlled lock set |  | 1213 evidence | PENDING |
| CON-006 | Lock timeout | Developer | Tests scope | timeout is refused and cleaned up |  | 1205 evidence | PENDING |
| CON-007 | Repeatable read | Developer | Tests scope | historical read behavior is consistent |  | Isolation evidence | PENDING |
| AUD-001 | Historical reconstruction | Developer | Tests/API scope | request state reconstructable in time order |  | Fixture/UI evidence | PENDING |
| LEG-001 | Legacy data protection | Developer | Tests scope | Account/Transaction/Investigation/Fraud_Alert unchanged |  | SHA-256 fingerprint | PENDING |
| UI-001 | Analyst login | Developer | Isolated API/frontend | FRAUD_ANALYST login succeeds |  | Screenshot/log | PENDING |
| UI-002 | Simulated containment submission | Developer | Isolated API/frontend | Pending request created |  | Screenshot/count | PENDING |
| UI-003 | Manager approval | Developer | Isolated API/frontend | Bank manager approves once |  | Screenshot/audit | PENDING |
| UI-004 | Simulated position | Developer | Isolated API/frontend | Hold/restrict visible without real funds move |  | Screenshot/state | PENDING |
| UI-005 | Recovery/release | Developer | Isolated API/frontend | Position closes and history remains |  | Screenshot/state | PENDING |
| UI-006 | Unauthorized customer denial | Developer | Isolated API/frontend | Authenticated response_customer denied staff route and summary returns 403 |  | Screenshot/status | PENDING |
| BAK-001 | Post-005 snapshot | Owner | Isolated MySQL | Clean post-005 snapshot retained privately |  | Backup record | PENDING |
| BAK-002 | Snapshot restore rehearsal | Owner | Independent disposable instance | Restore matches 19-table contract |  | Restore report | PENDING |
| RBK-001 | Rollback rehearsal | Owner | Separate disposable instance | 005 rollback stopped and restore verified |  | Owner evidence | PENDING |
| OFF-001 | Backend offline suite | Developer | Permanent .venv-integration | 338 pass, 1 live test deselected | 338 pass, 1 deselected, 10 warnings | pytest output | PASS |
| OFF-002 | Frontend fixture tests | Developer | Permanent .venv-integration | 7 pass | 7 pass | node test output | PASS |
| OFF-003 | Frontend type check | Developer | Node/npm | TypeScript passes | Pass | tsc output | PASS |
| OFF-004 | Production build | Developer | Node/npm | Production build passes | Pass | Vite output | PASS |
| OFF-005 | Preview build | Developer | Node/npm | Response preview build passes | Pass | Vite output | PASS |
| OFF-006 | Rehearsal build | Developer | Node/npm | Rehearsal build passes | Pass | Vite output | PASS |
| OFF-007 | Saved models | Developer | Permanent .venv-integration | Four pipelines load | Four pipelines load | Import output | PASS |
| OFF-008 | Dependency consistency | Developer | Permanent .venv-integration | pip check clean | No broken requirements | pip check | PASS |
| OFF-009 | Migration checksums | Developer | Windows SHA-256 | Seven migration/rehearsal manifests match | 003/004/005 manifests match | Get-FileHash | PASS |
| OFF-010 | Git whitespace | Developer | Git | diff --check clean | Clean | git diff --check | PASS |
| OFF-011 | ESLint warnings | Developer | Node/npm | Existing warnings separated from errors | 6 warnings, 0 errors | ESLint output | PASS WITH KNOWN WARNINGS |
| FIN-001 | Team live-test approval | Team | Owner-authorized clone | All live tests pass and evidence reviewed |  | Sign-off | PENDING |
