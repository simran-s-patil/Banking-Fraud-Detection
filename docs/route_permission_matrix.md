# Route-by-Route Authorization & Permission Matrix (Actual Current Implementation)

**Inspected Source:** `backend/main.py` (all 30 routes), `backend/auth_service.py`  
**Audit Date:** 2026-12-24

## 1. Current Route Permission Matrix

> **Note:** In the current Stage A codebase, `users.role` (`Analyst`, `Investigator`) is stored and returned by `/api/v1/auth/me`, but **no RBAC role check is enforced on any route yet** (all authenticated routes treat `Analyst` and `Investigator` identically). The proposed Stage B RBAC matrix is documented separately in `docs/stage_b_permission_matrix.md`.

| HTTP Method | API Route | Authentication Required | Admin | User | Analyst | Other Roles | Authorization Mechanism |
|---|---|---|---|---|---|---|---|
| `POST` | `/api/v1/auth/login` | No (Public) | Allowed | Allowed | Allowed | Allowed | Public + `login_rate_limiter.check` (`backend/main.py:51-79`) |
| `GET` | `/api/v1/auth/me` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_session)` (`backend/main.py:82-88`) |
| `POST` | `/api/v1/auth/logout` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(require_csrf)` (`backend/main.py:91-99`) |
| `GET` | `/api/v1/health` | No (Public) | Allowed | Allowed | Allowed | Allowed | None — **exposes `mysql_version`** (`backend/main.py:102-124`) |
| `GET` | `/api/v1/overview/metrics` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:127`) |
| `GET` | `/api/v1/overview/analytics` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:214`) |
| `GET` | `/api/v1/transactions` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:276`) |
| `GET` | `/api/v1/transactions/{transaction_id}` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:330`) |
| `GET` | `/api/v1/customers` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:360`) |
| `GET` | `/api/v1/customers/{customer_id}` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:405`) |
| `GET` | `/api/v1/alerts` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:433`) |
| `POST` | `/api/v1/alerts/generate` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(require_csrf)` (`backend/main.py:466`) |
| `GET` | `/api/v1/alerts/{alert_id}` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:480`) |
| `PATCH` | `/api/v1/alerts/{alert_id}/status` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(require_csrf)` (`backend/main.py:499`) |
| `GET` | `/api/v1/investigations` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:515`) |
| `GET` | `/api/v1/investigations/{investigation_id}` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:548`) |
| `POST` | `/api/v1/investigations` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(require_csrf)` (`backend/main.py:567`) |
| `PATCH` | `/api/v1/investigations/{investigation_id}` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(require_csrf)` (`backend/main.py:587`) |
| `GET` | `/api/v1/scoring/models` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:609`) |
| `POST` | `/api/v1/scoring/run` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(require_csrf)` (`backend/main.py:619`) |
| `POST` | `/api/v1/transactions/{transaction_id}/score` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(require_csrf)` (`backend/main.py:639`) |
| `GET` | `/api/v1/graph/overview` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:663`) |
| `GET` | `/api/v1/graph/accounts/{account_number}` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:685`) |
| `GET` | `/api/v1/graph/accounts/{account_number}/neighbors` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:712`) |
| `GET` | `/api/v1/graph/clusters` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:740`) |
| `GET` | `/api/v1/graph/suspicious-patterns` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:764`) |
| `GET` | `/api/v1/graph/transactions/{transaction_id}` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:790`) |
| `GET` | `/api/v1/hybrid/transactions/{transaction_id}` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:815`) |
| `GET` | `/api/v1/explainability/transactions/{transaction_id}` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:844`) |
| `GET` | `/api/v1/explainability/global` | Yes | Allowed | N/A | Allowed | Allowed | `Depends(get_current_user)` (`backend/main.py:878`) |

## 2. Security Verification Findings
1. **Missing authentication dependencies:** None on operational routes (all 28 non-login/non-health routes use `get_current_session`, `get_current_user`, or `require_csrf`).
2. **Missing role checks:** **FINDING (High)** — `users.role` is never checked in any route dependency; `Analyst` and `Investigator` have identical privileges.
3. **Disabled/inactive accounts:** `get_session_with_user` checks `if not bool(row["is_active"]): return None` (`backend/auth_service.py:291-292`).
4. **Sensitive data in responses:** **FINDING (Medium)** — `GET /api/v1/health` exposes `mysql_version`, and 20+ endpoints in `backend/main.py` return raw `f"...: {exc}"` in HTTP 500 responses.
5. **SQL injection:** Parameterized `%s` queries are used throughout `backend/*_service.py`.
