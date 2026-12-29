# Phase 3B integration • 29 December 2026

**Ready for team review. Database installation remains on hold.** This is the current integration record. Earlier branch, code review and test reports describe the 003 draft. Their filenames, hashes and historical screenshots remain unchanged.

## Provenance

- Original baseline and fetched origin/main both 39a9c69fb8a26a56a8d2dc5ae16ca32951941ec1.
- origin/feature/person1-react-frontend at fdab67ee33b0ee9ce66bfe0ac61f04c476b74557 was the only new remote head with the RBAC SQL. Its common ancestor with our feature is 94c1831a6086e569e996cceae2b8e4406de490de. That tree matched the main baseline.
- origin/feature/fraud-response-audit at 2442d95daf19781068f24cb53c6626b224589e8f supplies the response module and main ancestry.
- integration/sentinel-fraud-response was created at the teammate tip in a separate worktree. A no-fast-forward merge of the feature stopped before commit for review. No text conflicts. The two 003 packages had different filenames, so Git could not detect the numbering conflict. Only the response artifacts moved to 005. No later number was reserved. Use git log -1 --format="%H %P" on this merge to see the final hash and both parents.

## Actual teammate changes

Relative to main, 14 additions and one edit. backend/create_user.py gained policy enforcement. backend/password_policy.py and backend/data/common_passwords.txt add length 12–128, identity and common-password exclusions and zxcvbn minimum score 3. requirements.txt pins 13 dependencies. tests/test_stage_a_migration_and_password.py adds eight offline checks and one disposable MySQL test. database/migrations adds two forward and two rollback files for staff registration metadata, account status, password reset tokens, audit storage, a role backup, ownership tracking, customer association and chain-head state. See [the detailed inventory](FRAUD_RESPONSE_MIGRATION_READINESS.md).

The remaining additions are STAGE_A_COMPLETION_AND_STAGE_B_READINESS.md and docs/{migration_verification_report,password_security_report,route_permission_matrix,stage_a_completion_report,stage_b_permission_matrix}.md. No deletions. No teammate changes to schema.sql, 001/002, auth_service, main routers, dashboard, investigation, alerts, scoring, model version, frontend or package lock. The Stage B matrix describes intended endpoints. No permissions.py, live permission joins, multiple memberships, assigned-case scope, registration/reset routes or chain writer arrived. SQL 004 explicitly converts both legacy roles despite the matrix's compatibility wording.

## Integration decisions

| Principal | Scope |
|---|---|
| FRAUD_ANALYST | Staff reads, propose all four simulations and cancel only own pending request |
| BANK_MANAGER | Staff reads, approve or reject another user's pending request |
| CUSTOMER or unknown | No response data or staff dashboard access |

This split was selected by the project user. The earlier Investigator population does not automatically receive approval rights. Designate distinct authorized managers before trials. Both staff roles have the same read scope across summary, lists, detail, case timeline and history. No case assignment policy exists in either source. The free-text investigator name is never an identity. Revisit all query scopes if assignment is introduced.

- backend/auth_service.py reuses signed HttpOnly sessions, expiry, revocation, CSRF and current joined user fields. Requires migration 004 roles plus active, approved and unlocked state on login and each lookup. Bad sessions return 401, denied staff actions 403. backend/main.py keeps the containment router and uses analyst plus CSRF checks on the six existing alert, investigation and scoring mutations. The runtime proposed for response trials deliberately has no database privileges for those legacy mutations. Stage B customer workflows and complete permission-specific legacy UI remain out of scope.
- backend/create_user.py shares password validation, Argon2id hashing and parameterized approved staff insertion with backend/response_fixtures.py. Restrict this administrative capability to authorized provisioning principals. Do not grant web users staff INSERT. No change to customer registration, rate limiting or lock counter management. Stored lock dates are evaluated in UTC.
- backend/containment_api.py and containment_service.py use session IDs of actors, reject extra payload fields, check ownership, role, separate identities, status and version. SQL 005 enforces active approved roles, unique decisions and immutable stored payload including binary comparisons of reason and retry key. The SQL guards validate supplied IDs, not HTTP identity. Only the service can establish caller ownership. Recheck privileges before release.
- Writes use one READ COMMITTED transaction. Request/retry lock precedes shared case reads, sender lock and position checks where needed. Closing updates can upgrade locks. Procedures do not commit. Deadlock, timeout and duplicate errors roll back and surface conflicts. Generated unique active slots and recovered totals protect capacity under the service ordering assumption. Full settlements only. Database concurrency is unproven offline.
- Request snapshots preserve original transaction, amount and account. Audit is append-only for the restricted runtime, ordered by UTC time then audit ID. Usernames are current labels, not historical snapshots. Validation checks counts, actors, ordering and positions. The journal is independent of audit_logs. No cryptographic history guarantee. Trusted administrators and arbitrary privileged SQL remain outside the protection boundary. Response writes never modify legacy balances, transactions, predictions, alerts or case outcomes.
- frontend/src/api/auth.ts, components/auth/ProtectedRoute.tsx, components/layout/Sidebar.tsx, pages/{AlertDetail,CustomerDetail,InvestigationDetail,FraudResponse}.tsx and response/{access,model,fixture,Workspace} share staff visibility and role-aware controls. Existing App route, Topbar, AuthContext and API client remain in use. The client attaches the in-memory CSRF header. Role-keyed queries isolate workspace state. Reload after a role change to refresh UI labels. Server validation is authoritative.
- The sidebar, case and account links, queue, holds, restrictions, settlement, audit and replay stay under the disabled-by-default VITE_SENTINEL_RESPONSE flag. Backend SENTINEL_RESPONSE must independently equal 1. Preview uses only synthetic in-memory transport. frontend/vite.response.ts and response-preview/entry.tsx provide a separate build entry. No changes to normal dashboard components or production dependencies.
- Active design, implementation and demo instructions now use the integrated policy. The original private operational files, unrelated lockfile, local dependencies and temporary outputs were excluded. No teammate SQL was edited.

## Handoff

See [offline results](FRAUD_RESPONSE_REGRESSION_REPORT.md), [owner checklist](FRAUD_RESPONSE_OWNER_ACTIONS_V2.md) and [migration gates](FRAUD_RESPONSE_MIGRATION_READINESS.md). Team decisions outstanding include the designated manager accounts, permitted test-only copies of upstream SQL, version acceptance, restore window and any future coupling to the authentication audit chain. Verify legacy customer/manager scope separately before a wider rollout. Do not point this build at a pre-004 schema even with response flags off.
