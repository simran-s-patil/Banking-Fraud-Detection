"""SHAP TreeExplainer explainability and hybrid score ledger service.

Reuses the exact model-loading and feature-engineering pipeline from
`backend.scoring_service` and `ml.features` without modifying saved models,
thresholds, or existing scoring/hybrid/graph API responses.
"""

import json
from pathlib import Path
import threading
from typing import Any, Optional

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier

from backend import (
    graph_service,
    hybrid_risk_service,
    scoring_service,
    transaction_service,
)
from ml.features import build_inference_features

EXPERIMENTS_DIR = scoring_service.ROOT_DIR / "ml" / "experiments"
GLOBAL_SHAP_FILENAME = f"global_shap_{scoring_service.DEFAULT_MODEL_KEY}.json"
ADDITIVITY_TOLERANCE = 1e-6
STORED_SCORE_TOLERANCE = 0.0001
FORBIDDEN_RAW_COLUMNS = (
    "IsFraud",
    "Scenario",
    "Pattern",
    "FraudScore",
    "FraudPrediction",
    "RiskStatus",
)

_EXPLAINER_CACHE: dict[str, Any] = {}
_EXPLAINER_LOCK = threading.Lock()


class ExplainerUnavailableError(RuntimeError):
    """Raised when the model, TreeExplainer, or global SHAP artifact cannot be loaded."""


class ExplainerVerificationError(RuntimeError):
    """Raised when SHAP additivity or column-mapping invariants fail."""


def _resolve_model_key_from_version(model_version: Optional[str]) -> Optional[str]:
    """Map stored Transaction.ModelVersion to a whitelisted MODEL_REGISTRY key."""
    if not model_version or not isinstance(model_version, str):
        return None
    cleaned = model_version.strip()
    if cleaned in scoring_service.MODEL_REGISTRY:
        return cleaned
    for key, spec in scoring_service.MODEL_REGISTRY.items():
        if spec.get("model_version") == cleaned:
            return key
    return None


def _get_tree_explainer(model_key: str, forest: RandomForestClassifier):
    """Create once per model_key and reuse a tree-path-dependent TreeExplainer."""
    with _EXPLAINER_LOCK:
        if model_key in _EXPLAINER_CACHE:
            return _EXPLAINER_CACHE[model_key]
        try:
            import shap
        except Exception as exc:
            raise ExplainerUnavailableError("SHAP library is unavailable.") from exc

        explainer = shap.TreeExplainer(
            forest,
            feature_perturbation="tree_path_dependent",
        )
        _EXPLAINER_CACHE[model_key] = explainer
        return explainer


def _extract_fraud_class_shap_and_base(
    explainer: Any,
    shap_values: Any,
    forest: RandomForestClassifier,
) -> tuple[float, np.ndarray]:
    """Select the fraud class (label=1) from classes_ and handle SHAP array shapes explicitly."""
    classes = list(getattr(forest, "classes_", []))
    if 1 not in classes:
        raise ExplainerVerificationError("Fraud class (1) not found in model.classes_.")
    fraud_idx = classes.index(1)

    expected = explainer.expected_value
    if np.ndim(expected) > 0:
        expected_arr = np.asarray(expected, dtype=float).ravel()
        if fraud_idx >= len(expected_arr):
            raise ExplainerVerificationError("expected_value length does not match classes_.")
        base_value = float(expected_arr[fraud_idx])
    else:
        base_value = float(expected)

    if isinstance(shap_values, list):
        if fraud_idx >= len(shap_values):
            raise ExplainerVerificationError("SHAP list length does not match classes_.")
        class_arr = np.asarray(shap_values[fraud_idx], dtype=float)
        if class_arr.ndim != 2 or class_arr.shape[0] < 1:
            raise ExplainerVerificationError(f"Unexpected list SHAP shape: {class_arr.shape}")
        return base_value, class_arr[0]

    arr = np.asarray(shap_values, dtype=float)
    if arr.ndim == 3:
        if arr.shape[2] <= fraud_idx:
            raise ExplainerVerificationError("3D SHAP class axis smaller than fraud class index.")
        return base_value, arr[0, :, fraud_idx]
    if arr.ndim == 2:
        return base_value, arr[0, :]
    raise ExplainerVerificationError(f"Unsupported SHAP output dimensions: {arr.shape}")


