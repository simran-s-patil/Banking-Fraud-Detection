# Sentinel – Banking Transaction and Fraud Detection System

An academic database management, machine learning, and enterprise fraud intelligence application developed for the **DBMS Course (CD252IA)** at **RV College of Engineering**, Bengaluru.

---

## Project Team

- **Sharvani Mysoremath** (1RV24CI113)
- **Janvi S Hegde** (1RV24CI145)
- **Simran S Patil** (1RV24CI146)

---

## Architecture & Technology Stack

- **Database Engine:** MySQL (`banking_fraud_detection`, InnoDB, `utf8mb4`)
  - Core tables: `Customer`, `AccountType`, `Account`, `TransactionType`, `Merchant`, `Transaction`, `Fraud_Alert`, `Investigation`
  - Auth tables (`database/migrations/001_add_users_table.sql`): `users`, `auth_sessions`
  - Model tracking (`database/migrations/002_add_model_version_to_transaction.sql`): `Transaction.ModelVersion`
- **Backend API:** Python 3.11+, FastAPI, `mysql-connector-python`, `argon2-cffi`, `python-dotenv`, Uvicorn
- **Machine Learning Pipeline (`ml/`):** pandas, NumPy, scikit-learn (`1.8.0`), joblib (`1.5.3`) — Logistic Regression & Random Forest pipelines + training-derived `merchant_risk_rate` mapping (`ml/models/merchant_risk_rate_disposable_33070.json`)
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, Axios, Recharts, Lucide Icons

---

## Local Setup & Running the Application

### 1. Database Setup & Migrations

Ensure MySQL is running and execute in order:

```sql
SOURCE database/schema.sql;
SOURCE database/master_data.sql;
SOURCE database/upgrade_existing_schema.sql;
SOURCE database/seed_data.sql;
SOURCE database/migrations/001_add_users_table.sql;
SOURCE database/migrations/002_add_model_version_to_transaction.sql;
```

### 2. Environment Variables (`.env`)

Create or verify `.env` in the repository root (never commit secrets):

```env
BANKING_DB_HOST='127.0.0.1'
BANKING_DB_PORT='3306'
BANKING_DB_USER='<your-mysql-user>'
BANKING_DB_PASSWORD='<your-mysql-password>'
BANKING_DB_NAME='banking_fraud_detection'
BANKING_DB_ALLOW_LOCAL='1'
AUTH_SECRET_KEY='<at-least-32-character-random-secret>'
# Optional:
# AUTH_SESSION_TTL_MINUTES='60'
# AUTH_COOKIE_SECURE='false'
```

### 3. Python Virtual Environment & Analyst Account

```bash
# Install backend + ML dependencies in ./venv
./venv/bin/pip install -r ml/requirements.txt

# Provision an Analyst or Investigator user (Argon2id hashed)
./venv/bin/python -m backend.create_user
```

### 4. Start Backend & Frontend Locally

Terminal 1 — FastAPI backend (`http://127.0.0.1:8000`):

```bash
./venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

Terminal 2 — React/Vite frontend (`http://localhost:5173`, proxies `/api` to `http://localhost:8000`):

```bash
npm --prefix frontend install
npm --prefix frontend run dev
```

### 5. Running Tests & Builds

```bash
# Backend unit & API route tests
./venv/bin/pytest -v

# Frontend TypeScript check and production build
npm --prefix frontend run type-check
npm --prefix frontend run build
```

---

## API Reference (`/api/v1`)

All endpoints except `/api/v1/health` and `/api/v1/auth/login` require a valid `HttpOnly` signed session cookie (`bfd_session`). All state-changing endpoints (`POST`, `PATCH`) also require the `X-CSRF-Token` header returned by `/api/v1/auth/login` or `/api/v1/auth/me`.

### Authentication & Health
- `GET /api/v1/health` — Public API and MySQL connectivity health check.
- `POST /api/v1/auth/login` — Authenticate with `identifier` (username or email) and `password`; sets `HttpOnly` `bfd_session` cookie and returns `{ user, csrf_token, expires_at }`.
- `GET /api/v1/auth/me` — Rehydrate active user and `csrf_token`.
- `POST /api/v1/auth/logout` — Revoke server-side session and clear cookie (requires CSRF).

### Overview Dashboard
- `GET /api/v1/overview/metrics` — Aggregate counts (`total_transactions`, `total_customers`, `fraudulent_transactions`, `legitimate_transactions`, `scored_transactions`, `unscored_transactions`, `fraud_rate`, `high_risk_transactions`, `open_alerts`).
- `GET /api/v1/overview/analytics` — `risk_distribution`, `channel_breakdown`, `alert_breakdown`, `investigation_breakdown`, and monthly `transaction_trends`.

