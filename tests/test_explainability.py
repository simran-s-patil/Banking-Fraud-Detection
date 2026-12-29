"""Tests for Phase 1 SHAP explainability, score ledger, and API endpoints."""

from datetime import datetime, timedelta
from decimal import Decimal
from fastapi.testclient import TestClient
import pandas as pd

from backend import (
    auth_service,
    explainability_service,
    graph_service,
    hybrid_risk_service,
    main as main_module,
    scoring_service,
    transaction_service,
)


def _sample_raw_rows():
    base_ts = datetime(2025, 11, 10, 2, 15, 0)
    acct_created = datetime(2024, 1, 10, 10, 0, 0)
    history = [
        {
            "TransactionID": 101,
            "TransactionTimestamp": base_ts - timedelta(days=5),
            "Amount": Decimal("1200.00"),
            "TransactionTypeName": "CNP_ECOM",
            "SenderAccountNumber": 100000000001,
            "SenderCustomerID": 1,
            "SenderAccountType": "Savings",
            "SenderAccountCreatedAt": acct_created,
            "ReceiverAccountNumber": None,
            "ReceiverUPIID": None,
            "MerchantID": 5,
            "MerchantCategory": "Groceries",
            "DeviceID": "dev_111111111111",
            "IPAddress": "192.0.2.10",
            "Location": "Bengaluru, Karnataka",
            "CardReferenceToken": "tok_abcdefghijklmno",
        },
        {
            "TransactionID": 102,
            "TransactionTimestamp": base_ts - timedelta(minutes=20),
            "Amount": Decimal("1500.00"),
            "TransactionTypeName": "P2P_UPI",
            "SenderAccountNumber": 100000000001,
            "SenderCustomerID": 1,
            "SenderAccountType": "Savings",
            "SenderAccountCreatedAt": acct_created,
            "ReceiverAccountNumber": 100000000002,
            "ReceiverUPIID": None,
            "MerchantID": None,
            "MerchantCategory": None,
            "DeviceID": None,
            "IPAddress": None,
            "Location": None,
            "CardReferenceToken": None,
        },
    ]
    target = {
        "TransactionID": 103,
        "TransactionTimestamp": base_ts,
        "Amount": Decimal("45000.00"),
        "TransactionTypeName": "CNP_ECOM",
        "SenderAccountNumber": 100000000001,
        "SenderCustomerID": 1,
        "SenderAccountType": "Savings",
        "SenderAccountCreatedAt": acct_created,
        "ReceiverAccountNumber": None,
        "ReceiverUPIID": None,
        "MerchantID": 12,
        "MerchantCategory": "Electronics",
        "DeviceID": "dev_222222222222",
        "IPAddress": "198.51.100.44",
        "Location": "Mumbai, Maharashtra",
        "CardReferenceToken": "tok_abcdefghijklmno",
    }
    return history, target


def _mock_explain_context(monkeypatch, stored_txn, history, target, graph_rows=None):
    monkeypatch.setattr(transaction_service, "get_transaction_by_id", lambda tid: stored_txn)
    monkeypatch.setattr(
        transaction_service,
        "get_customer_transaction_history",
        lambda tids: {"history": history, "raw_transactions": [target]},
    )
    monkeypatch.setattr(
        graph_service,
        "_compute_transaction_graph_context_full",
        lambda tid, window_days=None: {
            "transaction_id": tid,
            "as_of_timestamp": target["TransactionTimestamp"].isoformat(),
            "transaction_type": target["TransactionTypeName"],
            "sender_account_number": target["SenderAccountNumber"],
            "target_node": None,
            "prior_graph_nodes": 2,
            "prior_graph_edges": 1,
            "sender_out_degree": 1,
            "sender_in_degree": 0,
            "sender_weighted_out": 1500.0,
            "sender_weighted_in": 0.0,
            "receiver_in_degree": 0,
            "prior_pair_tx_count": 0,
            "is_reciprocal_edge": False,
            "graph_risk_score": 0.0 if graph_rows is None else graph_rows["graph_risk_score"],
            "reasons": ["Prior graph neighborhood shows normal transfer topology."],
            "_breakdown": graph_rows
            or {
                "raw_score": 0.0,
                "clamped": False,
                "graph_risk_score": 0.0,
                "rules": [],
            },
        },
    )


