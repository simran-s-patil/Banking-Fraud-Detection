"""Validation and live ML fraud-scoring services for the banking fraud backend.

Loads saved scikit-learn pipelines and training-derived merchant_risk_rate
mappings safely from ml/models/, constructs strictly prior-only features
without ground-truth labels, applies saved decision thresholds, persists
FraudScore/FraudPrediction/RiskStatus/ModelVersion atomically to MySQL, and
optionally creates idempotent Fraud_Alert records for flagged transactions.
"""

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import json
from pathlib import Path
import threading
from typing import Optional

from backend import transaction_service
from backend.db_connection import get_connection

VALID_PREDICTIONS = {"LEGITIMATE", "FRAUDULENT"}

ROOT_DIR = Path(__file__).resolve().parents[1]
MODELS_DIR = ROOT_DIR / "ml" / "models"
DEFAULT_MODEL_KEY = "random_forest_full_disposable_33070"

# Explicit whitelist of approved model artifacts (prevents arbitrary file loads).
MODEL_REGISTRY = {
    "random_forest_full_disposable_33070": {
        "display_name": "Random Forest (Full Features)",
        "model_file": "random_forest_full_disposable_33070.joblib",
        "sidecar_file": "random_forest_full_disposable_33070.json",
        "merchant_map_file": "merchant_risk_rate_disposable_33070.json",
        "model_version": "random_forest_full_disposable_33070",
    },
    "logistic_regression_full_disposable_33070": {
        "display_name": "Logistic Regression (Full Features)",
        "model_file": "logistic_regression_full_disposable_33070.joblib",
        "sidecar_file": "logistic_regression_full_disposable_33070.json",
        "merchant_map_file": "merchant_risk_rate_disposable_33070.json",
        "model_version": "logistic_regression_full_disposable_33070",
    },
    "random_forest_ablation_no_high_risk_category_disposable_33070": {
        "display_name": "Random Forest (Ablation: No High-Risk Category)",
        "model_file": "random_forest_ablation_no_high_risk_category_disposable_33070.joblib",
        "sidecar_file": "random_forest_ablation_no_high_risk_category_disposable_33070.json",
        "merchant_map_file": "merchant_risk_rate_disposable_33070.json",
        "model_version": "RF_abl_disposable_33070",
    },
    "logistic_regression_ablation_no_high_risk_category_disposable_33070": {
        "display_name": "Logistic Regression (Ablation: No High-Risk Category)",
        "model_file": "logistic_regression_ablation_no_high_risk_category_disposable_33070.joblib",
        "sidecar_file": "logistic_regression_ablation_no_high_risk_category_disposable_33070.json",
        "merchant_map_file": "merchant_risk_rate_disposable_33070.json",
        "model_version": "LR_abl_disposable_33070",
    },
}

_MODEL_CACHE: dict[str, dict] = {}
_CACHE_LOCK = threading.Lock()


def validate_scoring_result(result):
    """Validate one prediction result returned by the ML component.

    Expected fields:
        transaction_id
        fraud_probability
        prediction
        model_version

    Returns a normalized dictionary if valid.
    Raises ValueError if any field is invalid.
    """

    if not isinstance(result, dict):
        raise ValueError("Scoring result must be a dictionary.")

    required_fields = {
        "transaction_id",
        "fraud_probability",
        "prediction",
        "model_version",
    }

    missing_fields = required_fields - result.keys()

    if missing_fields:
        raise ValueError(
            f"Missing required fields: {', '.join(sorted(missing_fields))}"
        )

    transaction_id = result["transaction_id"]

    if (
        not isinstance(transaction_id, int)
        or isinstance(transaction_id, bool)
        or transaction_id <= 0
    ):
        raise ValueError("transaction_id must be a positive integer.")

    try:
        probability = Decimal(str(result["fraud_probability"]))
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError("fraud_probability must be a valid number.")

    if not probability.is_finite() or not Decimal("0") <= probability <= Decimal("1"):
        raise ValueError("fraud_probability must be between 0 and 1.")

    prediction = result["prediction"]

    if prediction not in VALID_PREDICTIONS:
        raise ValueError(
            "prediction must be LEGITIMATE or FRAUDULENT."
        )

    model_version = result["model_version"]

    if not isinstance(model_version, str) or not model_version.strip():
        raise ValueError("model_version must be a non-empty string.")

    return {
        "transaction_id": transaction_id,
        "fraud_probability": probability,
        "prediction": prediction,
        "model_version": model_version.strip(),
    }