### Transactions & ML Scoring
- `GET /api/v1/transactions` — Filter by `transaction_id`, `account_number`, `date_from`, `date_to`, `min_amount`, `max_amount`, `risk_status`, `fraud_prediction`, `transaction_type`, with `limit` and `offset`; returns `{ transactions, count, total, limit, offset }`.
- `GET /api/v1/transactions/{transaction_id}` — Detailed transaction record (channel, merchant, device/IP/location/token, ML score/prediction/risk/model version) and prior sender history.
- `GET /api/v1/scoring/models` — List available trained ML models, thresholds, and validation/test metrics.
- `POST /api/v1/scoring/run` — Score unscored transactions (or specified `transaction_ids`, with optional `rescore` and `auto_create_alerts`). Uses strictly prior sender history and training-derived `merchant_risk_rate`. Requires CSRF.
- `POST /api/v1/transactions/{transaction_id}/score` — Score or explicitly rescore a single transaction. Requires CSRF.

### Customers
- `GET /api/v1/customers` — Filter by `search` (name/email/phone), `customer_id`, `account_number`, `account_type`, `min_balance`, `max_balance`, `limit`, `offset`; returns `{ customers, count, total, limit, offset }`.
- `GET /api/v1/customers/{customer_id}` — Customer profile, linked accounts, and paginated associated transaction history.

### Fraud Alerts
- `GET /api/v1/alerts` — List alerts filtered by `review_status`, `risk_status`, `limit`, `offset`; returns `{ alerts, count, total, limit, offset }`.
- `GET /api/v1/alerts/{alert_id}` — Single alert with linked transaction and investigation reference.
- `POST /api/v1/alerts/generate` — Idempotently generate `Fraud_Alert` rows for scored `FRAUDULENT`/`HIGH`-risk transactions without existing alerts. Requires CSRF.
- `PATCH /api/v1/alerts/{alert_id}/status` — Transition `ReviewStatus` (`OPEN`, `UNDER_REVIEW`, `FALSE_POSITIVE`, `CONFIRMED_FRAUD`, `CLOSED`). Requires CSRF.

### Investigations
- `GET /api/v1/investigations` — List investigations filtered by `resolution_status`, `outcome`, `limit`, `offset`.
- `GET /api/v1/investigations/{investigation_id}` — Detailed investigation with linked alert and transaction data.
- `POST /api/v1/investigations` — Create an investigation for an alert (moves `OPEN` alert to `UNDER_REVIEW`). Requires CSRF.
- `PATCH /api/v1/investigations/{investigation_id}` — Update `notes`, `outcome`, `resolution_status`, and optional `resolution_date`; enforces `chk_investigation_resolution` and syncs linked alert status upon resolution. Requires CSRF.

### Graph-Based Fraud Intelligence & Hybrid Risk Assessment
- `GET /api/v1/graph/overview` — Global NetworkX directed weighted graph topology (`node_count`, `edge_count`, components, communities, cycles, top PageRank accounts).
- `GET /api/v1/graph/accounts/{account_number}` — Account centrality, degrees, weighted flows, repeated counterparties, and explainable structural pattern indicators.
- `GET /api/v1/graph/accounts/{account_number}/neighbors` — 1-hop or 2-hop ego-network nodes (`ACCOUNT`, `EXTERNAL_UPI`, `MERCHANT`) and directed weighted edges.
- `GET /api/v1/graph/clusters` — Detected transaction communities ranked by flagged exposure and volume.
- `GET /api/v1/graph/suspicious-patterns` — Explainable suspicious account patterns (`HIGH_FAN_OUT`, `HIGH_FAN_IN`, `POTENTIAL_MULE_RELAY`, `CIRCULAR_TRANSFER`, `REPEATED_RAPID_TRANSFERS`, `FLAGGED_NEIGHBOR_EXPOSURE`).
- `GET /api/v1/graph/transactions/{transaction_id}` — Strictly prior-only temporal graph risk indicators for one transaction.
- `GET /api/v1/hybrid/transactions/{transaction_id}` — Combined explainable assessment returning separate ML fraud probability, behavioural anomaly indicators, graph risk indicators, and weighted hybrid risk score.

---

## Academic Integrity & Data Ethics

This project uses exclusively **synthetically generated data** (`data_generation/`). Fraud probabilities and alerts serve as investigative review signals (`NFR-12`) rather than conclusive proof of fraud.