def test_shap_additivity_class_selection_and_onehot_grouping(monkeypatch):
    history, target = _sample_raw_rows()
    bundle = scoring_service._load_model_bundle("random_forest_full_disposable_33070")
    raw_df = pd.DataFrame(history + [target])
    from ml.features import build_inference_features

    feats = build_inference_features(raw_df, bundle["merchant_map"])
    target_df = feats[feats["TransactionID"] == 103].reset_index(drop=True)
    expected_prob = float(bundle["pipeline"].predict_proba(target_df[bundle["feature_columns"]])[:, 1][0])

    stored_txn = {
        **target,
        "FraudScore": Decimal(f"{expected_prob:.4f}"),
        "FraudPrediction": "FRAUDULENT" if expected_prob >= bundle["threshold"] else "LEGITIMATE",
        "RiskStatus": "HIGH" if expected_prob >= bundle["threshold"] else "LOW",
        "ModelVersion": "random_forest_full_disposable_33070",
    }
    _mock_explain_context(monkeypatch, stored_txn, history, target)

    res = explainability_service.explain_transaction(103)
    assert res["status"] == "ok"
    assert res["matches_stored"] is True

    ml_exp = res["ml_explanation"]
    assert len(ml_exp["all_features"]) == 30
    assert len(ml_exp["top_features"]) == 8
    assert ml_exp["other_features_count"] == 22

    # Additivity: base_value + sum(all 30 grouped SHAP values) == predict_proba within 1e-6
    total_shap = sum(c["shap_value"] for c in ml_exp["all_features"])
    assert abs((ml_exp["base_value"] + total_shap) - expected_prob) <= 1e-6
    assert abs((ml_exp["base_value"] + sum(c["shap_value"] for c in ml_exp["top_features"]) + ml_exp["other_features_sum"]) - expected_prob) <= 1e-6

    # Raw values returned, never scaled
    by_name = {c["feature"]: c for c in ml_exp["all_features"]}
    assert by_name["amount"]["raw_value"] == 45000.0
    assert by_name["merchant_category"]["raw_value"] == "Electronics"
    assert by_name["sender_account_type"]["raw_value"] == "Savings"


def test_ledger_equality_with_hybrid_score_and_b_overlap_flag(monkeypatch):
    history, target = _sample_raw_rows()
    bundle = scoring_service._load_model_bundle("random_forest_full_disposable_33070")
    from ml.features import build_inference_features

    feats = build_inference_features(pd.DataFrame(history + [target]), bundle["merchant_map"])
    target_df = feats[feats["TransactionID"] == 103].reset_index(drop=True)
    prob = float(bundle["pipeline"].predict_proba(target_df[bundle["feature_columns"]])[:, 1][0])

    stored_txn = {
        **target,
        "FraudScore": Decimal(f"{prob:.4f}"),
        "FraudPrediction": "FRAUDULENT" if prob >= bundle["threshold"] else "LEGITIMATE",
        "RiskStatus": "HIGH" if prob >= bundle["threshold"] else "LOW",
        "ModelVersion": "random_forest_full_disposable_33070",
    }
    _mock_explain_context(monkeypatch, stored_txn, history, target)

    res = explainability_service.explain_transaction(103)
    hybrid = hybrid_risk_service.assess_transaction_hybrid_risk(103)
    ledger = res["score_ledger"]
    assert ledger is not None
    # Allow for FraudScore 4-decimal storage rounding (0.70 * 0.0001) + hybrid 4-decimal rounding
    assert abs(ledger["ledger_total"] - hybrid["final_hybrid_assessment"]["hybrid_risk_score"]) <= 0.0002
    assert ledger["behavioural_component"]["label"] == "rule overlay on signals the model already uses"
    assert len(ledger["behavioural_component"]["rules"]) > 0
    assert all(r["overlaps_model_input"] is True for r in ledger["behavioural_component"]["rules"])


def test_clamped_b_and_g_proportional_scaling(monkeypatch):
    # All 6 B rules fire -> raw sum = 1.20 -> clamped=True, proportional scaling sums to 1.0
    row = pd.Series({
        "amount_zscore_sender": 3.5,
        "sender_txn_count_10m": 3,
        "sender_txn_count_60m": 5,
        "sender_fanout_60m": 4,
        "is_night": 1,
        "is_new_receiver": 1,
        "device_changed_for_account": 1,
        "location_changed_for_account": 1,
    })
    b_res = hybrid_risk_service._evaluate_behavioural_rules(row)
    assert b_res["raw_score"] == 1.2
    assert b_res["clamped"] is True
    assert b_res["behavioural_risk_score"] == 1.0
    assert abs(sum(r["effective_weight"] for r in b_res["rules"]) - 1.0) <= 1e-5
    assert all(r["overlaps_model_input"] is True for r in b_res["rules"])

    # All 5 G rules fire -> raw sum = 1.05 -> clamped=True, proportional scaling sums to 1.0
    g_res = graph_service._evaluate_transaction_graph_rules(
        s_out_deg=20,
        r_in_deg=12,
        is_reciprocal=True,
        pair_count=5,
        is_new_target_active_sender=True,
    )
    assert g_res["raw_score"] == 1.05
    assert g_res["clamped"] is True
    assert g_res["graph_risk_score"] == 1.0
    assert abs(sum(r["effective_weight"] for r in g_res["rules"]) - 1.0) <= 1e-5

    # Unchanged B and G public outputs
    history, target = _sample_raw_rows()
    _mock_explain_context(monkeypatch, target, history, target)
    beh = hybrid_risk_service._compute_behavioural_indicators(103)
    assert set(beh.keys()) == {
        "behavioural_risk_score",
        "amount_zscore_sender",
        "sender_txn_count_10m",
        "sender_txn_count_60m",
        "sender_fanout_60m",
        "is_night",
        "is_new_receiver",
        "device_changed",
        "location_changed",
        "reasons",
    }
    g_ctx = graph_service.get_transaction_graph_context(103)
    assert "_breakdown" not in g_ctx