def validate_scoring_batch(results):
    """Validate a batch of prediction results.

    Returns a list of normalized results.
    Rejects the entire batch if any result is invalid.
    """

    if not isinstance(results, list):
        raise ValueError("Scoring batch must be a list.")

    if not results:
        raise ValueError("Scoring batch cannot be empty.")

    validated_results = []
    seen_transaction_ids = set()

    for result in results:
        validated = validate_scoring_result(result)

        transaction_id = validated["transaction_id"]

        if transaction_id in seen_transaction_ids:
            raise ValueError(
                f"Duplicate transaction ID in batch: {transaction_id}"
            )

        seen_transaction_ids.add(transaction_id)
        validated_results.append(validated)

    return validated_results


def list_available_models() -> list[dict]:
    """Return metadata for approved ML models from their JSON sidecars."""
    models = []
    for key, spec in MODEL_REGISTRY.items():
        sidecar_path = MODELS_DIR / spec["sidecar_file"]
        model_path = MODELS_DIR / spec["model_file"]
        map_path = MODELS_DIR / spec["merchant_map_file"]
        if not (sidecar_path.exists() and model_path.exists() and map_path.exists()):
            continue
        sidecar = json.loads(sidecar_path.read_text())
        models.append({
            "model_key": key,
            "display_name": spec["display_name"],
            "model_name": sidecar.get("model_name"),
            "experiment_label": sidecar.get("experiment_label"),
            "model_version": spec["model_version"],
            "is_default": key == DEFAULT_MODEL_KEY,
            "threshold": float(sidecar["threshold"]),
            "feature_count": len(sidecar.get("feature_columns", [])),
            "validation_metrics": sidecar.get("validation_metrics", {}),
            "test_metrics": sidecar.get("test_metrics", {}),
        })
    return models


def _load_model_bundle(model_key: str) -> dict:
    """Safely load and cache a whitelisted pipeline, sidecar, and merchant risk map."""
    if model_key not in MODEL_REGISTRY:
        raise ValueError(f"Unsupported model_key: {model_key}")

    with _CACHE_LOCK:
        if model_key in _MODEL_CACHE:
            return _MODEL_CACHE[model_key]

        import joblib

        spec = MODEL_REGISTRY[model_key]
        model_path = MODELS_DIR / spec["model_file"]
        sidecar_path = MODELS_DIR / spec["sidecar_file"]
        map_path = MODELS_DIR / spec["merchant_map_file"]

        if not model_path.exists():
            raise RuntimeError(f"Model artifact not found: {spec['model_file']}")
        if not sidecar_path.exists():
            raise RuntimeError(f"Model metadata sidecar not found: {spec['sidecar_file']}")
        if not map_path.exists():
            raise RuntimeError(
                f"Training-derived merchant_risk_rate artifact not found: {spec['merchant_map_file']}"
            )

        pipeline = joblib.load(model_path)
        sidecar = json.loads(sidecar_path.read_text())
        merchant_map = json.loads(map_path.read_text())

        feature_columns = sidecar.get("feature_columns")
        threshold = sidecar.get("threshold")
        if not isinstance(feature_columns, list) or not feature_columns:
            raise RuntimeError(f"Invalid feature_columns in {spec['sidecar_file']}")
        if not isinstance(threshold, (int, float)) or not 0 <= float(threshold) <= 1:
            raise RuntimeError(f"Invalid threshold in {spec['sidecar_file']}")

        bundle = {
            "model_key": model_key,
            "model_version": spec["model_version"],
            "pipeline": pipeline,
            "feature_columns": feature_columns,
            "threshold": float(threshold),
            "merchant_map": merchant_map,
        }
        _MODEL_CACHE[model_key] = bundle
        return bundle


def classify_probability(probability: float, threshold: float) -> tuple[str, str]:
    """Map raw fraud probability and saved threshold to (FraudPrediction, RiskStatus)."""
    if probability >= threshold:
        return "FRAUDULENT", "HIGH"
    if probability >= threshold * 0.5:
        return "LEGITIMATE", "MEDIUM"
    return "LEGITIMATE", "LOW"


