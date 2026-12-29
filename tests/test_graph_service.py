"""Tests for NetworkX graph construction, temporal leakage prevention, algorithms, and API routes."""

from datetime import datetime, timedelta
from unittest.mock import patch

from fastapi.testclient import TestClient
import pandas as pd

from backend.auth_service import get_current_user
import backend.graph_service as graph_service
from backend.main import app
from ml.graph_features import TEMPORAL_GRAPH_FEATURES, build_temporal_graph_features


def _sample_rows():
    t0 = datetime(2025, 6, 1, 10, 0, 0)
    return [
        # Cycle: 1001 -> 1002 -> 1003 -> 1001
        {
            "TransactionID": 1,
            "TransactionTimestamp": t0,
            "Amount": 5000.0,
            "SenderAccountNumber": 1001,
            "ReceiverAccountNumber": 1002,
            "ReceiverUPIID": None,
            "TransactionTypeName": "P2P_UPI",
            "MerchantID": None,
            "MerchantName": None,
            "MerchantCategory": None,
            "FraudScore": None,
            "FraudPrediction": None,
            "RiskStatus": "NOT_SCORED",
            "SenderCustomerID": 1,
            "SenderAccountStatus": "ACTIVE",
        },
        {
            "TransactionID": 2,
            "TransactionTimestamp": t0 + timedelta(minutes=10),
            "Amount": 4800.0,
            "SenderAccountNumber": 1002,
            "ReceiverAccountNumber": 1003,
            "ReceiverUPIID": None,
            "TransactionTypeName": "P2P_UPI",
            "MerchantID": None,
            "MerchantName": None,
            "MerchantCategory": None,
            "FraudScore": None,
            "FraudPrediction": None,
            "RiskStatus": "NOT_SCORED",
            "SenderCustomerID": 2,
            "SenderAccountStatus": "ACTIVE",
        },
        {
            "TransactionID": 3,
            "TransactionTimestamp": t0 + timedelta(minutes=20),
            "Amount": 4700.0,
            "SenderAccountNumber": 1003,
            "ReceiverAccountNumber": 1001,
            "ReceiverUPIID": None,
            "TransactionTypeName": "P2P_UPI",
            "MerchantID": None,
            "MerchantName": None,
            "MerchantCategory": None,
            "FraudScore": 0.85,
            "FraudPrediction": "FRAUDULENT",
            "RiskStatus": "HIGH",
            "SenderCustomerID": 3,
            "SenderAccountStatus": "ACTIVE",
        },
        # Repeated rapid transfer 1001 -> 1002
        {
            "TransactionID": 4,
            "TransactionTimestamp": t0 + timedelta(minutes=30),
            "Amount": 1200.0,
            "SenderAccountNumber": 1001,
            "ReceiverAccountNumber": 1002,
            "ReceiverUPIID": None,
            "TransactionTypeName": "P2P_UPI",
            "MerchantID": None,
            "MerchantName": None,
            "MerchantCategory": None,
            "FraudScore": None,
            "FraudPrediction": None,
            "RiskStatus": "NOT_SCORED",
            "SenderCustomerID": 1,
            "SenderAccountStatus": "ACTIVE",
        },
        # External UPI + CNP merchant
        {
            "TransactionID": 5,
            "TransactionTimestamp": t0 + timedelta(minutes=40),
            "Amount": 900.0,
            "SenderAccountNumber": 1001,
            "ReceiverAccountNumber": None,
            "ReceiverUPIID": "ext@synthupi",
            "TransactionTypeName": "P2P_UPI",
            "MerchantID": None,
            "MerchantName": None,
            "MerchantCategory": None,
            "FraudScore": None,
            "FraudPrediction": None,
            "RiskStatus": "NOT_SCORED",
            "SenderCustomerID": 1,
            "SenderAccountStatus": "ACTIVE",
        },
        {
            "TransactionID": 6,
            "TransactionTimestamp": t0 + timedelta(minutes=50),
            "Amount": 2000.0,
            "SenderAccountNumber": 1001,
            "ReceiverAccountNumber": None,
            "ReceiverUPIID": None,
            "TransactionTypeName": "CNP_ECOM",
            "MerchantID": 7,
            "MerchantName": "Nova Electronics",
            "MerchantCategory": "Electronics",
            "FraudScore": None,
            "FraudPrediction": None,
            "RiskStatus": "NOT_SCORED",
            "SenderCustomerID": 1,
            "SenderAccountStatus": "ACTIVE",
        },
    ]


