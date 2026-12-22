"""Configurable, explainable Hybrid Risk Assessment combining:
1. Saved ML model probability & prediction (intact, never altered silently)
2. Strictly prior behavioural anomaly indicators
3. Strictly prior NetworkX graph risk indicators
4. Weighted hybrid risk score + structured analyst-inspectable explanations
"""

from typing import Optional

import pandas as pd

from backend import graph_service, transaction_service
from ml.features import build_inference_features

DEFAULT_HYBRID_WEIGHTS = {
    "ml_weight": 0.70,
    "behavioural_weight": 0.15,
    "graph_weight": 0.15,
}


def _evaluate_behavioural_rules(row: pd.Series) -> dict:
    """Evaluate strictly prior behavioural anomaly rules and expose rule-level breakdown."""
    amount_z = float(row["amount_zscore_sender"])
    vel_10m = int(row["sender_txn_count_10m"])
    vel_60m = int(row["sender_txn_count_60m"])
    fanout_60m = int(row["sender_fanout_60m"])
    is_night = bool(int(row["is_night"]))
    is_new_recv = bool(int(row["is_new_receiver"]))
    dev_changed = bool(int(row["device_changed_for_account"]))
    loc_changed = bool(int(row["location_changed_for_account"]))

    rule_specs = [
        (
            "B_VELOCITY",
            f"Elevated outgoing velocity ({vel_10m} in 10m, {vel_60m} in 60m)",
            0.30,
            vel_60m >= 3 or vel_10m >= 2,
        ),
        (
            "B_AMOUNT_Z",
            f"Transfer amount deviates +{amount_z:.1f}σ from sender's prior mean",
            0.25,
            amount_z >= 2.5,
        ),
        (
            "B_FANOUT_60M",
            f"Rapid fan-out to {fanout_60m} distinct receivers within 60 minutes",
            0.20,
            fanout_60m >= 2,
        ),
        (
            "B_NEW_RECV_AMOUNT",
            "New receiver combined with above-baseline transfer amount",
            0.15,
            is_new_recv and amount_z >= 1.5,
        ),
        (
            "B_DEVICE_LOC_CHANGE",
            "Device or geolocation differs from account's prior CNP baseline",
            0.20,
            dev_changed or loc_changed,
        ),
        (
            "B_NIGHT_WINDOW",
            "Transaction occurred during nocturnal window (00:00–05:59)",
            0.10,
            is_night,
        ),
    ]

    reasons = []
    raw_score = 0.0
    fired_rules = []
    for rule_id, reason_text, weight, fired in rule_specs:
        if fired:
            reasons.append(reason_text)
            raw_score += weight
            fired_rules.append({
                "rule_id": rule_id,
                "label": reason_text,
                "weight": weight,
                "overlaps_model_input": True,
            })

    clamped = raw_score > 1.0
    scale = (1.0 / raw_score) if clamped else 1.0
    for rule in fired_rules:
        rule["effective_weight"] = round(rule["weight"] * scale, 6)

    if not reasons:
        reasons.append("Behavioural velocity, amount, and device profile match historical baseline.")

    return {
        "behavioural_risk_score": round(min(1.0, raw_score), 4),
        "raw_score": round(raw_score, 6),
        "clamped": clamped,
        "rules": fired_rules,
        "amount_zscore_sender": round(amount_z, 3),
        "sender_txn_count_10m": vel_10m,
        "sender_txn_count_60m": vel_60m,
        "sender_fanout_60m": fanout_60m,
        "is_night": is_night,
        "is_new_receiver": is_new_recv,
        "device_changed": dev_changed,
        "location_changed": loc_changed,
        "reasons": reasons,
    }


def compute_behavioural_breakdown(txn_id: int) -> dict:
    """Compute strictly prior behavioural rules with per-rule weights and clamping metadata."""
    ctx = transaction_service.get_customer_transaction_history([txn_id])
    combined = ctx["history"] + ctx["raw_transactions"]
    raw_df = pd.DataFrame(combined)
    # Build label-free base features using neutral mapping (behavioural only)
    neutral_map = {"global_rate": 0.03, "merchant_rates": {}}
    feats = build_inference_features(raw_df, neutral_map)
    row = feats[feats["TransactionID"] == txn_id].iloc[0]
    return _evaluate_behavioural_rules(row)


