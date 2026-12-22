# SENTINEL_AUDIT.md — Phase 0 Read-Only Audit

**Target Repository:** `~/Desktop/Banking-Fraud-Detection`  
**Audit Date:** 2026-12-21  
**Mode:** Strictly read-only (no code edits, no package installs, no migrations, no training/scoring, no test execution, no `.env`/secret printing, no PII rows queried).

---

## 1. Git Status, Branch, Folder Structure, API Routes & Auth Checks

### Git Branch & Status
- **Active branch:** `feature/person1-react-frontend`
- **Local branches:** `feature/person1-backend`, `feature/person1-react-frontend`, `main`
- **Modified (unstaged):**
  - `README.md`
  - `backend/alert_service.py`, `backend/investigation_service.py`, `backend/main.py`, `backend/scoring_service.py`, `backend/transaction_service.py`
  - `docs/PHASE_TRACKER.md`
  - `ml/features.py`, `ml/train.py`
  - `tests/test_alert_service.py`, `tests/test_investigation_service.py`, `tests/test_scoring_service.py`
- **Untracked:**
  - `DESIGN.md`, `STITCH_SCREEN_MAPPING.md`, `pytest.ini`
  - `backend/auth_service.py`, `backend/create_user.py`, `backend/customer_service.py`, `backend/graph_service.py`, `backend/hybrid_risk_service.py`, `backend/overview_service.py`, `backend/query_service.py`
  - `database/migrations/`
  - `frontend/`
  - `ml/graph_features.py`, `ml/models/merchant_risk_rate_disposable_33070.json`
  - `tests/test_api_routes.py`, `tests/test_auth.py`, `tests/test_graph_service.py`, `tests/test_query_customer_ml.py`

### Folder Structure (Top-Level)
- `backend/` — FastAPI app (`main.py`), DB connector (`db_connection.py`), auth (`auth_service.py`, `create_user.py`), domain services (`alert_service.py`, `customer_service.py`, `graph_service.py`, `hybrid_risk_service.py`, `investigation_service.py`, `overview_service.py`, `query_service.py`, `scoring_service.py`, `transaction_service.py`).
- `data_generation/` — Phase 2 synthetic data generator (`config.py`, `generate_data.py`, `validate_data.py`, `output/`).
- `database/` — SQL schema (`schema.sql`), `master_data.sql`, `seed_data.sql`, `verification.sql`, `validate_seed_data.sql`, `inspect_environment.sql`, `migrations/`.
- `docs/` — Original 4 source documents + Phase 1–3 design/tracker docs.
- `frontend/` — React + Vite + TypeScript + Tailwind SPA (`src/`, `dist/`).
- `ml/` — Phase 3 ML pipeline (`db.py`, `data_extraction.py`, `features.py`, `graph_features.py`, `splits.py`, `evaluate.py`, `eda.py`, `train.py`, `models/`, `experiments/`, `data/`).
- `tests/` — Pytest unit/API test suite (`pytest.ini`, 8 test files).

### API Routes & Auth Checks (`backend/main.py`)
All routes are defined in `backend/main.py`:

| Method & Path | Line | Auth Dependency | CSRF Check | Role Check |
|---|---|---|---|---|
| `POST /api/v1/auth/login` | `backend/main.py:51` | None (rate-limited by `login_rate_limiter`) | None | None |
| `GET /api/v1/auth/me` | `backend/main.py:82` | `Depends(get_current_session)` | N/A (GET) | None |
| `POST /api/v1/auth/logout` | `backend/main.py:91` | `Depends(require_csrf)` (implies `get_current_session`) | Yes (`X-CSRF-Token`) | None |
| `GET /api/v1/health` | `backend/main.py:102` | **None** (public health check) | N/A (GET) | None |
| `GET /api/v1/overview/metrics` | `backend/main.py:127` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/overview/analytics` | `backend/main.py:214` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/transactions` | `backend/main.py:276` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/transactions/{transaction_id}` | `backend/main.py:330` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/customers` | `backend/main.py:360` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/customers/{customer_id}` | `backend/main.py:405` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/alerts` | `backend/main.py:433` | `Depends(get_current_user)` | N/A (GET) | None |
| `POST /api/v1/alerts/generate` | `backend/main.py:466` | `Depends(require_csrf)` | Yes (`X-CSRF-Token`) | None |
| `GET /api/v1/alerts/{alert_id}` | `backend/main.py:480` | `Depends(get_current_user)` | N/A (GET) | None |
| `PATCH /api/v1/alerts/{alert_id}/status` | `backend/main.py:499` | `Depends(require_csrf)` | Yes (`X-CSRF-Token`) | None |
| `GET /api/v1/investigations` | `backend/main.py:515` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/investigations/{investigation_id}` | `backend/main.py:548` | `Depends(get_current_user)` | N/A (GET) | None |
| `POST /api/v1/investigations` | `backend/main.py:567` | `Depends(require_csrf)` | Yes (`X-CSRF-Token`) | None |
| `PATCH /api/v1/investigations/{investigation_id}` | `backend/main.py:587` | `Depends(require_csrf)` | Yes (`X-CSRF-Token`) | None |
| `GET /api/v1/scoring/models` | `backend/main.py:609` | `Depends(get_current_user)` | N/A (GET) | None |
| `POST /api/v1/scoring/run` | `backend/main.py:619` | `Depends(require_csrf)` | Yes (`X-CSRF-Token`) | None |
| `POST /api/v1/transactions/{transaction_id}/score` | `backend/main.py:639` | `Depends(require_csrf)` | Yes (`X-CSRF-Token`) | None |
| `GET /api/v1/graph/overview` | `backend/main.py:663` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/graph/accounts/{account_number}` | `backend/main.py:685` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/graph/accounts/{account_number}/neighbors` | `backend/main.py:712` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/graph/clusters` | `backend/main.py:740` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/graph/suspicious-patterns` | `backend/main.py:764` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/graph/transactions/{transaction_id}` | `backend/main.py:790` | `Depends(get_current_user)` | N/A (GET) | None |
| `GET /api/v1/hybrid/transactions/{transaction_id}` | `backend/main.py:815` | `Depends(get_current_user)` | N/A (GET) | None |

---

## 2. Database Schema (`SHOW CREATE TABLE`), Triggers, Row Counts & Migration Method

### Live Row Counts (Read-Only `SELECT COUNT(*)`)
1. `Customer`: **500**
2. `AccountType`: **2**
3. `Account`: **800**
4. `TransactionType`: **2**
5. `Merchant`: **60**
6. `Transaction`: **20,000**
7. `Fraud_Alert`: **25**
8. `Investigation`: **1**
9. `users`: **1**
10. `auth_sessions`: **17**

### `SHOW CREATE TABLE` (All 10 Live Tables)

<details>
<summary>Click to expand exact SHOW CREATE TABLE output from live MySQL</summary>