def _densify(matrix: Any) -> np.ndarray:
    if hasattr(matrix, "toarray"):
        return np.asarray(matrix.toarray(), dtype=float)
    return np.asarray(matrix, dtype=float)


def _to_native_value(val: Any) -> Any:
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return None
    if pd.isna(val):
        return None
    if isinstance(val, (np.integer,)):
        return int(val)
    if isinstance(val, (np.floating,)):
        return float(val)
    if isinstance(val, (np.bool_,)):
        return bool(val)
    return val


def _group_shap_to_original_features(
    preprocessor: Any,
    transformed_shap: np.ndarray,
    raw_feature_row: pd.Series,
    feature_columns: list[str],
) -> list[dict]:
    """Map transformed SHAP columns back to original features using OneHotEncoder.categories_."""
    if hasattr(preprocessor, "named_steps") and "preprocess" in preprocessor.named_steps:
        ct = preprocessor.named_steps["preprocess"]
    else:
        ct = preprocessor

    num_cols: list[str] = []
    cat_cols: list[str] = []
    ohe = None

    for name, transformer, cols in ct.transformers_:
        if name == "remainder" or transformer == "drop":
            continue
        col_list = list(cols)
        if name == "numeric":
            num_cols = col_list
        elif name == "categorical":
            cat_cols = col_list
            if hasattr(transformer, "named_steps") and "encode" in transformer.named_steps:
                ohe = transformer.named_steps["encode"]
            else:
                ohe = transformer

    if ohe is None or not hasattr(ohe, "categories_"):
        raise ExplainerVerificationError("OneHotEncoder.categories_ not found in preprocessor.")

    cat_widths = [len(cats) for cats in ohe.categories_]
    if len(cat_widths) != len(cat_cols):
        raise ExplainerVerificationError(
            "Mismatch between categorical feature count and OneHotEncoder.categories_."
        )

    expected_transformed_cols = len(num_cols) + sum(cat_widths)
    if expected_transformed_cols != len(transformed_shap):
        raise ExplainerVerificationError(
            f"Transformed column count mismatch: expected {expected_transformed_cols}, "
            f"got {len(transformed_shap)}."
        )

    contributions_by_feature: dict[str, float] = {}
    cursor = 0
    for col in num_cols:
        contributions_by_feature[col] = float(transformed_shap[cursor])
        cursor += 1

    for col, width in zip(cat_cols, cat_widths):
        contributions_by_feature[col] = float(np.sum(transformed_shap[cursor : cursor + width]))
        cursor += width

    if cursor != len(transformed_shap):
        raise ExplainerVerificationError("Column grouping cursor did not consume all SHAP values.")

    if set(contributions_by_feature.keys()) != set(feature_columns):
        raise ExplainerVerificationError("Grouped features do not match model feature_columns.")

    items = []
    for feat in feature_columns:
        items.append({
            "feature": feat,
            "raw_value": _to_native_value(raw_feature_row[feat]),
            "shap_value": float(contributions_by_feature[feat]),
            "abs_shap": abs(float(contributions_by_feature[feat])),
        })
    return items


