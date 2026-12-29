# Response privileges for an owner-controlled test deployment

This is a review matrix. No grants have been issued. Never give a desktop analyst a MySQL admin account. Verify the effective privileges of each principal, including inherited schema grants, before enabling the feature.

| Principal | Required scope |
|---|---|
| Migration owner | DDL for the four tables, indexes, FK references to existing tables, ALTER for the circular target reference, view creation, routine creation and triggers. Needs access to inspect definitions and rights needed to maintain definer objects. DROP is only for an approved reversal. Check local binary logging and definer policy with the owner. |
| Routine definer | SELECT on requests, approvals, investigations, alerts, transactions, accounts and positions. The lock helper also needs a privilege permitting SELECT FOR UPDATE on Account. Prefer a dedicated non-login definer with schema-scoped LOCK TABLES and only the SELECT access it needs. Test effective grants and default roles on the disposable host. INSERT and UPDATE on Response_Position. Retain the account after migration. Use a narrowly scoped owner, never a personal high-privilege login. |
| Trigger definer | Trigger rights and SELECT on users, Containment_Request, Action_Approval and Response_Position for the submission, decision and final transition guards. Maintain the two audit guards. |
| FastAPI database principal | Existing authenticated reads plus SELECT on Investigation, Fraud_Alert, Transaction, Account, users and all response tables and Response_Resources. INSERT on Containment_Request, Action_Approval and Fraud_Audit_Log. Column-level UPDATE only on Containment_Request.status and version for this module. EXECUTE on sp_apply_response and sp_lock_response_sender only for this module. Confirm the request status/version column grants suffice for the request locking read. Never grant legacy write access to fix a lock error. No direct position writes. The view uses invoker privileges. Verify SELECT FOR UPDATE under the actual MySQL version. |
| FRAUD_ANALYST and BANK_MANAGER | Application identities with distinct active user IDs. They need no individual SQL grants. The service establishes identity through the session. |

Do not grant the application UPDATE or DELETE on audit or decisions, direct changes to immutable request fields, DROP, ALTER, TRIGGER, grant options or routine management. MySQL schema-wide grants can defeat narrower object grants. Assess existing credentials before relying on these boundaries. Older MySQL releases can require extra locking privileges. Require a compatible version rather than silently widening grants.

Audit triggers reject ordinary updates and deletes. TRUNCATE uses DDL privileges. Administrators, a compromised application with INSERT privileges and definer-account changes remain trust boundaries. There is no external signature or independently verifiable history. The service controls caller identity, version validation, audit completeness and operation ordering. Arbitrary SQL clients are outside this contract.


Migration 005 creates objects under the executing account by default. A privileged installation account left as definer is unacceptable. Have the owner assign dedicated definers when installing or narrow the installation principal after DDL and verify SHOW CREATE and effective grants. Use MySQL 8.0.22 or later for SELECT-only FOR SHARE reads. FOR UPDATE also requires UPDATE, DELETE or LOCK TABLES per the [MySQL locking read rules](https://dev.mysql.com/doc/refman/8.0/en/innodb-locking-reads.html). The lock helper accepts a sender key and can block other sessions until transaction end. Only the backend may invoke it. Test cross-session waiting explicitly.

## Migration 004 staff contract

The trigger definer needs users.user_id, role, is_active, status and locked_until. Submission and cancellation require an approved unlocked active FRAUD_ANALYST. Decisions require a different approved unlocked active BANK_MANAGER. The service binds cancellation to the authenticated owner. CUSTOMER and unmapped roles have no response rights. No role membership or assignment tables exist. Authentication reads status and locked_until on login and session refresh.

Use the [owner checklist](../../FRAUD_RESPONSE_OWNER_ACTIONS_V2.md) for the exact staged test-only grants, including the optional verifier and disposable fixture identity. Do not reuse a migration or fixture principal for HTTP traffic. Runtime access deliberately excludes legacy mutations. The separate 003 authentication audit log is outside the 005 writer.
