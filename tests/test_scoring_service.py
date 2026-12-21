
"""Automated tests for fraud scoring validation."""

import pytest
from decimal import Decimal

from backend.scoring_service import (
    validate_scoring_result,
    validate_scoring_batch,
)


def valid_result():
    """Return a sample valid prediction result."""
    return {
        "transaction_id": 1001,
        "fraud_probability": 0.85,
        "prediction": "FRAUDULENT",
        "model_version": "RF_v1",
    }


def test_valid_scoring_result():
    result = validate_scoring_result(valid_result())

    assert result["transaction_id"] == 1001
    assert result["fraud_probability"] == Decimal("0.85")
    assert result["prediction"] == "FRAUDULENT"
    assert result["model_version"] == "RF_v1"


def test_model_version_whitespace_is_removed():
    data = valid_result()
    data["model_version"] = "  RF_v1  "

    result = validate_scoring_result(data)

    assert result["model_version"] == "RF_v1"


@pytest.mark.parametrize("probability", [-0.1, 1.1, "nan", "inf", "invalid"])
def test_invalid_fraud_probability(probability):
    data = valid_result()
    data["fraud_probability"] = probability

    with pytest.raises(ValueError):
        validate_scoring_result(data)


@pytest.mark.parametrize("prediction", ["MAYBE", "FRAUD", "", None])
def test_invalid_prediction(prediction):
    data = valid_result()
    data["prediction"] = prediction

    with pytest.raises(ValueError):
        validate_scoring_result(data)


@pytest.mark.parametrize("transaction_id", [0, -1, True, "1001"])
def test_invalid_transaction_id(transaction_id):
    data = valid_result()
    data["transaction_id"] = transaction_id

    with pytest.raises(ValueError):
        validate_scoring_result(data)


def test_missing_required_field():
    data = valid_result()
    del data["prediction"]

    with pytest.raises(ValueError):
        validate_scoring_result(data)


def test_empty_model_version():
    data = valid_result()
    data["model_version"] = "   "

    with pytest.raises(ValueError):
        validate_scoring_result(data)


def test_valid_scoring_batch():
    results = [
        valid_result(),
        {
            "transaction_id": 1002,
            "fraud_probability": 0.15,
            "prediction": "LEGITIMATE",
            "model_version": "RF_v1",
        },
    ]

    validated = validate_scoring_batch(results)

    assert len(validated) == 2
    assert validated[0]["transaction_id"] == 1001
    assert validated[1]["transaction_id"] == 1002


def test_empty_scoring_batch():
    with pytest.raises(ValueError):
        validate_scoring_batch([])


def test_non_list_scoring_batch():
    with pytest.raises(ValueError):
        validate_scoring_batch("not a list")


def test_duplicate_transaction_ids():
    results = [valid_result(), valid_result()]

    with pytest.raises(ValueError, match="Duplicate transaction ID"):
        validate_scoring_batch(results)


def test_invalid_item_rejects_entire_batch():
    first = valid_result()
    second = valid_result()
    second["transaction_id"] = 1002
    second["fraud_probability"] = 1.5

    with pytest.raises(ValueError):
        validate_scoring_batch([first, second])


def test_list_available_models_includes_rf_and_lr():
    from backend.scoring_service import DEFAULT_MODEL_KEY, list_available_models

    models = list_available_models()
    keys = {m["model_key"] for m in models}
    assert DEFAULT_MODEL_KEY in keys
    assert "logistic_regression_full_disposable_33070" in keys
    rf = next(m for m in models if m["model_key"] == DEFAULT_MODEL_KEY)
    assert rf["threshold"] == 0.21
    assert rf["feature_count"] == 30


def test_classify_probability_preserves_threshold():
    from backend.scoring_service import classify_probability

    assert classify_probability(0.21, 0.21) == ("FRAUDULENT", "HIGH")
    assert classify_probability(0.2099, 0.21) == ("LEGITIMATE", "MEDIUM")
    assert classify_probability(0.105, 0.21) == ("LEGITIMATE", "MEDIUM")
    assert classify_probability(0.1049, 0.21) == ("LEGITIMATE", "LOW")


def test_score_transactions_rejects_unknown_model():
    from backend.scoring_service import score_transactions

    with pytest.raises(ValueError, match="Unsupported model_key"):
        score_transactions(model_key="unknown_model")


def test_score_transactions_skips_already_scored_unless_rescore(monkeypatch):
    from datetime import datetime
    from unittest.mock import MagicMock
    import backend.scoring_service as scoring_service

    mock_conn = MagicMock()
    mock_cursor = MagicMock()
    mock_conn.cursor.return_value = mock_cursor
    mock_cursor.fetchall.return_value = [{"TransactionID": 55, "RiskStatus": "LOW"}]
    monkeypatch.setattr(scoring_service, "get_connection", lambda: mock_conn)

    res = scoring_service.score_transactions(transaction_ids=[55], rescore=False)
    assert res["scored_count"] == 0
    assert len(res["skipped"]) == 1
    assert "Already scored" in res["skipped"][0]["reason"]


def test_score_transactions_inference_and_atomic_writeback(monkeypatch):
    from datetime import datetime
    from decimal import Decimal
    from unittest.mock import MagicMock
    import backend.scoring_service as scoring_service
    import backend.transaction_service as txn_service

    # First connection lookup: _get_target_transaction_ids
    lookup_conn = MagicMock()
    lookup_cur = MagicMock()
    lookup_conn.cursor.return_value = lookup_cur
    lookup_cur.fetchall.return_value = [{"TransactionID": 9001, "RiskStatus": "NOT_SCORED"}]

    # Second connection: atomic write-back
    write_conn = MagicMock()
    write_cur = MagicMock()
    write_conn.cursor.return_value = write_cur
    write_cur.rowcount = 1
    write_cur.fetchone.return_value = None
    write_cur.lastrowid = 10

    conns = iter([lookup_conn, write_conn])
    monkeypatch.setattr(scoring_service, "get_connection", lambda: next(conns))

    sample_target = {
        "TransactionID": 9001,
        "TransactionTimestamp": datetime(2025, 11, 15, 2, 15, 0),
        "Amount": Decimal("95000.00"),
        "TransactionTypeName": "CNP_ECOM",
        "SenderAccountNumber": 100000000001,
        "SenderCustomerID": 1,
        "SenderAccountType": "Savings",
        "SenderAccountCreatedAt": datetime(2024, 6, 1, 10, 0, 0),
        "ReceiverAccountNumber": None,
        "ReceiverUPIID": None,
        "MerchantID": 1,
        "MerchantCategory": "Electronics",
        "DeviceID": None,
        "IPAddress": None,
        "Location": None,
        "CardReferenceToken": None,
    }
    monkeypatch.setattr(
        txn_service,
        "get_customer_transaction_history",
        lambda ids: {"history": [], "raw_transactions": [sample_target]},
    )

    res = scoring_service.score_transactions(
        model_key="random_forest_full_disposable_33070",
        transaction_ids=[9001],
        rescore=False,
        auto_create_alerts=True,
    )
    assert res["scored_count"] == 1
    assert res["results"][0]["transaction_id"] == 9001
    assert res["results"][0]["model_version"] == "random_forest_full_disposable_33070"
    write_conn.commit.assert_called_once()

