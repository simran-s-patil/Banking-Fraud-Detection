"""Automated tests for query_service, customer_service, and ML inference features."""

from datetime import datetime
from unittest.mock import MagicMock

import pandas as pd
import pytest

import backend.customer_service as customer_service
import backend.query_service as query_service
from ml.features import build_inference_features


def _mock_db(monkeypatch, module, fetchone=None, fetchall=None):
    cursor = MagicMock()
    conn = MagicMock()
    cursor.fetchone.return_value = fetchone
    cursor.fetchall.side_effect = fetchall if fetchall is not None else [[]]
    conn.cursor.return_value = cursor
    monkeypatch.setattr(module, "get_connection", lambda: conn)
    return conn, cursor


def test_query_service_validates_filters():
    with pytest.raises(ValueError, match="limit"):
        query_service.search_transactions(limit=0)
    with pytest.raises(ValueError, match="offset"):
        query_service.search_transactions(offset=-1)
    with pytest.raises(ValueError, match="date_from"):
        query_service.search_transactions(date_from="not-a-date")
    with pytest.raises(ValueError, match="max_amount"):
        query_service.search_transactions(min_amount=500, max_amount=100)
    with pytest.raises(ValueError, match="risk_status"):
        query_service.search_transactions(risk_status="CRITICAL")
    with pytest.raises(ValueError, match="fraud_prediction"):
        query_service.search_transactions(fraud_prediction="UNKNOWN")
    with pytest.raises(ValueError, match="transaction_type"):
        query_service.search_transactions(transaction_type="WIRE")


def test_query_service_count_and_search(monkeypatch):
    conn, cur = _mock_db(monkeypatch, query_service, fetchone={"total": 7}, fetchall=[[{"TransactionID": 5}]])
    rows = query_service.search_transactions(min_amount=100, max_amount=1000, limit=10, offset=0)
    total = query_service.count_transactions(min_amount=100, max_amount=1000)
    assert rows == [{"TransactionID": 5}]
    assert total == 7
    assert conn.close.call_count == 2


def test_customer_service_validates_inputs():
    with pytest.raises(ValueError, match="limit"):
        customer_service.search_customers(limit=201)
    with pytest.raises(ValueError, match="account_type"):
        customer_service.search_customers(account_type="Checking")
    with pytest.raises(ValueError, match="max_balance"):
        customer_service.search_customers(min_balance=1000, max_balance=500)
    with pytest.raises(ValueError, match="customer_id"):
        customer_service.get_customer_detail(0)


def test_customer_detail_returns_none_when_missing(monkeypatch):
    conn, _ = _mock_db(monkeypatch, customer_service, fetchone=None)
    assert customer_service.get_customer_detail(99999) is None
    conn.close.assert_called_once()


def test_build_inference_features_prior_only_and_fallback():
    raw = pd.DataFrame([
        {
            "TransactionID": 1,
            "TransactionTimestamp": datetime(2025, 11, 1, 10, 0, 0),
            "Amount": 500.0,
            "SenderAccountNumber": 100000000001,
            "ReceiverAccountNumber": 100000000002,
            "ReceiverUPIID": None,
            "TransactionTypeName": "P2P_UPI",
            "MerchantID": None,
            "MerchantCategory": None,
            "DeviceID": None,
            "IPAddress": None,
            "Location": None,
            "CardReferenceToken": None,
            "SenderCustomerID": 1,
            "SenderAccountType": "Savings",
            "SenderAccountCreatedAt": datetime(2025, 1, 1, 0, 0, 0),
        },
        {
            "TransactionID": 2,
            "TransactionTimestamp": datetime(2025, 11, 1, 10, 15, 0),
            "Amount": 2500.0,
            "SenderAccountNumber": 100000000001,
            "ReceiverAccountNumber": None,
            "ReceiverUPIID": None,
            "TransactionTypeName": "CNP_ECOM",
            "MerchantID": 9999,  # unseen merchant -> falls back to global_rate
            "MerchantCategory": "Electronics",
            "DeviceID": "dev_abc",
            "IPAddress": "203.0.113.10",
            "Location": "Bengaluru, Karnataka",
            "CardReferenceToken": "tok_abcdef",
            "SenderCustomerID": 1,
            "SenderAccountType": "Savings",
            "SenderAccountCreatedAt": datetime(2025, 1, 1, 0, 0, 0),
        },
    ])
    mapping = {"global_rate": 0.03, "merchant_rates": {"1": 0.12}}
    feats = build_inference_features(raw, mapping)
    assert len(feats) == 2
    assert feats.loc[0, "has_sender_history"] == 0
    assert feats.loc[1, "has_sender_history"] == 1
    assert feats.loc[1, "sender_txn_count_60m"] == 1.0
    assert feats.loc[1, "merchant_risk_rate"] == pytest.approx(0.03)
    assert "IsFraud" not in feats.columns