def compute_shap_for_features_df(
    model_key: str,
    features_df: pd.DataFrame,
) -> dict:
    """Compute grouped TreeExplainer SHAP values for a prepared features DataFrame."""
    bundle = scoring_service._load_model_bundle(model_key)
    pipe = bundle["pipeline"]
    feature_cols = bundle["feature_columns"]

    if not hasattr(pipe, "steps") or len(pipe.steps) < 2:
        raise ExplainerVerificationError("Loaded model is not a multi-step sklearn Pipeline.")

    preprocessor = pipe[:-1]
    forest = pipe[-1]
    if not isinstance(forest, RandomForestClassifier):
        raise ExplainerUnavailableError("explanation unsupported")

    X = features_df[feature_cols]
    X_trans = _densify(preprocessor.transform(X))
    explainer = _get_tree_explainer(model_key, forest)
    shap_values = explainer.shap_values(X_trans)
    probs = pipe.predict_proba(X)
    classes = list(forest.classes_)
    fraud_idx = classes.index(1)

    rows_out = []
    for i in range(len(X)):
        row_shap = (
            shap_values[fraud_idx][i : i + 1]
            if isinstance(shap_values, list)
            else shap_values[i : i + 1]
        )
        base_val, flat_shap = _extract_fraud_class_shap_and_base(explainer, row_shap, forest)
        grouped = _group_shap_to_original_features(
            preprocessor=preprocessor,
            transformed_shap=flat_shap,
            raw_feature_row=X.iloc[i],
            feature_columns=feature_cols,
        )
        pred_prob = float(probs[i, fraud_idx])
        shap_sum = base_val + sum(item["shap_value"] for item in grouped)
        if abs(shap_sum - pred_prob) > ADDITIVITY_TOLERANCE:
            raise ExplainerVerificationError(
                f"SHAP additivity check failed: base+sum={shap_sum:.8f}, "
                f"predict_proba={pred_prob:.8f}"
            )
        rows_out.append({
            "base_value": base_val,
            "recalculated_score": pred_prob,
            "shap_sum": shap_sum,
            "contributions": grouped,
        })

    return {
        "model_key": model_key,
        "model_version": bundle["model_version"],
        "threshold": bundle["threshold"],
        "rows": rows_out,
    }