```sql
CREATE TABLE `Account` (
  `AccountNumber` bigint unsigned NOT NULL AUTO_INCREMENT,
  `CustomerID` int unsigned NOT NULL,
  `AccountTypeID` int unsigned NOT NULL,
  `Balance` decimal(15,2) NOT NULL DEFAULT '0.00',
  `AccountStatus` enum('ACTIVE','DORMANT','FROZEN','CLOSED') NOT NULL DEFAULT 'ACTIVE',
  `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`AccountNumber`),
  KEY `idx_account_customer` (`CustomerID`),
  KEY `idx_account_accounttype` (`AccountTypeID`),
  CONSTRAINT `fk_account_accounttype` FOREIGN KEY (`AccountTypeID`) REFERENCES `AccountType` (`AccountTypeID`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_account_customer` FOREIGN KEY (`CustomerID`) REFERENCES `Customer` (`CustomerID`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_account_balance_nonnegative` CHECK ((`Balance` >= 0))
) ENGINE=InnoDB AUTO_INCREMENT=100000000817 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `AccountType` (
  `AccountTypeID` int unsigned NOT NULL AUTO_INCREMENT,
  `TypeName` varchar(30) NOT NULL,
  `Description` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`AccountTypeID`),
  UNIQUE KEY `uq_accounttype_name` (`TypeName`)
) ENGINE=InnoDB AUTO_INCREMENT=52 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `Customer` (
  `CustomerID` int unsigned NOT NULL AUTO_INCREMENT,
  `FirstName` varchar(50) NOT NULL,
  `LastName` varchar(50) NOT NULL,
  `DateOfBirth` date NOT NULL,
  `Email` varchar(100) NOT NULL,
  `Phone` varchar(15) NOT NULL,
  `Address` varchar(255) DEFAULT NULL,
  `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`CustomerID`),
  UNIQUE KEY `uq_customer_email` (`Email`),
  UNIQUE KEY `uq_customer_phone` (`Phone`)
) ENGINE=InnoDB AUTO_INCREMENT=511 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `Fraud_Alert` (
  `AlertID` int unsigned NOT NULL AUTO_INCREMENT,
  `TransactionID` bigint unsigned NOT NULL,
  `AlertDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `RiskScoreAtAlert` decimal(5,4) DEFAULT NULL,
  `AlertReason` varchar(255) DEFAULT NULL,
  `ReviewStatus` enum('OPEN','UNDER_REVIEW','FALSE_POSITIVE','CONFIRMED_FRAUD','CLOSED') NOT NULL DEFAULT 'OPEN',
  PRIMARY KEY (`AlertID`),
  UNIQUE KEY `uq_alert_transaction` (`TransactionID`),
  KEY `idx_alert_reviewstatus` (`ReviewStatus`),
  CONSTRAINT `fk_alert_transaction` FOREIGN KEY (`TransactionID`) REFERENCES `Transaction` (`TransactionID`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_alert_riskscore_range` CHECK (((`RiskScoreAtAlert` is null) or ((`RiskScoreAtAlert` >= 0) and (`RiskScoreAtAlert` <= 1))))
) ENGINE=InnoDB AUTO_INCREMENT=77 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `Investigation` (
  `InvestigationID` int unsigned NOT NULL AUTO_INCREMENT,
  `AlertID` int unsigned NOT NULL,
  `InvestigatorName` varchar(100) NOT NULL,
  `StartDate` date NOT NULL,
  `ResolutionDate` date DEFAULT NULL,
  `Notes` text,
  `Outcome` enum('PENDING','CONFIRMED_FRAUD','FALSE_POSITIVE','INCONCLUSIVE') NOT NULL DEFAULT 'PENDING',
  `ResolutionStatus` enum('OPEN','IN_PROGRESS','RESOLVED') NOT NULL DEFAULT 'OPEN',
  PRIMARY KEY (`InvestigationID`),
  UNIQUE KEY `uq_investigation_alert` (`AlertID`),
  CONSTRAINT `fk_investigation_alert` FOREIGN KEY (`AlertID`) REFERENCES `Fraud_Alert` (`AlertID`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_investigation_dates` CHECK (((`ResolutionDate` is null) or (`ResolutionDate` >= `StartDate`))),
  CONSTRAINT `chk_investigation_resolution` CHECK ((((`ResolutionStatus` = _utf8mb4'RESOLVED') and (`ResolutionDate` is not null) and (`Outcome` <> _utf8mb4'PENDING')) or ((`ResolutionStatus` <> _utf8mb4'RESOLVED') and (`ResolutionDate` is null))))
) ENGINE=InnoDB AUTO_INCREMENT=53 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `Merchant` (
  `MerchantID` int unsigned NOT NULL AUTO_INCREMENT,
  `MerchantName` varchar(100) NOT NULL,
  `Category` varchar(50) DEFAULT NULL,
  `Location` varchar(150) DEFAULT NULL,
  `Website` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`MerchantID`)
) ENGINE=InnoDB AUTO_INCREMENT=103 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `Transaction` (
  `TransactionID` bigint unsigned NOT NULL AUTO_INCREMENT,
  `TransactionTimestamp` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `Amount` decimal(15,2) NOT NULL,
  `Status` enum('PENDING','SUCCESS','FAILED','REVERSED') NOT NULL DEFAULT 'PENDING',
  `SenderAccountNumber` bigint unsigned NOT NULL,
  `ReceiverAccountNumber` bigint unsigned DEFAULT NULL,
  `ReceiverUPIID` varchar(100) DEFAULT NULL,
  `TransactionTypeID` int unsigned NOT NULL,
  `MerchantID` int unsigned DEFAULT NULL,
  `DeviceID` varchar(100) DEFAULT NULL,
  `IPAddress` varchar(45) DEFAULT NULL,
  `Location` varchar(150) DEFAULT NULL,
  `CardReferenceToken` varchar(100) DEFAULT NULL,
  `FraudScore` decimal(5,4) DEFAULT NULL,
  `FraudPrediction` enum('LEGITIMATE','FRAUDULENT') DEFAULT NULL,
  `RiskStatus` enum('NOT_SCORED','LOW','MEDIUM','HIGH') NOT NULL DEFAULT 'NOT_SCORED',
  `ModelVersion` varchar(64) DEFAULT NULL,
  `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`TransactionID`),
  KEY `idx_txn_sender` (`SenderAccountNumber`),
  KEY `idx_txn_receiver` (`ReceiverAccountNumber`),
  KEY `idx_txn_type` (`TransactionTypeID`),
  KEY `idx_txn_merchant` (`MerchantID`),
  KEY `idx_txn_timestamp` (`TransactionTimestamp`),
  KEY `idx_txn_riskstatus` (`RiskStatus`),
  KEY `idx_txn_status` (`Status`),
  CONSTRAINT `fk_txn_merchant` FOREIGN KEY (`MerchantID`) REFERENCES `Merchant` (`MerchantID`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_txn_receiver` FOREIGN KEY (`ReceiverAccountNumber`) REFERENCES `Account` (`AccountNumber`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_txn_sender` FOREIGN KEY (`SenderAccountNumber`) REFERENCES `Account` (`AccountNumber`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_txn_type` FOREIGN KEY (`TransactionTypeID`) REFERENCES `TransactionType` (`TransactionTypeID`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_txn_amount_positive` CHECK ((`Amount` > 0)),
  CONSTRAINT `chk_txn_card_token_not_pan` CHECK (((`CardReferenceToken` is null) or (not(regexp_like(regexp_replace(`CardReferenceToken`,_utf8mb4'[^[:alnum:]]',_utf8mb4''),_utf8mb4'[[:digit:]]{12}'))))),
  CONSTRAINT `chk_txn_fraudscore_range` CHECK (((`FraudScore` is null) or ((`FraudScore` >= 0) and (`FraudScore` <= 1)))),
  CONSTRAINT `chk_txn_scoring_consistent` CHECK ((((`FraudScore` is null) and (`FraudPrediction` is null) and (`RiskStatus` = _utf8mb4'NOT_SCORED')) or ((`FraudScore` is not null) and (`FraudPrediction` is not null) and (`RiskStatus` <> _utf8mb4'NOT_SCORED')))),
  CONSTRAINT `chk_txn_sender_receiver_distinct` CHECK (((`ReceiverAccountNumber` is null) or (`ReceiverAccountNumber` <> `SenderAccountNumber`)))
) ENGINE=InnoDB AUTO_INCREMENT=20044 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `TransactionType` (
  `TransactionTypeID` int unsigned NOT NULL AUTO_INCREMENT,
  `TypeName` varchar(30) NOT NULL,
  `Description` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`TransactionTypeID`),
  UNIQUE KEY `uq_transactiontype_name` (`TypeName`)
) ENGINE=InnoDB AUTO_INCREMENT=52 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `users` (
  `user_id` int unsigned NOT NULL AUTO_INCREMENT,
  `username` varchar(50) NOT NULL,
  `email` varchar(100) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` enum('Analyst','Investigator') NOT NULL DEFAULT 'Analyst',
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB AUTO_INCREMENT=52 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `auth_sessions` (
  `session_id` char(64) NOT NULL,
  `user_id` int unsigned NOT NULL,
  `csrf_token` char(64) NOT NULL,
  `expires_at` datetime NOT NULL,
  `revoked_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`session_id`),
  KEY `idx_auth_sessions_user` (`user_id`),
  KEY `idx_auth_sessions_expires` (`expires_at`),
  CONSTRAINT `fk_auth_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

</details>

### `SHOW TRIGGERS`
Two `BEFORE` triggers exist on `Transaction`, both calling `sp_validate_transaction_category` (`database/schema.sql:242-295`):
1. `trg_txn_category_bi` (`BEFORE INSERT ON Transaction`)
2. `trg_txn_category_bu` (`BEFORE UPDATE ON Transaction`)

### Migration Method
- **Manual idempotent SQL scripts** (no Alembic, Flyway, or ORM migrations):
  - Core schema: `database/schema.sql` (uses `CREATE TABLE IF NOT EXISTS` and `CREATE PROCEDURE/TRIGGER IF NOT EXISTS` requiring MySQL 8.0.29+).
  - Upgrade scripts: `database/upgrade_existing_schema.sql` and `database/migrations/`:
    - `database/migrations/001_add_users_table.sql` (and `001_add_users_table_rollback.sql`)
    - `database/migrations/002_add_model_version_to_transaction.sql` (dynamic `information_schema.COLUMNS` check + `PREPARE`/`EXECUTE`).

---

## 3. Login, Session, Cookie, CSRF & Role Implementation

- **Password hashing:** Argon2id via `argon2.PasswordHasher()` (`backend/auth_service.py:22, 127-141`).
- **Login (`POST /api/v1/auth/login`, `backend/main.py:51-79`):**
  - Checks `login_rate_limiter` (`backend/auth_service.py:39-102`): in-memory sliding window (`5` attempts per `(client_ip, identifier)` and `15` per `client_ip` within `60s`).
  - Queries `users` by `username = %s OR email = %s` (`backend/auth_service.py:189-197`), verifies Argon2id hash and `is_active`, returning a generic error message on any failure (`backend/auth_service.py:205-212`).
- **Server-side sessions (`backend/auth_service.py:221-334`):**
  - `create_session()` generates `session_id = secrets.token_hex(32)` and `csrf_token = secrets.token_hex(32)`, inserts into `auth_sessions` with `expires_at = now + AUTH_SESSION_TTL_MINUTES` (default `60`, lines `115-124`).
  - `get_session_with_user()` joins `auth_sessions` and `users`, rejecting if `revoked_at IS NOT NULL`, `is_active` is false, or `expires_at <= utc_now` (`lines 255-298`).
  - `revoke_session()` sets `revoked_at` on logout (`lines 312-333`).
- **Cookie (`backend/auth_service.py:18, 144-167, 336-360`):**
  - Cookie name: `bfd_session`.
  - Value: `{session_id}.{hmac_sha256_hex}` signed with `AUTH_SECRET_KEY` (must be `>= 32` chars, `lines 105-112`).
  - Flags: `httponly=True`, `samesite="lax"`, `secure=(os.getenv("AUTH_COOKIE_SECURE", "false").lower() == "true")`, `path="/api"`.
- **CSRF (`backend/auth_service.py:19, 383-393`):**
  - `require_csrf` checks `X-CSRF-Token` header against `session["csrf_token"]` using `hmac.compare_digest` for `POST`, `PUT`, `PATCH`, `DELETE`.
  - Frontend (`frontend/src/api/client.ts:11-45`) keeps `csrfTokenInMemory` in JS memory (never `localStorage`/`sessionStorage`) and attaches `X-CSRF-Token` on mutating requests.
- **Role implementation:**
  - `ALLOWED_ROLES = ("Analyst", "Investigator")` (`backend/auth_service.py:20`, `backend/create_user.py:33`, `database/migrations/001_add_users_table.sql:15`).
  - User creation CLI (`backend/create_user.py`) validates and stores `role`, and `auth_me` / `Topbar.tsx:198` display it.
  - **No backend authorization / RBAC check exists anywhere:** `backend/main.py` never inspects `current_user["role"]` or `session["user"]["role"]` on any route.

---

## 4. Runtime ML Model, Naming, Features, Preprocessing, Calibration, Threshold & Sklearn Version

- **Model file loaded at runtime:**
  - `backend/scoring_service.py:23, 27-33`: `DEFAULT_MODEL_KEY = "random_forest_full_disposable_33070"`, loading:
    - Pipeline: `ml/models/random_forest_full_disposable_33070.joblib`
    - Sidecar: `ml/models/random_forest_full_disposable_33070.json`
    - Merchant risk map: `ml/models/merchant_risk_rate_disposable_33070.json`
  - (`MODEL_REGISTRY` also whitelists `logistic_regression_full_disposable_33070` and two ablation models.)
- **Why it is named `random_forest_full_disposable_33070`:**
  - `ml/train.py:105`: `_dump_model` names artifacts `{name}_{label}_{dataset_source}.joblib`.
  - `name = "random_forest"`, `label = "full"` (all 30 features, vs. ablation dropping `is_high_risk_category`), `dataset_source = "disposable_33070"` (`ml/train.py:236-240`, `ml/db.py:3-4, 14`), because it was trained against the disposable MySQL instance on `127.0.0.1:33070`, not the user's port `3306` database.
- **Ordered features (30 total — 27 numeric + 3 categorical; `ml/models/random_forest_full_disposable_33070.json:7-38`, `ml/features.py:37-74`):**
  1. `amount`
  2. `amount_log`
  3. `amount_zscore_sender`
  4. `hour_of_day`
  5. `day_of_week`
  6. `is_night`
  7. `is_festival_day`
  8. `sender_account_age_days`
  9. `has_sender_history`
  10. `sender_txn_count_10m`
  11. `sender_txn_count_60m`
  12. `sender_txn_count_1440m`
  13. `sender_amount_sum_60m`
  14. `is_new_receiver`
  15. `sender_fanout_60m`
  16. `sender_fanout_1440m`
  17. `is_high_risk_category`
  18. `is_new_merchant_for_customer`
  19. `has_device_id`
  20. `has_ip_address`
  21. `has_location`
  22. `has_card_token`
  23. `is_merchant_missing`
  24. `device_changed_for_account`
  25. `location_changed_for_account`
  26. `has_device_history`
  27. `merchant_risk_rate`
  28. `sender_account_type` (categorical)
  29. `receiver_shape` (categorical)
  30. `merchant_category` (categorical)
- **Preprocessing (`ml/train.py:61-73`, verified in `.joblib`):**
  - `ColumnTransformer` (`preprocess`):
    - `numeric` (27 cols): `SimpleImputer(strategy="median")` -> `StandardScaler()`
    - `categorical` (3 cols): `SimpleImputer(strategy="constant", fill_value="MISSING")` -> `OneHotEncoder(handle_unknown="ignore")`
- **Calibration wrapper:** **None** (`is_calibrated: False`). The model step in the `Pipeline` is directly `RandomForestClassifier(class_weight='balanced_subsample', n_estimators=300, random_state=42)` (`max_depth=None`, `min_samples_leaf=1`).
- **Threshold:** `0.21` (`ml/models/random_forest_full_disposable_33070.json:39`), tuned on validation F1 (`ml/evaluate.py:41-64`). In `backend/scoring_service.py:233-239`:
  - `prob >= 0.21` -> `("FRAUDULENT", "HIGH")`
  - `0.105 <= prob < 0.21` -> `("LEGITIMATE", "MEDIUM")`
  - `prob < 0.105` -> `("LEGITIMATE", "LOW")`
- **scikit-learn version:** `1.8.0` (verified in `venv/bin/python`).

---

## 5. Label Generation, Train/Val/Test Split, Saved Metrics & Possible Leakage

- **How labels were generated:**
  - `data_generation/generate_data.py:497-508, 888-889` and `data_generation/config.py:58-72`:
    - Synthetic generator (seed 42, 20,000 rows) generates `fraud` (`FRAUD_RATE = 0.03`, 600 rows across 7 patterns: `high_amount`, `velocity_burst`, `odd_hour`, `fan_out`, `merchant_anomaly`, `card_testing`, `device_geo_change`), `legit_edge` (`EDGE_RATE = 0.05`, 1,000 look-alike rows across 7 paired patterns), and `normal` (18,400 rows).
    - `labels.csv` sets `IsFraud = 1 if e["scen"] == "fraud" else 0`.
    - `ml/data_extraction.py:76-77` merges MySQL features with `data_generation/output/labels.csv` on `TransactionID`.
- **Train / Validation / Test split (`ml/splits.py:9-17`, `ml/experiments/run_20261123T180951Z.json:4-13`):**
  - Chronological (unshuffled) split on `TransactionTimestamp`:
    - **Train** (`< 2025-09-01`, Jan–Aug): **12,555** rows (**384** fraud)
    - **Validation** (`2025-09-01` to `< 2025-11-01`, Sep–Oct): **3,578** rows (**81** fraud)
    - **Test** (`>= 2025-11-01`, Nov–Dec): **3,867** rows (**135** fraud)
- **Saved Metrics (`ml/experiments/run_20261123T180951Z.json:168-199`, `ml/models/random_forest_full_disposable_33070.json:40-71`):**
  - **Random Forest (Full, threshold=0.21):**
    - Validation: Precision `0.439`, Recall `0.667`, F1 `0.529`, ROC-AUC `0.974`, PR-AUC `0.481` (`TP=54, FP=69, FN=27, TN=3428`)
    - Test: Precision `0.480`, Recall `0.719`, F1 `0.576`, ROC-AUC `0.965`, PR-AUC `0.653` (`TP=97, FP=105, FN=38, TN=3627`)
  - **Logistic Regression (Full, threshold=0.7944):**
    - Test: Precision `0.344`, Recall `0.719`, F1 `0.465`, ROC-AUC `0.950`, PR-AUC `0.296`
- **Possible Leakage:**
  - Prior-history features (`ml/features.py:96-254`) are strictly causal (sorted by timestamp, current row excluded) and `merchant_risk_rate` (`ml/features.py:321-355`) uses leave-one-out on train and frozen train means on val/test.
  - **Mild validation reuse:** Both RF hyperparameter selection (`ml/train.py:83-100`) and threshold tuning (`ml/train.py:137-138`) are performed on the same `val` split (which has only 81 positive rows).
  - **Training vs. Live DB provenance:** The loaded model was trained on `disposable_33070` synthetic data + `labels.csv`, not on live user-created transactions.

---

## 6. Exact B and G Calculations, Alert Rules & Overlap with Model Features

### Behavioural (`B`) Calculation (`backend/hybrid_risk_service.py:22-77`)
Calls `build_inference_features(raw_df, {"global_rate": 0.03, "merchant_rates": {}})` and sums rule weights (clamped to `[0.0, 1.0]`):
- `sender_txn_count_60m >= 3 or sender_txn_count_10m >= 2` -> `+0.30`
- `amount_zscore_sender >= 2.5` -> `+0.25`
- `sender_fanout_60m >= 2` -> `+0.20`
- `is_new_receiver and amount_zscore_sender >= 1.5` -> `+0.15`
- `device_changed_for_account or location_changed_for_account` -> `+0.20`
- `is_night` -> `+0.10`

### Graph (`G`) Calculation (`backend/graph_service.py:701-807`)
Builds a `nx.DiGraph` strictly from transactions before `(TransactionTimestamp, TransactionID)` (`include_external_upi=True, include_merchants=False`) and sums rule weights (clamped to `[0.0, 1.0]`):
- `sender_out_degree >= 18` (`FAN_OUT_DEGREE_THRESHOLD`, line `23`) -> `+0.30`
- `receiver_in_degree >= 10` (`FAN_IN_DEGREE_THRESHOLD`, line `24`) -> `+0.30`
- `is_reciprocal` (receiver previously sent to sender) -> `+0.20`
- `prior_pair_tx_count >= 4` -> `+0.15`
- `target_id and target_id not in graph and sender_out_degree >= 5` -> `+0.10`

### Hybrid Combination (`backend/hybrid_risk_service.py:117-143`)
- Default weights: `ml_weight=0.70`, `behavioural_weight=0.15`, `graph_weight=0.15`.
- If ML-scored: weighted average `(0.70*ml_prob + 0.15*B + 0.15*G) / total_w`.
- If unscored: weighted average of `B` and `G` only.
- `hybrid_risk_level`: `HIGH` if `hybrid_score >= 0.50` or (`FraudPrediction == 'FRAUDULENT'` and `hybrid_score >= 0.25`); `MEDIUM` if `>= 0.20`; else `LOW`.

### Alert Rules (`backend/scoring_service.py:573-594`, `backend/alert_service.py:293-358`)
- An alert is created in `Fraud_Alert` (at most 1 per `TransactionID`, `uq_alert_transaction`) when `FraudPrediction == 'FRAUDULENT' OR RiskStatus == 'HIGH'` (and `FraudScore IS NOT NULL`).
- Note: `B`, `G`, and `hybrid_risk_score` do **not** create `Fraud_Alert` rows; only ML scoring (`scoring_service.py`) or `POST /api/v1/alerts/generate` (`alert_service.py`) does.

### Overlap Between B/G Inputs and Model Features
- **B inputs that ARE model features (8/8):** `sender_txn_count_10m`, `sender_txn_count_60m`, `amount_zscore_sender`, `sender_fanout_60m`, `is_new_receiver`, `device_changed_for_account`, `location_changed_for_account`, `is_night` — **100% of B's inputs are already in the 30 RF features** (`ml/models/random_forest_full_disposable_33070.json:7-38`), meaning `B` double-counts signals already seen by `ML`.
- **G inputs:** `sender_out_degree`, `receiver_in_degree`, `is_reciprocal`, `prior_pair_tx_count`, and `sender_out_degree >= 5` with new target are **not** direct RF features (though `is_new_receiver` and `sender_fanout_60m`/`1440m` are conceptually related to new target and sender out-degree).

---

## 7. Population & Distinct Counts of `DeviceID`, `IPAddress`, `Location` & Generation

### Live MySQL Counts (`SELECT COUNT(*), COUNT(col), COUNT(DISTINCT col) FROM Transaction`)
- Total `Transaction` rows: **20,000**
- `DeviceID`: **7,566** non-null / **1,168** distinct
- `IPAddress`: **7,561** non-null / **602** distinct
- `Location`: **7,571** non-null / **12** distinct

### How They Were Generated (`data_generation/generate_data.py`, `data_generation/config.py`)
- Only `CNP_ECOM` transactions (~40% of 20,000 ≈ 8,000 rows) populate `DeviceID`, `IPAddress`, `Location`, `CardReferenceToken`; `P2P_UPI` leaves them `NULL`, and `CNP_FIELD_NULL_RATE = 0.05` drops ~5% of each (`config.py:45, 48`, `generate_data.py:520-522`).
- **Home profile (`build_profiles`, `generate_data.py:148-150`):** Each of the 800 accounts gets 1–2 `devices` (`dev_%012x`), 1–2 `ips` from RFC 5737 prefixes (`192.0.2.`, `198.51.100.`, `203.0.113.` + `1..254`, `config.py:106`), and 1 `city` from 12 Indian cities (`config.py:96-99`).
- **Away / anomaly events (`away()`, `generate_data.py:227-233, 429-446`):** Picks a different city from the 12-city pool, a new IP not in `a.ips`, and with probability `0.75` (`device_geo_change`) or `0.15` (`travel_purchase`) generates a fresh `new_device()`.

---

## 8. How Tests Choose Their Database

- **No test connects to MySQL at all.** Every test suite mocks or monkeypatches DB access:
  - `tests/test_auth.py:181-184`: monkeypatches `get_connection` on `auth_service`, `create_user`, and `main` with an in-memory `_FakeConnection`.
  - `tests/test_transaction_service.py:16-30`, `tests/test_query_customer_ml.py:14-20`, `tests/test_scoring_service.py:166, 196`, `tests/test_investigation_service.py:93, 109`: monkeypatch `get_connection` with `unittest.mock.MagicMock`.
  - `tests/test_alert_service.py`: monkeypatches `get_connection` / `MagicMock`.
  - `tests/test_graph_service.py:152, 192-196` and `tests/test_api_routes.py`: monkeypatch `_fetch_graph_rows` or `unittest.mock.patch` service functions directly.
- Because `BANKING_DB_HOST`/`PORT` are never used by tests (all DB calls are mocked), running `pytest` cannot write to the real MySQL database.

---

## 9. Security Weaknesses & Differences from Project Documents

### Security Weaknesses
1. **No Role-Based Access Control (RBAC) enforcement:** `users.role` (`Analyst` vs `Investigator`) is stored and returned (`backend/auth_service.py:20, 217`), yet **zero** endpoints in `backend/main.py` enforce role restrictions (e.g., an `Analyst` can create/resolve investigations or trigger batch ML scoring).
2. **Verbose internal error leakage (HTTP 500):** `backend/main.py` returns raw exception strings (`f"...: {exc}"`) in 20+ endpoints (e.g., lines `203, 222, 327, 402, 545, 636, 841`), which can expose MySQL schema/query details to authenticated callers.
3. **In-memory rate limiter (`backend/auth_service.py:39-102`):** Resets on restart and does not share state across multiple worker processes; uses `request.client.host` directly without proxy-header handling.
4. **No explicit CORS or security-headers middleware:** `backend/main.py` configures no `CORSMiddleware`, CSP, `X-Frame-Options`, or `X-Content-Type-Options`.
5. **Cookie `Secure` defaults to `false`:** `AUTH_COOKIE_SECURE` defaults to `"false"` (`backend/auth_service.py:339`); safe for local HTTP dev, but unsafe if deployed over HTTPS without setting the env var.
6. **Public `/api/v1/health` exposes `mysql_version`:** `backend/main.py:112` returns `mysql_version` without authentication.
7. **Unbounded `auth_sessions` growth:** Expired/revoked rows in `auth_sessions` (currently 17 rows vs 1 user) are never pruned.

### Differences from Project Documents
1. **Tech stack divergence (`CLAUDE.md:10-12`):** `CLAUDE.md` specifies `MySQL 8.x + Python 3 (+ pandas/scikit-learn/Streamlit/Plotly)` and forbids other frameworks; the repo now uses **FastAPI** (`backend/main.py`), **React + Vite + TypeScript + Tailwind** (`frontend/`), and **NetworkX** (`backend/graph_service.py`).
2. **Auth & schema extensions:** `users` and `auth_sessions` (`database/migrations/001_add_users_table.sql`) and `Transaction.ModelVersion` (`002_add_model_version_to_transaction.sql`) extend the 8-table Phase 1 schema in `database/schema.sql`.
3. **Alert generation mechanism (`docs/ARCHITECTURE_DECISIONS.md:114-119`):** The synopsis envisioned a DB trigger creating alerts; implementation uses application-level insertion in `backend/scoring_service.py:573-594` and `backend/alert_service.py:293-358`.
4. **Hybrid & Graph layers:** `backend/graph_service.py` and `backend/hybrid_risk_service.py` add graph topology and heuristic `B+G` scoring beyond the Phase 3 ML pipeline documented in `docs/PHASE3_ML_DESIGN.md`.
