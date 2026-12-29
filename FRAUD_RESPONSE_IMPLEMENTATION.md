# Sentinel Fraud Response implementation

**Offline MVP.** No schema or production data has been changed. Read the [design and ER diagram](FRAUD_RESPONSE_DESIGN.md), [test results](FRAUD_RESPONSE_REGRESSION_REPORT.md), [integration protocol](FRAUD_RESPONSE_MIGRATION_READINESS.md) and [demo](FRAUD_RESPONSE_DEMO_GUIDE.md).

## Deployment boundaries
- FastAPI registers the router in `backend/main.py`. `SENTINEL_RESPONSE=1` is required per request. If absent, the router returns 404 before session lookup. It can appear in OpenAPI while off. Importing the module performs no queries.
- The normal client requires `VITE_SENTINEL_RESPONSE=1` at development startup or production build. Without that flag the route, sidebar and entry links are absent. Enabling the UI alone grants no access. Keep both off until migration and testing. The existing .env stays untouched.
- `frontend/src/pages/FraudResponse.tsx` injects the authenticated actor and shared Axios adapter into `src/response/Workspace.tsx`. It uses TanStack Query for summary, lists, details, filtered audit, snapshots and writes. A UUID stays with each new proposal for retry. Successful decisions refresh the cache. HTTP errors stay visible. Refresh before retrying conflicting decisions. Requests can be located by exact IDs, action and state. Account links open filtered audit, case and alert links prefill the case and sender.
- `frontend/vite.response.ts` serves a separate localhost development entry, without a proxy or the normal React app. `frontend/response-preview/entry.tsx` requires the explicit response-preview mode for both dev and isolated builds. MemoryRouter and a new QueryClient host Preview.tsx. Its adapter in fixture.ts has no HTTP client. A reload discards the example records. No production error can select the fixture adapter.

## HTTP interface
All paths are relative to `/api/v1/containment`. All reads require an active signed session. All POSTs also require the existing X-CSRF-Token. Body models forbid extra properties, including actor IDs. The two roles are checked in Python even when controls are hidden. Pydantic restricts identifiers to positive browser-safe integers, case submissions to unsigned INT and amounts to positive DECIMAL(15,2). Requests support reasons of 1–500 trimmed characters.

| Method and path | Inputs and result |
|---|---|
| GET /summary | pending, approved (executed), rejected, active restrictions and holds, outstanding and recovered totals. Counts are global. |
| GET /requests and /requests/{id} | Maker, checker, intent, decision, status, version, transaction, reason and times. Cancellation reason is in request audit. |
| POST /requests | investigation_id, account_number, action, reason, idem UUID. HOLD requires amount. RESTRICT takes neither amount nor target. RELEASE requires target_id. RECOVER requires target_id and exact full amount. Returns request_id. |
| POST /requests/{id}/{operation} | approve, reject or cancel with version and reason. Returns request_id. No standalone execute or settlement route. |
| GET /restrictions, /holds, /recoveries | Derived resource rows. Recoveries includes both released and recovered outcomes. open_id is the original request and target for new proposals. closed_by identifies the closing request. |
| GET /audit and /cases/{id}/timeline | Newest first. Filter request_id, account_number, investigation_id, actor_id, action, event, since and until. The case path takes precedence. |
| GET /cases/{id}/state | Required as_of with UTC offset. Returns a request ID to status mapping and positions as of that inclusive time. Empty results mean no evidence in scope. |

Lists return items and total. Use limit 1–100 (default 25) and offset ≥ 0. Resource and request filters include investigation_id, account_number, request_id, action and status. For restrictions and holds, request_id is the opening ID. On recoveries it is the closing request and action is RELEASE or RECOVER. Date filters accept zoned timestamps and normalize to UTC. Database DATETIME values are UTC by convention. The UI labels them explicitly. 401 requires login, 403 indicates authorization or CSRF denial, 404 indicates disabled/missing, 409 requires reconciliation, 422 indicates invalid input and 503 indicates an unavailable dependency. Missing migration tables never cause a mock fallback.

Synthetic request example for discussion only

```json
{"investigation_id":73,"account_number":900003,"action":"HOLD","amount":"450.00","reason":"Confirmed synthetic case","idem":"df19a18e-d883-4ad0-9b42-e72c1ce7c922"}
```

## SQL responsibilities
`database/migrations/005_fraud_response.sql` defines the four relations and a read view. `backend/containment_api.py` defines routing and validation. `backend/containment_service.py` implements locking, queries and reconstruction. All dynamic values use parameters. Query fragments come from fixed server mappings.

