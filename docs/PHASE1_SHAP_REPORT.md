# Phase 1 Report: SHAP Explainability and Score Ledger

**Date:** 2026-12-21  
**Branch:** `feature/person1-react-frontend` (base checkpoint `001b396`, uncommitted for diff review)

---

## 1. Prior-History Call Path Verification
Live ML scoring uses `transaction_service.get_customer_transaction_history`:
1. `POST /api/v1/scoring/run` (`backend/main.py:626`) and `POST /api/v1/transactions/{transaction_id}/score` (`backend/main.py:650`) call `scoring_service.score_transactions(...)`.
2. `scoring_service.score_transactions(...)` (`backend/scoring_service.py:435`) calls `transaction_service.get_customer_transaction_history(target_ids)` to retrieve `raw_transactions` and strictly prior `history`, then passes them to `ml.features.build_inference_features(raw_df, bundle["merchant_map"])` (`backend/scoring_service.py:470`).

`backend/explainability_service.py` reuses `scoring_service._load_model_bundle`, `transaction_service.get_customer_transaction_history`, `scoring_service._validate_raw_transaction_rows`, and `ml.features.build_inference_features` with the saved `merchant_map` (never the neutral `merchant_rates` mapping in `hybrid_risk_service.py`).

---

## 2. Package Versions & First `pip` Dry-Run Note
- **Why the first `pip install --dry-run shap` exited with code 1:** It ran inside the terminal sandbox, which blocks outbound network access to PyPI (`ERROR: No matching distribution found for shap`). Re-running outside the sandbox resolved `shap==0.51.0` without changing `numpy`, `pandas`, or `scikit-learn`.
- **Installed & pinned versions (`ml/requirements.txt`):**
  - `shap==0.51.0`
  - `scikit-learn==1.8.0`
  - `numpy==2.4.4`
  - `pandas==3.0.2`
  - `joblib==1.5.3`
  - `mysql-connector-python==26.10.0`

---

## 3. Files Changed

### Created
- `backend/explainability_service.py` — `TreeExplainer` (`tree_path_dependent`, cached per `model_key`), `pipe[:-1]` / `pipe[-1]` split, sparse densification, `classes_` fraud-class selection, `OneHotEncoder.categories_` grouping with column-count assertion, raw feature values, `1e-6` additivity check, `ModelVersion`-locked RF-only support (`explanation unsupported` for non-RF models), `0.0001` stored-score comparison, unscored guard, and hybrid score ledger `R`.
- `ml/compute_global_shap.py` — computes mean `|SHAP|` on 500 seeded (`seed=42`) validation-period rows from `ml/data/raw_features.csv` (`max_additivity_error = 4.29e-13`).
- `ml/experiments/global_shap_random_forest_full_disposable_33070.json` — precomputed global importance artifact read by the API.
- `frontend/src/api/explainability.ts` — API client and TypeScript types.
- `frontend/src/components/explainability/TransactionExplainability.tsx` — top-8 + "other features" waterfall, score ledger (with B labelled *"rule overlay on signals the model already uses"*), templated summary, global importance bar chart, required terminology/disclaimers, and loading/unavailable/unscored/unsupported/score-mismatch states.
- `tests/test_explainability.py` — unit & API tests for additivity, class selection, one-hot grouping, ledger equality, clamped B/G proportional scaling, unscored, unsupported model, score mismatch, auth (`401`), unknown ID (`404`), unavailable (`503`), and unchanged B/G outputs.
- `docs/PHASE1_SHAP_REPORT.md` — this report.

### Modified
- `ml/requirements.txt` — pinned `shap==0.51.0`.
- `backend/hybrid_risk_service.py` — extracted `_evaluate_behavioural_rules` and `compute_behavioural_breakdown` (with proportional clamping and `overlaps_model_input: true`), keeping `_compute_behavioural_indicators` and existing API outputs identical.
- `backend/graph_service.py` — extracted `_evaluate_transaction_graph_rules` and `get_transaction_graph_breakdown` (with proportional clamping), keeping `get_transaction_graph_context` and existing API outputs identical.
- `backend/main.py` — added `GET /api/v1/explainability/transactions/{transaction_id}` and `GET /api/v1/explainability/global` (`get_current_user`, `404` on missing transaction, `503` on unavailable model/explainer/artifact, no raw exception text).
- `frontend/src/pages/TransactionDetail.tsx` — integrated `TransactionExplainability`.

*(No files in `ml/models/` were modified; no schema/DB writes/migrations/retraining occurred.)*

---

## 4. Verification Results

### Automated Tests & Frontend Build
- **`venv/bin/pytest`:** **140 passed**, 0 failed (135 existing + 5 new tests in `tests/test_explainability.py`).
- **`npm run type-check` (`tsc --noEmit`):** Passed (exit code 0).
- **`npm run build` (`tsc -b && vite build`):** Passed (exit code 0).

### Real Database Read-Only Check (100 RF-Scored Transactions)
Queried `Transaction` (`SELECT` only, `RiskStatus <> 'NOT_SCORED' AND FraudScore IS NOT NULL AND ModelVersion IN ('random_forest_full_disposable_33070', 'RF_abl_disposable_33070') LIMIT 100`):
- **Checked:** `100` transactions
- **Matches (`|recalculated - stored| <= 0.0001`):** `100`
- **Mismatches:** `0`
- **Largest difference (`max_diff`):** `0.000033` (`3.3e-05`, consistent with 4-decimal `DECIMAL(5,4)` storage rounding)

### Explanation Latency (100 Transactions, Warmed `TreeExplainer`)
- **Median:** `113.07 ms`
- **95th percentile (p95):** `123.74 ms`

### Not Verified
- Live interactive browser rendering against a running Uvicorn + Vite dev server was not executed (frontend was verified via TypeScript `tsc --noEmit` and Vite production build; backend endpoints were verified via `fastapi.testclient.TestClient`).