def _compute_behavioural_indicators(txn_id: int) -> dict:
    """Compute strictly prior behavioural anomaly indicators without ground-truth labels."""
    full = compute_behavioural_breakdown(txn_id)
    return {
        "behavioural_risk_score": full["behavioural_risk_score"],
        "amount_zscore_sender": full["amount_zscore_sender"],
        "sender_txn_count_10m": full["sender_txn_count_10m"],
        "sender_txn_count_60m": full["sender_txn_count_60m"],
        "sender_fanout_60m": full["sender_fanout_60m"],
        "is_night": full["is_night"],
        "is_new_receiver": full["is_new_receiver"],
        "device_changed": full["device_changed"],
        "location_changed": full["location_changed"],
        "reasons": full["reasons"],
    }


def assess_transaction_hybrid_risk(
    transaction_id: int,
    ml_weight: float = DEFAULT_HYBRID_WEIGHTS["ml_weight"],
    behavioural_weight: float = DEFAULT_HYBRID_WEIGHTS["behavioural_weight"],
    graph_weight: float = DEFAULT_HYBRID_WEIGHTS["graph_weight"],
) -> Optional[dict]:
    """Return separate ML, behavioural, graph, and combined hybrid risk assessment."""
    if not isinstance(transaction_id, int) or isinstance(transaction_id, bool) or transaction_id <= 0:
        raise ValueError("transaction_id must be a positive integer.")

    for w_name, w_val in (
        ("ml_weight", ml_weight),
        ("behavioural_weight", behavioural_weight),
        ("graph_weight", graph_weight),
    ):
        if w_val < 0 or w_val > 1:
            raise ValueError(f"{w_name} must be between 0 and 1.")

    txn = transaction_service.get_transaction_by_id(transaction_id)
    if txn is None:
        return None

    behavioural = _compute_behavioural_indicators(transaction_id)
    graph_ctx = graph_service.get_transaction_graph_context(transaction_id)

    ml_prob = float(txn["FraudScore"]) if txn.get("FraudScore") is not None else None
    ml_output = {
        "scored": ml_prob is not None,
        "fraud_probability": ml_prob,
        "prediction": txn.get("FraudPrediction"),
        "risk_status": txn.get("RiskStatus"),
        "model_version": txn.get("ModelVersion"),
    }

    beh_score = behavioural["behavioural_risk_score"]
    graph_score = graph_ctx["graph_risk_score"] if graph_ctx else 0.0

    if ml_prob is not None:
        total_w = ml_weight + behavioural_weight + graph_weight
        if total_w <= 0:
            raise ValueError("Sum of weights must be positive.")
        hybrid_score = (
            ml_weight * ml_prob
            + behavioural_weight * beh_score
            + graph_weight * graph_score
        ) / total_w
        scoring_mode = "ML_BEHAVIOURAL_GRAPH"
    else:
        bg_total = behavioural_weight + graph_weight
        if bg_total > 0:
            hybrid_score = (behavioural_weight * beh_score + graph_weight * graph_score) / bg_total
        else:
            hybrid_score = 0.5 * beh_score + 0.5 * graph_score
        scoring_mode = "BEHAVIOURAL_GRAPH_ONLY_UNSCORED"

    hybrid_score = round(min(1.0, max(0.0, hybrid_score)), 4)

    if hybrid_score >= 0.50 or (ml_prob is not None and txn.get("FraudPrediction") == "FRAUDULENT" and hybrid_score >= 0.25):
        hybrid_level = "HIGH"
    elif hybrid_score >= 0.20:
        hybrid_level = "MEDIUM"
    else:
        hybrid_level = "LOW"

    explanations = []
    if ml_prob is not None:
        explanations.append(
            f"ML model ({txn.get('ModelVersion') or 'saved'}) output probability {ml_prob:.4f} ({txn.get('FraudPrediction')})"
        )
    else:
        explanations.append("Transaction has not been ML-scored yet; assessment uses behavioural + graph signals only.")
    explanations.extend(behavioural["reasons"])
    if graph_ctx:
        explanations.extend(graph_ctx["reasons"])

    return {
        "transaction_id": transaction_id,
        "ml_assessment": ml_output,
        "behavioural_indicators": behavioural,
        "graph_indicators": graph_ctx,
        "final_hybrid_assessment": {
            "scoring_mode": scoring_mode,
            "weights": {
                "ml_weight": ml_weight,
                "behavioural_weight": behavioural_weight,
                "graph_weight": graph_weight,
            },
            "hybrid_risk_score": hybrid_score,
            "hybrid_risk_level": hybrid_level,
            "explanations": explanations,
        },
    }
