# Sentinel Fraud Response design • CD252IA

## Problem and scope
Sentinel links one transaction to at most one alert and one investigation. Resolution records a conclusion but cannot show who proposed, authorized, simulated or reversed protective measures. Current scores and graphs cannot reconstruct such decisions. Add a separate simulated workflow without changing existing financial or detection data. No model initiates a request.

## Requirements and architecture
FRAUD_ANALYST users propose actions for an investigation. A different BANK_MANAGER accepts or rejects. Makers can cancel pending work. Both roles inspect totals, resources, decisions and time-filtered history. Require a signed session, CSRF on POST, precise decimal amounts, bounded pages, atomic changes and immutable history. Default off with no startup queries. React and TanStack Query call a FastAPI router through existing Axios. A Python service owns InnoDB transactions. A separate development entry renders the same view against in-memory fixtures without the app shell or API.

### Permissions
| Operation | FRAUD_ANALYST | BANK_MANAGER |
|---|---|---|
| Read, filter and reconstruct | yes | yes |
| Submit HOLD, RESTRICT, RELEASE or RECOVER | yes | no |
| Cancel | own pending | no |
| Decide and automatically execute | no | pending by another user |
| Edit history or perform real transfers | no | no |

Only RESOLVED + CONFIRMED_FRAUD cases allow new containment or recovery. Eligible target is the linked transaction's sender, including for merchant payments. The server derives the transaction via Investigation → Fraud_Alert. A single simulated debit restriction per account and a single outstanding hold per transaction can coexist. Gross transaction amount is the simulation ceiling. Recovered sums permanently consume capacity, released amounts restore it. Recovery consumes exactly one full hold. Release closes a restriction or entire hold, even after case reclassification. Both require a new decision referencing the opening ID. An active resource cannot be closed twice.

## Relational model
```mermaid
erDiagram
    Transaction ||--o| Fraud_Alert : flags
    Fraud_Alert ||--o| Investigation : investigates
    Transaction ||--o{ Containment_Request : observed_at_submission
    Investigation ||--o{ Containment_Request : scopes
    Account ||--o{ Containment_Request : targets
    users ||--o{ Containment_Request : makes
    Containment_Request ||--o| Action_Approval : decision
    users ||--o{ Action_Approval : checks
    Containment_Request ||--o| Response_Position : opens
    Containment_Request o|--o| Response_Position : closes
    Response_Position o|--o{ Containment_Request : targeted_by
    Transaction o|--o{ Response_Position : held
    Account o|--o{ Response_Position : restricted
    Containment_Request ||--|{ Fraud_Audit_Log : records
    users ||--o{ Fraud_Audit_Log : performs
```

- Containment_Request(request_id PK, investigation_id FK, transaction_id FK, original_amount, account_number FK, maker_id FK, action, amount, target_id FK, reason, created_at, status, version, idem). Unique maker and key. Immutable intent. IDs match existing INT UNSIGNED case/user and BIGINT UNSIGNED account and transaction keys.
- Action_Approval(request_id PK/FK, checker_id FK, decision, reason, decided_at). Shared PK enforces one final decision. Cancellation needs no approval.
- Response_Position(open_id PK/FK, restricted_account FK XOR held_transaction FK, activated_at, closed_by unique FK, closed_at). One common lifetime. Generated nullable keys enforce exclusivity. A closing request targets a position, so add that FK after both tables exist.
- Fraud_Audit_Log(audit_id PK, request_id FK, actor_id FK, event, previous_state, new_state, reason, occurred_at). The request identifies the entity and its case. Follow target_id for settlement. No arbitrary entity ID.
- 1NF uses scalar columns, 2NF uses single-column primary keys, 3NF separates proposals, decisions, effects and events. The two resource keys identify actual effects and enforce cross-case exclusivity. Reasons and the transaction/amount observed at submission are point-in-time evidence. Snapshot fields and materialized status require controlled maintenance. See the [normalization review](FRAUD_RESPONSE_CODE_REVIEW.md). Derive totals, current position state and recovery records via joins instead of maintaining duplicate balances. The closing decision supplies performer, time and reason. No partial settlements in this MVP.

## State machines
```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> REJECTED
    PENDING --> CANCELLED
    PENDING --> APPROVED
    APPROVED --> EXECUTED
```
Approval and execution share a commit. APPROVED appears in the decision and journal. The committed request becomes EXECUTED.
```mermaid
stateDiagram-v2
    [*] --> ACTIVE : approved opening
    ACTIVE --> RELEASED : approved release
    ACTIVE --> RECOVERED : approved recovery of hold
```

## API contract
Under /api/v1/containment GET summary, requests, requests/{id}, holds, restrictions, recoveries, audit, cases/{id}/timeline and cases/{id}/state?as_of=UTC. Collections use limit and offset, filters by case, account, request, status, actor, event or date where applicable. POST requests accepts investigation_id, account_number, action, conditional amount/target_id, reason and idem. POST requests/{id}/approve, /reject or /cancel accepts version and reason. Return generated request ID on writes. Disabled or absent 404, unauthorized 401, forbidden 403, stale or duplicate 409, malformed 422, unavailable 503.

## Transactions and temporal semantics
Use READ COMMITTED. Lock the pending request on decisions, then case, linked alert/transaction and sender, then existing position. Keep the case stable with shared locks and serialize competitors on the sender before checking capacity. Revalidate on execution. Maker keys handle submission retries. One decision PK and version-checked final update guard against duplicate execution and lost updates. Roll back exceptions, deadlocks and lock timeouts. Return conflict and require refresh before retry. Neither procedure commits. The service uses FOR SHARE on the case join, calls sp_lock_response_sender for exclusive serialization and reads any matching position FOR SHARE. Only the application appends audit rows in the same transaction. Durable commit depends on InnoDB configuration.

UTC DATETIME(6) event time after acquiring locks, ordered by audit ID on ties. As-of means effective event time, not binlog commit time. Reconstruct a case from its ordered prefix, including requests that were pending then. Index case/account and request/time paths. Coverage starts on deployment. No fabricated history. Deny update/delete of evidence with triggers and grants. Administrators remain trusted.

## Verification and rollout
Mock connector access throughout pytest. Verify SQL parameters, role and state rules, failure rollback, event ordering and preview isolation. Only an owner-authorized disposable MySQL environment can prove locking and routine behavior. Verify distribution (previously reported 26.10.0), InnoDB, keys, privileges and two separate users before trial. Run preflight, 005, validation and concurrency tests there in order. DDL implicitly commits. Back up and rehearse destructive reversal separately. Enable both flags only after acceptance. Keep the shared host untouched during development.