def _validate_raw_transaction_rows(raw_rows: list[dict]) -> tuple[list[dict], list[dict]]:
    """Separate valid raw DB rows from incomplete/invalid transactions."""
    valid_rows = []
    skipped = []
    for row in raw_rows:
        tid = row.get("TransactionID")
        amount = row.get("Amount")
        ts = row.get("TransactionTimestamp")
        created = row.get("SenderAccountCreatedAt")
        ttype = row.get("TransactionTypeName")
        sender_acct = row.get("SenderAccountNumber")
        sender_cust = row.get("SenderCustomerID")
        acct_type = row.get("SenderAccountType")

        reasons = []
        try:
            amt_dec = Decimal(str(amount))
            if not amt_dec.is_finite() or amt_dec <= 0:
                reasons.append("Amount must be positive")
        except (InvalidOperation, TypeError, ValueError):
            reasons.append("Invalid Amount")

        if ts is None:
            reasons.append("Missing TransactionTimestamp")
        if created is None:
            reasons.append("Missing SenderAccountCreatedAt")
        if ttype not in ("P2P_UPI", "CNP_ECOM"):
            reasons.append("Unknown TransactionTypeName")
        if not sender_acct or not sender_cust:
            reasons.append("Missing sender account/customer")
        if acct_type not in ("Savings", "Current"):
            reasons.append("Unknown SenderAccountType")

        if reasons:
            skipped.append({"transaction_id": tid, "reason": "; ".join(reasons)})
        else:
            valid_rows.append(row)
    return valid_rows, skipped


def _build_alert_reason(
    model_version: str,
    probability: Decimal,
    threshold: float,
    feature_row: dict,
) -> str:
    """Build an explainable, <=255-char AlertReason from inference signals."""
    signals = []
    if feature_row.get("sender_txn_count_60m", 0) >= 3:
        signals.append(f"velocity_60m={int(feature_row['sender_txn_count_60m'])}")
    if feature_row.get("sender_fanout_60m", 0) >= 2:
        signals.append(f"fanout_60m={int(feature_row['sender_fanout_60m'])}")
    if feature_row.get("amount_zscore_sender", 0) >= 2.5:
        signals.append(f"amount_z={float(feature_row['amount_zscore_sender']):.1f}")
    if feature_row.get("is_night", 0) == 1:
        signals.append("night_hour")
    if feature_row.get("is_high_risk_category", 0) == 1:
        signals.append("high_risk_merchant_cat")
    if feature_row.get("device_changed_for_account", 0) == 1:
        signals.append("device_changed")
    if feature_row.get("location_changed_for_account", 0) == 1:
        signals.append("location_changed")
    if feature_row.get("has_card_token", 1) == 0 and feature_row.get("TransactionTypeName") == "CNP_ECOM":
        signals.append("missing_card_token")

    signal_str = ", ".join(signals[:4]) if signals else "model_score_above_threshold"
    reason = (
        f"ML {model_version} flagged FRAUDULENT "
        f"(score={probability}, threshold={threshold:.4f}; {signal_str})"
    )
    return reason[:255]


def _get_target_transaction_ids(
    transaction_ids: Optional[list[int]],
    limit: int,
    rescore: bool,
) -> tuple[list[int], list[dict]]:
    """Resolve target TransactionIDs and identify already-scored skips when rescore=False."""
    if transaction_ids is not None:
        if not isinstance(transaction_ids, list) or not transaction_ids:
            raise ValueError("transaction_ids must be a non-empty list of positive integers.")
        if any(not isinstance(x, int) or isinstance(x, bool) or x <= 0 for x in transaction_ids):
            raise ValueError("Every transaction_id must be a positive integer.")
        if len(set(transaction_ids)) != len(transaction_ids):
            raise ValueError("Duplicate transaction_ids are not allowed.")
        if len(transaction_ids) > 1000:
            raise ValueError("At most 1000 transaction_ids may be scored in one batch.")

        placeholders = ", ".join(["%s"] * len(transaction_ids))
        conn = get_connection()
        try:
            cur = conn.cursor(dictionary=True)
            cur.execute(
                f"""
                SELECT TransactionID, RiskStatus
                FROM `Transaction`
                WHERE TransactionID IN ({placeholders})
                ORDER BY TransactionTimestamp ASC, TransactionID ASC
                """,
                tuple(transaction_ids),
            )
            found = cur.fetchall()
            cur.close()
        finally:
            conn.close()

        found_map = {int(r["TransactionID"]): r["RiskStatus"] for r in found}
        missing = sorted(set(transaction_ids) - set(found_map.keys()))
        if missing:
            raise ValueError(f"Transaction IDs not found: {missing}")

        if rescore:
            return [int(r["TransactionID"]) for r in found], []

        to_score = [int(r["TransactionID"]) for r in found if r["RiskStatus"] == "NOT_SCORED"]
        skipped = [
            {"transaction_id": int(r["TransactionID"]), "reason": "Already scored (pass rescore=true to re-score)"}
            for r in found
            if r["RiskStatus"] != "NOT_SCORED"
        ]
        return to_score, skipped

    if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 1000:
        raise ValueError("limit must be an integer between 1 and 1000.")

    conn = get_connection()
    try:
        cur = conn.cursor(dictionary=True)
        if rescore:
            cur.execute(
                """
                SELECT TransactionID
                FROM `Transaction`
                ORDER BY TransactionTimestamp ASC, TransactionID ASC
                LIMIT %s
                """,
                (limit,),
            )
        else:
            cur.execute(
                """
                SELECT TransactionID
                FROM `Transaction`
                WHERE RiskStatus = 'NOT_SCORED'
                ORDER BY TransactionTimestamp ASC, TransactionID ASC
                LIMIT %s
                """,
                (limit,),
            )
        rows = cur.fetchall()
        cur.close()
        return [int(r["TransactionID"]) for r in rows], []
    finally:
        conn.close()