1. A proposal locks the matching maker/key if present. Equivalent retries return the same ID. Reusing the key for another intent conflicts. Concurrent initial inserts can lose the unique-key race and return 409. The client can retry the original key after checking the queue. Multiple distinct pending proposals are permitted. Pending intents reserve no capacity.
2. Decision processing locks the request, checks version and PENDING status, then checks separation. The submission guard requires an active FRAUD_ANALYST and initial PENDING v1. Approval re-reads the case path FOR SHARE and compares the original transaction and amount captured by the server. It calls sp_lock_response_sender to exclusively lock the sender before checking any position FOR SHARE. Both procedures run in the caller transaction. Competing openings for one transaction share the case and competing restrictions share the account. The join's physical lock order is optimizer-dependent. Reject and cancel need only the request lock.
3. Action_Approval uses the request PK for one decision. The before-insert trigger checks a different active BANK_MANAGER and pending state. `sp_apply_response` reads the matching approval and linked case, validates the sender and eligibility, then creates or closes a position. The service and procedure both check the key financial bounds for early feedback and database enforcement. The procedure has no COMMIT. Generated unique keys expose only active account or transaction IDs. NULL permits multiple historical lifetimes. Closing updates only an open, case-matched target. One affected row is mandatory.
4. SQL example for remaining simulated capacity, with a bound transaction ID

```sql
SELECT t.Amount - COALESCE(SUM(p.outstanding + p.recovered), 0) AS available
FROM `Transaction` t LEFT JOIN Response_Resources p ON p.transaction_id = t.TransactionID
WHERE t.TransactionID = %s
GROUP BY t.TransactionID, t.Amount;
```

   The service checks the active slot first and subtracts prior recoveries. The view calculates outstanding and recovered values from opening amounts and closing decisions. Restrictions have zero monetary effect. No bank balance, account status, prediction or other existing business row is updated.
5. The service records SUBMITTED, APPROVED, REJECTED, CANCELLED, HOLD_ACTIVE, RESTRICT_ACTIVE, HOLD_RELEASED, RESTRICT_RELEASED, HOLD_RECOVERED and EXECUTED as applicable. Only approval produces three ordered events in a single commit. A unique request/event key rejects duplicate journal entries. The transition trigger rejects reopening, approval without a position effect, rejection without a rejection decision and cancellation after a decision. The final conditional update increments version from 1 to 2. A failed insert, procedure, journal write or stale update rolls back the entire unit. Lock errors 1205 and 1213 produce conflict without automatic retry.
6. Audit replay reads the case prefix ordered by occurred_at and audit_id. Request lifecycle events set the request state. Activation creates a simulated position. Settlement updates the referenced opening. ID gaps after rollback are valid. History retains the observed transaction independently of the live case links. A changed link or amount blocks approval of pending proposals. A changed sender or relink can require owner reconciliation before settlement. Decisions earlier than submission and settlement proposals earlier than activation are refused. A consistent UTC clock is still required. It records effective application time, not historical account balances or the exact instant a commit became visible.

## DBMS properties and limits
Atomicity comes from one connector transaction. Constraints, approved procedures and role checks provide consistency together. READ COMMITTED plus locking reads and a final conditional update protect decisions. A single REPEATABLE READ snapshot serves each count/page pair or summary. Separate dashboard calls and offset pages can observe different commits. Durability requires confirmed InnoDB settings and backups. There is no database-level guarantee against a privileged administrator fabricating audit inserts. The application only appends. See [privileges](database/migrations/005_PRIVILEGES.md).

This MVP uses full settlement, sender-only targeting and a single simulated debit restriction type. It cannot block actual banking activity. Case snapshots replay the full case prefix in memory. Large histories will need measurement before optimization. Only approved, active, unlocked staff under migration 004 are admitted. CUSTOMER has no response access. A current FRAUD_ANALYST who originally submitted can cancel. No automatic action follows a case outcome change. Owners should explicitly release any no-longer-justified positions.


## Phase 2.5 evidence
See the [code review and screenshot gallery](FRAUD_RESPONSE_CODE_REVIEW.md) and updated [deployment sequence](FRAUD_RESPONSE_MIGRATION_READINESS.md). The UI prevents immediate re-entry while submitting. Settlement searches match closing actions and IDs. The preview uses integer cents for aggregate sums and rejects malformed amounts and inverted date ranges.
