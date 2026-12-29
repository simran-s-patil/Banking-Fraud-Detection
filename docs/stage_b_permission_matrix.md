# Revised Stage B RBAC Permission Matrix (3-Role Model)

**Application Roles (3):**
1. `CUSTOMER` — ordinary banking user (own account & transaction data only, enforced by backend ownership check via `users.customer_id`).
2. `BANK_MANAGER` — manages users, approves/rejects registrations, monitors overall fraud activity, and accesses audit logs.
3. `FRAUD_ANALYST` — investigates flagged transactions, accesses ML/graph/hybrid/SHAP explainability, runs scoring, and updates alert/investigation findings.

**Legacy Role Compatibility (Zero DB Data Loss):**
- Existing `users.role` values `'Analyst'` and `'Investigator'` remain untouched in the database and map to `'FRAUD_ANALYST'` in `backend/permissions.py`.
- Unused enterprise roles (`SUPER_ADMIN`, `SECURITY_ANALYST`, `AUDITOR`) are not used by the application (denied by default in `backend/permissions.py`).

**Public Routes (Only 5):** `GET /api/v1/health`, `POST /api/v1/auth/login`, `POST /api/v1/auth/register`, `POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password` (plus optional `POST /api/v1/auth/demo-login` when `DEMO_MODE=true`).

| Status | HTTP Method | API Route | Permission / Rule | CSRF | CUSTOMER | BANK_MANAGER | FRAUD_ANALYST | Analyst / Investigator (legacy → FRAUD_ANALYST) |
|---|---|---|---|---|---|---|---|---|
| Existing | `GET` | `/api/v1/health` | Public allowlist (no `mysql_version`) | N/A | Public | Public | Public | Public |
| Existing | `POST` | `/api/v1/auth/login` | Public allowlist (rate-limited + lockout) | No | Public | Public | Public | Public |
| Planned (Stage B) | `POST` | `/api/v1/auth/register` | Public allowlist (creates `CUSTOMER` with `PENDING_APPROVAL`) | No | Public | Public | Public | Public |
| Planned (Stage B) | `POST` | `/api/v1/auth/forgot-password` | Public allowlist (generic non-enumerating) | No | Public | Public | Public | Public |
| Planned (Stage B) | `POST` | `/api/v1/auth/reset-password` | Public allowlist (one-time 30m token) | No | Public | Public | Public | Public |
| Planned (Stage B) | `POST` | `/api/v1/auth/demo-login` | Public allowlist (`DEMO_MODE=true` only; real demo users) | No | Public | Public | Public | Public |
| Existing | `GET` | `/api/v1/auth/me` | Authenticated (`get_current_session`) | N/A | Yes | Yes | Yes | Yes |
| Existing | `POST` | `/api/v1/auth/logout` | Authenticated + `require_csrf` | Yes | Yes | Yes | Yes | Yes |
| Planned (Stage B) | `GET` | `/api/v1/customer/me/overview` | `customer_self:read` (scoped to `user.customer_id`) | N/A | Yes (own only) | No | No | No |
| Planned (Stage B) | `GET` | `/api/v1/customer/me/transactions` | `customer_self:read` (scoped to `user.customer_id`) | N/A | Yes (own only) | No | No | No |
| Planned (Stage B) | `GET` | `/api/v1/customer/me/transactions/{transaction_id}` | `customer_self:read` (ownership verified; 403/404 otherwise) | N/A | Yes (own only) | No | No | No |
| Existing | `GET` | `/api/v1/overview/metrics` | `overview:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/overview/analytics` | `overview:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/transactions` | `transactions:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/transactions/{transaction_id}` | `transactions:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/customers` | `customers:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/customers/{customer_id}` | `customers:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/alerts` | `alerts:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/alerts/{alert_id}` | `alerts:read` | N/A | No | Yes | Yes | Yes |
| Existing | `POST` | `/api/v1/alerts/generate` | `alerts:review` + `require_csrf` | Yes | No | No | Yes | Yes |
| Existing | `PATCH` | `/api/v1/alerts/{alert_id}/status` | `alerts:review` + `require_csrf` | Yes | No | No | Yes | Yes |
| Existing | `GET` | `/api/v1/investigations` | `investigations:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/investigations/{investigation_id}` | `investigations:read` | N/A | No | Yes | Yes | Yes |
| Existing | `POST` | `/api/v1/investigations` | `investigations:manage` + `require_csrf` | Yes | No | No | Yes | Yes |
| Existing | `PATCH` | `/api/v1/investigations/{investigation_id}` | `investigations:manage` + `require_csrf` | Yes | No | No | Yes | Yes |
| Existing | `GET` | `/api/v1/scoring/models` | `scoring:run` | N/A | No | No | Yes | Yes |
| Existing | `POST` | `/api/v1/scoring/run` | `scoring:run` + `require_csrf` | Yes | No | No | Yes | Yes |
| Existing | `POST` | `/api/v1/transactions/{transaction_id}/score` | `scoring:run` + `require_csrf` | Yes | No | No | Yes | Yes |
| Existing | `GET` | `/api/v1/graph/overview` | `graph:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/graph/accounts/{account_number}` | `graph:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/graph/accounts/{account_number}/neighbors` | `graph:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/graph/clusters` | `graph:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/graph/suspicious-patterns` | `graph:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/graph/transactions/{transaction_id}` | `graph:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/hybrid/transactions/{transaction_id}` | `hybrid:read` | N/A | No | Yes | Yes | Yes |
| Existing | `GET` | `/api/v1/explainability/transactions/{transaction_id}` | `explain:read` | N/A | No | No | Yes | Yes |
| Existing | `GET` | `/api/v1/explainability/global` | `explain:read` | N/A | No | No | Yes | Yes |
| Planned (Stage B) | `GET` | `/api/v1/admin/users` | `users:manage` | N/A | No | Yes | No | No |
| Planned (Stage B) | `POST` | `/api/v1/admin/users/{user_id}/approve` | `users:manage` + `require_csrf` | Yes | No | Yes | No | No |
| Planned (Stage B) | `POST` | `/api/v1/admin/users/{user_id}/reject` | `users:manage` + `require_csrf` | Yes | No | Yes | No | No |
| Planned (Stage B) | `PATCH` | `/api/v1/admin/users/{user_id}/role` | `users:manage` + `require_csrf` | Yes | No | Yes | No | No |
| Planned (Stage B) | `PATCH` | `/api/v1/admin/users/{user_id}/status` | `users:manage` + `require_csrf` | Yes | No | Yes | No | No |
| Planned (Stage B) | `POST` | `/api/v1/admin/users/{user_id}/reset-token` | `users:manage` + `require_csrf` | Yes | No | Yes | No | No |
| Planned (Stage B) | `GET` | `/api/v1/admin/roles` | `users:manage` | N/A | No | Yes | No | No |
| Planned (Stage B) | `GET` | `/api/v1/admin/audit-logs` | `audit:read` | N/A | No | Yes | No | No |
| Planned (Stage B) | `GET` | `/api/v1/admin/audit-logs/verify` | `audit:read` | N/A | No | Yes | No | No |