def score_transactions(
    model_key: str = DEFAULT_MODEL_KEY,
    limit: int = 50,
    transaction_ids: Optional[list[int]] = None,
    rescore: bool = False,
    auto_create_alerts: bool = True,
) -> dict:
    """Score unscored (or explicitly requested) transactions via the ML pipeline.

    Uses strictly prior sender history for temporal features, preserves the
    saved decision threshold, writes FraudScore/FraudPrediction/RiskStatus/
    ModelVersion atomically to MySQL, and idempotently generates Fraud_Alert
    records when auto_create_alerts=True.
    """
    bundle = _load_model_bundle(model_key)
    target_ids, skipped_existing = _get_target_transaction_ids(
        transaction_ids=transaction_ids,
        limit=limit,
        rescore=rescore,
    )

    if not target_ids:
        return {
            "model_key": model_key,
            "model_version": bundle["model_version"],
            "threshold": bundle["threshold"],
            "requested_count": len(skipped_existing),
            "scored_count": 0,
            "fraudulent_count": 0,
            "legitimate_count": 0,
            "alerts_created": 0,
            "skipped": skipped_existing,
            "results": [],
        }

    # Fetch targets + strictly prior history only (no future transactions, no labels).
    context = transaction_service.get_customer_transaction_history(target_ids)
    raw_targets = context["raw_transactions"]
    raw_history = context["history"]

    valid_targets, skipped_invalid = _validate_raw_transaction_rows(raw_targets)
    all_skipped = skipped_existing + skipped_invalid

    if not valid_targets:
        return {
            "model_key": model_key,
            "model_version": bundle["model_version"],
            "threshold": bundle["threshold"],
            "requested_count": len(target_ids) + len(skipped_existing),
            "scored_count": 0,
            "fraudulent_count": 0,
            "legitimate_count": 0,
            "alerts_created": 0,
            "skipped": all_skipped,
            "results": [],
        }

    valid_target_ids = {int(r["TransactionID"]) for r in valid_targets}
    valid_history, _ = _validate_raw_transaction_rows(raw_history)
    combined_rows = valid_history + valid_targets

    import numpy as np
    import pandas as pd
    from ml.features import build_inference_features

    raw_df = pd.DataFrame(combined_rows)
    # Explicitly ensure ground-truth label columns are never present during inference.
    for forbidden_col in ("IsFraud", "Scenario", "Pattern", "FraudScore", "FraudPrediction", "RiskStatus"):
        if forbidden_col in raw_df.columns:
            raw_df = raw_df.drop(columns=[forbidden_col])

    features_df = build_inference_features(raw_df, bundle["merchant_map"])
    target_features_df = (
        features_df[features_df["TransactionID"].isin(valid_target_ids)]
        .sort_values(["TransactionTimestamp", "TransactionID"])
        .reset_index(drop=True)
    )

    if len(target_features_df) != len(valid_targets):
        raise RuntimeError("Feature builder row count mismatch for target transactions.")

    feature_cols = bundle["feature_columns"]
    missing_feature_cols = [c for c in feature_cols if c not in target_features_df.columns]
    if missing_feature_cols:
        raise RuntimeError(f"Model requires missing feature columns: {missing_feature_cols}")

    X = target_features_df[feature_cols]
    probabilities = bundle["pipeline"].predict_proba(X)[:, 1]
    if not np.all(np.isfinite(probabilities)):
        raise RuntimeError("Model produced non-finite fraud probability.")

    threshold = bundle["threshold"]
    model_version = bundle["model_version"]
    batch_for_validation = []
    enriched_outputs = []

    for idx, row in target_features_df.iterrows():
        prob_raw = float(probabilities[idx])
        prob_clamped = min(1.0, max(0.0, prob_raw))
        prob_dec = Decimal(str(prob_clamped)).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
        prediction, risk_status = classify_probability(prob_clamped, threshold)
        tid = int(row["TransactionID"])

        batch_for_validation.append({
            "transaction_id": tid,
            "fraud_probability": prob_dec,
            "prediction": prediction,
            "model_version": model_version,
        })
        enriched_outputs.append({
            "transaction_id": tid,
            "fraud_score": prob_dec,
            "fraud_prediction": prediction,
            "risk_status": risk_status,
            "model_version": model_version,
            "alert_reason": _build_alert_reason(model_version, prob_dec, threshold, row.to_dict()),
        })

    validate_scoring_batch(batch_for_validation)

    # Atomic DB write-back
    conn = get_connection()
    cursor = None
    persisted_results = []
    alerts_created = 0

    try:
        cursor = conn.cursor()
        for item in enriched_outputs:
            if rescore:
                cursor.execute(
                    """
                    UPDATE `Transaction`
                    SET FraudScore = %s,
                        FraudPrediction = %s,
                        RiskStatus = %s,
                        ModelVersion = %s
                    WHERE TransactionID = %s
                    """,
                    (
                        item["fraud_score"],
                        item["fraud_prediction"],
                        item["risk_status"],
                        item["model_version"],
                        item["transaction_id"],
                    ),
                )
            else:
                cursor.execute(
                    """
                    UPDATE `Transaction`
                    SET FraudScore = %s,
                        FraudPrediction = %s,
                        RiskStatus = %s,
                        ModelVersion = %s
                    WHERE TransactionID = %s
                      AND RiskStatus = 'NOT_SCORED'
                    """,
                    (
                        item["fraud_score"],
                        item["fraud_prediction"],
                        item["risk_status"],
                        item["model_version"],
                        item["transaction_id"],
                    ),
                )

            if cursor.rowcount == 0 and not rescore:
                all_skipped.append({
                    "transaction_id": item["transaction_id"],
                    "reason": "Scored concurrently by another process",
                })
                continue

            alert_id = None
            if auto_create_alerts and (
                item["fraud_prediction"] == "FRAUDULENT" or item["risk_status"] == "HIGH"
            ):
                cursor.execute(
                    "SELECT AlertID FROM Fraud_Alert WHERE TransactionID = %s",
                    (item["transaction_id"],),
                )
                existing_alert = cursor.fetchone()
                if existing_alert is None:
                    cursor.execute(
                        """
                        INSERT INTO Fraud_Alert (TransactionID, RiskScoreAtAlert, AlertReason)
                        VALUES (%s, %s, %s)
                        """,
                        (item["transaction_id"], item["fraud_score"], item["alert_reason"]),
                    )
                    alert_id = cursor.lastrowid
                    alerts_created += 1
                else:
                    alert_id = existing_alert[0]

            persisted_results.append({
                "transaction_id": item["transaction_id"],
                "fraud_score": float(item["fraud_score"]),
                "fraud_prediction": item["fraud_prediction"],
                "risk_status": item["risk_status"],
                "model_version": item["model_version"],
                "alert_id": alert_id,
            })

        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        if cursor is not None:
            cursor.close()
        conn.close()

    fraudulent_count = sum(1 for r in persisted_results if r["fraud_prediction"] == "FRAUDULENT")
    legitimate_count = sum(1 for r in persisted_results if r["fraud_prediction"] == "LEGITIMATE")

    return {
        "model_key": model_key,
        "model_version": model_version,
        "threshold": threshold,
        "requested_count": len(target_ids) + len(skipped_existing),
        "scored_count": len(persisted_results),
        "fraudulent_count": fraudulent_count,
        "legitimate_count": legitimate_count,
        "alerts_created": alerts_created,
        "skipped": all_skipped,
        "results": persisted_results,
    }