def test_unscored_unsupported_and_score_mismatch_cases(monkeypatch):
    history, target = _sample_raw_rows()

    # 1. Unscored: no ML contribution and no three-part ledger
    unscored_txn = {**target, "FraudScore": None, "FraudPrediction": None, "RiskStatus": "NOT_SCORED", "ModelVersion": None}
    _mock_explain_context(monkeypatch, unscored_txn, history, target)
    res_unscored = explainability_service.explain_transaction(103)
    assert res_unscored["status"] == "unscored"
    assert res_unscored["matches_stored"] is None
    assert res_unscored["ml_explanation"] is None
    assert res_unscored["score_ledger"] is None

    # 2. Unsupported model (Logistic Regression): never explained with forest
    lr_txn = {
        **target,
        "FraudScore": Decimal("0.5000"),
        "FraudPrediction": "LEGITIMATE",
        "RiskStatus": "LOW",
        "ModelVersion": "logistic_regression_full_disposable_33070",
    }
    _mock_explain_context(monkeypatch, lr_txn, history, target)
    res_lr = explainability_service.explain_transaction(103)
    assert res_lr["status"] == "unsupported"
    assert res_lr["message"] == "explanation unsupported"
    assert res_lr["ml_explanation"] is None
    assert res_lr["score_ledger"] is None

    # 3. Score mismatch (> 0.0001): show both, warn, hide ledger
    mismatch_txn = {
        **target,
        "FraudScore": Decimal("0.9900"),
        "FraudPrediction": "FRAUDULENT",
        "RiskStatus": "HIGH",
        "ModelVersion": "random_forest_full_disposable_33070",
    }
    _mock_explain_context(monkeypatch, mismatch_txn, history, target)
    res_mm = explainability_service.explain_transaction(103)
    assert res_mm["status"] == "score_mismatch"
    assert res_mm["matches_stored"] is False
    assert res_mm["stored_score"] == 0.99
    assert res_mm["recalculated_score"] is not None
    assert res_mm["warning"] is not None
    assert res_mm["score_ledger"] is None


def test_explainability_api_auth_404_503_and_global(monkeypatch):
    client = TestClient(main_module.app)

    # Unauthenticated -> 401
    assert client.get("/api/v1/explainability/transactions/103").status_code == 401
    assert client.get("/api/v1/explainability/global").status_code == 401

    # Authenticate
    valid_session = {
        "session_id": "b" * 64,
        "csrf_token": "c" * 64,
        "expires_at": "2099-01-01T00:00:00+00:00",
        "user": {"user_id": 1, "username": "analyst", "role": "FRAUD_ANALYST"},
    }
    monkeypatch.setattr(auth_service, "verify_session_cookie", lambda _: "b" * 64)
    monkeypatch.setattr(auth_service, "get_session_with_user", lambda _: valid_session)
    cookies = {auth_service.SESSION_COOKIE_NAME: "b" * 64 + ".sig"}

    # Unknown transaction -> 404
    monkeypatch.setattr(explainability_service, "explain_transaction", lambda tid: None)
    assert client.get("/api/v1/explainability/transactions/999999", cookies=cookies).status_code == 404

    # Unavailable -> 503 with no raw exception leakage
    def _raise_unavail(_):
        raise explainability_service.ExplainerUnavailableError("secret internal path /x/y")

    monkeypatch.setattr(explainability_service, "explain_transaction", _raise_unavail)
    r503 = client.get("/api/v1/explainability/transactions/103", cookies=cookies)
    assert r503.status_code == 503
    assert "secret internal path" not in r503.text

    # Global endpoint works from saved JSON
    rg = client.get("/api/v1/explainability/global", cookies=cookies)
    assert rg.status_code == 200
    assert rg.json()["sample_size"] == 500
    assert len(rg.json()["features"]) == 30