def explain_transaction(transaction_id: int) -> Optional[dict]:
    """Return SHAP explanation and score ledger for one transaction, or None if not found."""
    if (
        not isinstance(transaction_id, int)
        or isinstance(transaction_id, bool)
        or transaction_id <= 0
    ):
        raise ValueError("transaction_id must be a positive integer.")

    txn = transaction_service.get_transaction_by_id(transaction_id)
    if txn is None:
        return None

    stored_score_raw = txn.get("FraudScore")
    stored_prediction = txn.get("FraudPrediction")
    stored_risk_status = txn.get("RiskStatus")
    stored_model_version = txn.get("ModelVersion")

    # Unscored transactions: do not present an ML contribution or a three-part ledger.
    if stored_risk_status == "NOT_SCORED" or stored_score_raw is None:
        return {
            "transaction_id": transaction_id,
            "status": "unscored",
            "supported": False,
            "scored": False,
            "model_key": None,
            "model_version": None,
            "stored_score": None,
            "recalculated_score": None,
            "score_diff": None,
            "matches_stored": None,
            "prediction": stored_prediction,
            "risk_status": stored_risk_status,
            "message": "Transaction has not been scored yet. Run ML scoring to generate SHAP explanations and the score ledger.",
            "warning": None,
            "ml_explanation": None,
            "score_ledger": None,
        }

    stored_score = float(stored_score_raw)
    model_key = _resolve_model_key_from_version(stored_model_version)
    if model_key is None:
        return {
            "transaction_id": transaction_id,
            "status": "unsupported",
            "supported": False,
            "scored": True,
            "model_key": None,
            "model_version": stored_model_version,
            "stored_score": stored_score,
            "recalculated_score": None,
            "score_diff": None,
            "matches_stored": None,
            "prediction": stored_prediction,
            "risk_status": stored_risk_status,
            "message": "explanation unsupported",
            "warning": None,
            "ml_explanation": None,
            "score_ledger": None,
        }

    try:
        bundle = scoring_service._load_model_bundle(model_key)
    except Exception as exc:
        raise ExplainerUnavailableError("Model artifact is unavailable.") from exc

    pipe = bundle["pipeline"]
    if not hasattr(pipe, "steps") or len(pipe.steps) < 2 or not isinstance(pipe[-1], RandomForestClassifier):
        return {
            "transaction_id": transaction_id,
            "status": "unsupported",
            "supported": False,
            "scored": True,
            "model_key": model_key,
            "model_version": stored_model_version,
            "stored_score": stored_score,
            "recalculated_score": None,
            "score_diff": None,
            "matches_stored": None,
            "prediction": stored_prediction,
            "risk_status": stored_risk_status,
            "message": "explanation unsupported",
            "warning": None,
            "ml_explanation": None,
            "score_ledger": None,
        }

    context = transaction_service.get_customer_transaction_history([transaction_id])
    valid_targets, skipped_invalid = scoring_service._validate_raw_transaction_rows(
        context["raw_transactions"]
    )
    if not valid_targets:
        reason = skipped_invalid[0]["reason"] if skipped_invalid else "Invalid transaction fields."
        raise ExplainerVerificationError(f"Cannot build inference features: {reason}")

    valid_history, _ = scoring_service._validate_raw_transaction_rows(context["history"])
    raw_df = pd.DataFrame(valid_history + valid_targets)
    for forbidden_col in FORBIDDEN_RAW_COLUMNS:
        if forbidden_col in raw_df.columns:
            raw_df = raw_df.drop(columns=[forbidden_col])

    features_df = build_inference_features(raw_df, bundle["merchant_map"])
    target_df = features_df[features_df["TransactionID"] == transaction_id].reset_index(drop=True)
    if len(target_df) != 1:
        raise ExplainerVerificationError("Feature builder did not produce exactly one target row.")

    shap_result = compute_shap_for_features_df(model_key, target_df)
    row_shap = shap_result["rows"][0]
    base_value = row_shap["base_value"]
    recalculated_score = row_shap["recalculated_score"]
    contributions = sorted(
        row_shap["contributions"],
        key=lambda item: item["abs_shap"],
        reverse=True,
    )

    score_diff = abs(recalculated_score - stored_score)
    matches_stored = score_diff <= STORED_SCORE_TOLERANCE
    warning = None
    if not matches_stored:
        warning = (
            f"Recalculated model score ({recalculated_score:.4f}) differs from stored "
            f"FraudScore ({stored_score:.4f}) by {score_diff:.4f} (> {STORED_SCORE_TOLERANCE:.4f}). "
            "Score ledger is hidden until scores are reconciled."
        )

    top_8 = contributions[:8]
    other_features = contributions[8:]
    other_sum = float(sum(item["shap_value"] for item in other_features))

    ml_explanation = {
        "model_key": model_key,
        "model_version": bundle["model_version"],
        "threshold": bundle["threshold"],
        "base_value": base_value,
        "recalculated_score": recalculated_score,
        "additivity_error": abs(row_shap["shap_sum"] - recalculated_score),
        "top_features": top_8,
        "other_features_sum": other_sum,
        "other_features_count": len(other_features),
        "all_features": contributions,
    }

    score_ledger = None
    if matches_stored:
        w_ml = hybrid_risk_service.DEFAULT_HYBRID_WEIGHTS["ml_weight"]
        w_b = hybrid_risk_service.DEFAULT_HYBRID_WEIGHTS["behavioural_weight"]
        w_g = hybrid_risk_service.DEFAULT_HYBRID_WEIGHTS["graph_weight"]

        b_breakdown = hybrid_risk_service.compute_behavioural_breakdown(transaction_id)
        g_breakdown = graph_service.get_transaction_graph_breakdown(transaction_id) or {
            "raw_score": 0.0,
            "clamped": False,
            "graph_risk_score": 0.0,
            "rules": [],
        }

        ml_base_contrib = w_ml * base_value
        ml_shap_contribs = [
            {
                "feature": item["feature"],
                "raw_value": item["raw_value"],
                "shap_value": item["shap_value"],
                "weighted_contribution": w_ml * item["shap_value"],
            }
            for item in contributions
        ]
        ml_total_contrib = ml_base_contrib + sum(c["weighted_contribution"] for c in ml_shap_contribs)

        b_rules_weighted = [
            {
                **rule,
                "weighted_contribution": w_b * rule["effective_weight"],
            }
            for rule in b_breakdown["rules"]
        ]
        b_total_contrib = sum(r["weighted_contribution"] for r in b_rules_weighted)

        g_rules_weighted = [
            {
                **rule,
                "weighted_contribution": w_g * rule["effective_weight"],
            }
            for rule in g_breakdown["rules"]
        ]
        g_total_contrib = sum(r["weighted_contribution"] for r in g_rules_weighted)

        ledger_total = ml_total_contrib + b_total_contrib + g_total_contrib
        hybrid_assessment = hybrid_risk_service.assess_transaction_hybrid_risk(transaction_id)
        hybrid_score = (
            hybrid_assessment["final_hybrid_assessment"]["hybrid_risk_score"]
            if hybrid_assessment
            else round(ledger_total, 4)
        )

        score_ledger = {
            "weights": {"ml": w_ml, "behavioural": w_b, "graph": w_g},
            "ml_base_contribution": ml_base_contrib,
            "ml_feature_contributions": ml_shap_contribs,
            "ml_total_contribution": ml_total_contrib,
            "behavioural_component": {
                "label": "rule overlay on signals the model already uses",
                "raw_score": b_breakdown["raw_score"],
                "score": b_breakdown["behavioural_risk_score"],
                "clamped": b_breakdown["clamped"],
                "total_contribution": b_total_contrib,
                "rules": b_rules_weighted,
            },
            "graph_component": {
                "raw_score": g_breakdown["raw_score"],
                "score": g_breakdown["graph_risk_score"],
                "clamped": g_breakdown["clamped"],
                "total_contribution": g_total_contrib,
                "rules": g_rules_weighted,
            },
            "ledger_total": ledger_total,
            "hybrid_risk_score": hybrid_score,
            "hybrid_risk_level": (
                hybrid_assessment["final_hybrid_assessment"]["hybrid_risk_level"]
                if hybrid_assessment
                else None
            ),
            "ledger_matches_hybrid": abs(ledger_total - hybrid_score) <= 0.0002,
        }

    return {
        "transaction_id": transaction_id,
        "status": "ok" if matches_stored else "score_mismatch",
        "supported": True,
        "scored": True,
        "model_key": model_key,
        "model_version": bundle["model_version"],
        "stored_score": stored_score,
        "recalculated_score": recalculated_score,
        "score_diff": round(score_diff, 6),
        "matches_stored": matches_stored,
        "prediction": stored_prediction,
        "risk_status": stored_risk_status,
        "message": None,
        "warning": warning,
        "ml_explanation": ml_explanation,
        "score_ledger": score_ledger,
    }


def get_global_explainability(experiments_dir: Optional[Path] = None) -> dict:
    """Read precomputed global mean |SHAP| importance JSON from ml/experiments/."""
    target_dir = experiments_dir or EXPERIMENTS_DIR
    artifact_path = target_dir / GLOBAL_SHAP_FILENAME
    if not artifact_path.exists():
        raise ExplainerUnavailableError(
            "Global SHAP importance artifact is unavailable."
        )
    try:
        data = json.loads(artifact_path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise ExplainerUnavailableError(
            "Failed to parse global SHAP importance artifact."
        ) from exc

    if not isinstance(data, dict) or "features" not in data:
        raise ExplainerUnavailableError("Invalid global SHAP importance artifact.")
    return data