def test_directed_weighted_graph_and_channel_separation():
    rows = _sample_rows()
    g_no_merch = graph_service.build_transaction_graph(rows, include_external_upi=True, include_merchants=False)
    assert "acct:1001" in g_no_merch
    assert "upi:ext@synthupi" in g_no_merch
    assert "merch:7" not in g_no_merch
    assert g_no_merch["acct:1001"]["acct:1002"]["tx_count"] == 2
    assert g_no_merch["acct:1001"]["acct:1002"]["total_amount"] == 6200.0

    g_with_merch = graph_service.build_transaction_graph(rows, include_external_upi=True, include_merchants=True)
    assert "merch:7" in g_with_merch
    assert g_with_merch["acct:1001"]["merch:7"]["edge_type"] == "MERCHANT_PAYMENT"


def test_cycle_detection_and_communities():
    g = graph_service.build_transaction_graph(_sample_rows(), include_external_upi=True, include_merchants=False)
    acct_only = g.subgraph([n for n, d in g.nodes(data=True) if d.get("node_type") == "ACCOUNT"])
    cycles = graph_service._detect_cycles_fast(acct_only, max_length=4)
    assert any(set(c) == {"acct:1001", "acct:1002", "acct:1003"} for c in cycles)

    comms, node_to_comm = graph_service._compute_communities(g)
    assert len(comms) >= 1
    assert "acct:1001" in node_to_comm


def test_empty_graph_handling(monkeypatch):
    monkeypatch.setattr(graph_service, "_fetch_graph_rows", lambda **_: [])
    ov = graph_service.get_graph_overview()
    assert ov["node_count"] == 0
    assert ov["cycle_count"] == 0
    pats = graph_service.get_suspicious_patterns()
    assert pats["patterns"] == []


def test_temporal_graph_features_no_future_leakage():
    df_full = pd.DataFrame(_sample_rows())
    feats_full = build_temporal_graph_features(df_full)
    # Prefix of first 3 rows must produce identical features for transactions 1..3
    feats_prefix = build_temporal_graph_features(df_full.iloc[:3].copy())

    assert list(feats_full.columns) == ["TransactionID"] + TEMPORAL_GRAPH_FEATURES
    pd.testing.assert_frame_equal(
        feats_full.iloc[:3].reset_index(drop=True),
        feats_prefix.reset_index(drop=True),
    )
    # Transaction 3 (1003 -> 1001) sees 1001's prior outgoing edge, and Transaction 4 sees pair_tx_count=1
    assert feats_full.loc[3, "graph_pair_tx_count"] == 1.0
    # Empty DataFrame handled cleanly
    empty_feats = build_temporal_graph_features(df_full.iloc[:0].copy())
    assert empty_feats.empty


def test_graph_api_auth_and_endpoints():
    client = TestClient(app)
    for path in [
        "/api/v1/graph/overview",
        "/api/v1/graph/accounts/1001",
        "/api/v1/graph/accounts/1001/neighbors",
        "/api/v1/graph/clusters",
        "/api/v1/graph/suspicious-patterns",
        "/api/v1/graph/transactions/1",
    ]:
        assert client.get(path).status_code == 401

    app.dependency_overrides[get_current_user] = lambda: {"user_id": 1, "username": "synthetic_analyst", "role": "FRAUD_ANALYST"}
    try:
        with patch("backend.graph_service.get_graph_overview", return_value={"node_count": 4, "edge_count": 4}), \
             patch("backend.graph_service.get_account_graph_profile", return_value={"account_number": 1001, "reasons": ["OK"]}), \
             patch("backend.graph_service.get_account_neighbors", return_value={"center_node": "acct:1001", "nodes": [], "edges": [], "truncated": False}), \
             patch("backend.graph_service.get_graph_clusters", return_value={"clusters": [], "count": 0, "total": 0, "limit": 20, "offset": 0}), \
             patch("backend.graph_service.get_suspicious_patterns", return_value={"patterns": [], "count": 0, "total": 0, "limit": 50, "offset": 0}), \
             patch("backend.graph_service.get_transaction_graph_context", return_value=None), \
             patch("backend.hybrid_risk_service.assess_transaction_hybrid_risk", return_value={"transaction_id": 1, "final_hybrid_assessment": {"hybrid_risk_level": "LOW"}}):
            assert client.get("/api/v1/graph/overview").status_code == 200
            assert client.get("/api/v1/graph/accounts/1001").status_code == 200
            assert client.get("/api/v1/graph/accounts/1001/neighbors").status_code == 200
            assert client.get("/api/v1/graph/clusters").status_code == 200
            assert client.get("/api/v1/graph/suspicious-patterns").status_code == 200
            assert client.get("/api/v1/graph/transactions/999999").status_code == 404
            assert client.get("/api/v1/hybrid/transactions/1").status_code == 200
    finally:
        app.dependency_overrides.clear()
