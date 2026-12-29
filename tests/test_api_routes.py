"""Tests for newly wired FastAPI routes (transactions, customers, alerts, investigations)."""

from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.auth_service import get_current_user, require_csrf
from backend.main import app


def _override_user():
    return {"user_id": 1, "username": "synthetic_analyst", "role": "FRAUD_ANALYST"}


def _override_session():
    return {
        "session_id": "test-session",
        "csrf_token": "test-csrf",
        "user": _override_user(),
    }


def test_protected_routes_require_auth():
    client = TestClient(app)
    for path in [
        "/api/v1/transactions",
        "/api/v1/transactions/1",
        "/api/v1/customers",
        "/api/v1/alerts",
        "/api/v1/alerts/1",
        "/api/v1/investigations",
        "/api/v1/investigations/1",
    ]:
        res = client.get(path)
        assert res.status_code == 401, f"Expected 401 for {path}, got {res.status_code}"

    assert client.patch("/api/v1/alerts/1/status", json={"new_status": "OPEN"}).status_code == 401
    assert client.post(
        "/api/v1/investigations",
        json={"alert_id": 1, "investigator_name": "Priya"},
    ).status_code == 401
    assert client.patch("/api/v1/investigations/1", json={"notes": "test"}).status_code == 401
    assert client.get("/api/v1/scoring/models").status_code == 401
    assert client.post("/api/v1/scoring/run", json={"limit": 10}).status_code == 401
    assert client.post("/api/v1/transactions/1/score", json={}).status_code == 401
    assert client.get("/api/v1/overview/analytics").status_code == 401


def test_list_transactions_and_detail():
    app.dependency_overrides[get_current_user] = _override_user
    try:
        client = TestClient(app)
        sample_txn = {
            "TransactionID": 101,
            "TransactionTimestamp": "2026-01-01T10:00:00",
            "Amount": 5000.0,
            "Status": "SUCCESS",
            "SenderAccountNumber": 100000000001,
            "ReceiverAccountNumber": 100000000002,
            "ReceiverUPIID": None,
            "TransactionTypeID": 1,
            "MerchantID": None,
            "FraudScore": 0.12,
            "FraudPrediction": "LEGITIMATE",
            "RiskStatus": "LOW",
        }
        with patch("backend.query_service.search_transactions", return_value=[sample_txn]) as mock_search, \
             patch("backend.query_service.count_transactions", return_value=42):
            res = client.get("/api/v1/transactions?risk_status=LOW&min_amount=100&max_amount=10000&limit=10&offset=0")
            assert res.status_code == 200
            assert res.json()["count"] == 1
            assert res.json()["total"] == 42
            assert res.json()["transactions"][0]["TransactionID"] == 101
            mock_search.assert_called_once()

        with patch("backend.transaction_service.get_transaction_by_id", return_value=sample_txn), \
             patch("backend.transaction_service.get_customer_transaction_history", return_value={"history": [], "raw_transactions": [sample_txn]}):
            res = client.get("/api/v1/transactions/101")
            assert res.status_code == 200
            assert res.json()["transaction"]["TransactionID"] == 101

        with patch("backend.transaction_service.get_transaction_by_id", return_value=None):
            res = client.get("/api/v1/transactions/999999")
            assert res.status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_list_customers_and_detail():
    app.dependency_overrides[get_current_user] = _override_user
    try:
        client = TestClient(app)
        sample = [{
            "CustomerID": 1,
            "FirstName": "Asha",
            "LastName": "Rao",
            "Email": "asha@example.com",
            "Phone": "9876543210",
            "AccountNumber": 100000000001,
            "AccountType": "Savings",
            "Balance": 25000.0,
            "AccountStatus": "ACTIVE",
            "CreatedAt": "2026-01-01T00:00:00",
        }]
        with patch("backend.customer_service.search_customers", return_value=sample), \
             patch("backend.customer_service.count_customers", return_value=1):
            res = client.get("/api/v1/customers?account_type=Savings&search=Asha&limit=10&offset=0")
            assert res.status_code == 200
            assert res.json()["count"] == 1
            assert res.json()["total"] == 1
            assert res.json()["customers"][0]["AccountType"] == "Savings"

        detail_payload = {
            "customer": {
                "CustomerID": 1,
                "FirstName": "Asha",
                "LastName": "Rao",
                "DateOfBirth": "1990-01-01",
                "Email": "asha@example.com",
                "Phone": "9876543210",
                "Address": "Bengaluru",
                "CreatedAt": "2025-01-01T00:00:00",
            },
            "accounts": [],
            "transactions": [],
            "transaction_total": 0,
        }
        with patch("backend.customer_service.get_customer_detail", return_value=detail_payload):
            res = client.get("/api/v1/customers/1")
            assert res.status_code == 200
            assert res.json()["customer"]["CustomerID"] == 1

        with patch("backend.customer_service.get_customer_detail", return_value=None):
            assert client.get("/api/v1/customers/999999").status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_alerts_list_detail_and_status_update():
    app.dependency_overrides[get_current_user] = _override_user
    app.dependency_overrides[require_csrf] = _override_session
    try:
        client = TestClient(app)
        with patch("backend.alert_service.get_alerts", return_value=[{"AlertID": 5, "ReviewStatus": "OPEN"}]), \
             patch("backend.alert_service.count_alerts", return_value=1):
            res = client.get("/api/v1/alerts?review_status=OPEN&risk_status=HIGH")
            assert res.status_code == 200
            assert res.json()["count"] == 1
            assert res.json()["total"] == 1

        with patch(
            "backend.alert_service.generate_alerts_for_flagged_transactions",
            return_value={"candidate_count": 2, "alerts_created": 2, "alert_ids": [10, 11]},
        ):
            res_gen = client.post("/api/v1/alerts/generate", json={"limit": 50})
            assert res_gen.status_code == 200
            assert res_gen.json()["alerts_created"] == 2

        with patch("backend.alert_service.get_alert_by_id", return_value=None):
            assert client.get("/api/v1/alerts/999").status_code == 404

        with patch(
            "backend.alert_service.update_alert_review_status",
            return_value={"alert_id": 5, "previous_status": "OPEN", "new_status": "UNDER_REVIEW"},
        ):
            res = client.patch("/api/v1/alerts/5/status", json={"new_status": "UNDER_REVIEW"})
            assert res.status_code == 200
            assert res.json()["new_status"] == "UNDER_REVIEW"
    finally:
        app.dependency_overrides.clear()


def test_investigations_crud():
    app.dependency_overrides[get_current_user] = _override_user
    app.dependency_overrides[require_csrf] = _override_session
    try:
        client = TestClient(app)
        sample_inv = {
            "InvestigationID": 12,
            "AlertID": 5,
            "InvestigatorName": "Priya Sharma",
            "StartDate": "2026-11-28",
            "ResolutionDate": None,
            "Notes": "Checking device history",
            "Outcome": "PENDING",
            "ResolutionStatus": "OPEN",
            "TransactionID": 101,
            "RiskScoreAtAlert": 0.91,
            "AlertReason": "High velocity",
            "ReviewStatus": "UNDER_REVIEW",
            "TransactionTimestamp": "2026-11-28T10:00:00",
            "Amount": 50000.0,
            "SenderAccountNumber": 100000000001,
        }
        with patch("backend.investigation_service.create_investigation", return_value=12), \
             patch("backend.investigation_service.get_investigation_by_id", return_value=sample_inv):
            res = client.post(
                "/api/v1/investigations",
                json={"alert_id": 5, "investigator_name": "Priya Sharma", "notes": "Checking device history"},
            )
            assert res.status_code == 201
            assert res.json()["investigation"]["InvestigationID"] == 12

        with patch("backend.investigation_service.get_investigations", return_value=[sample_inv]), \
             patch("backend.investigation_service.count_investigations", return_value=1):
            res_list = client.get("/api/v1/investigations?resolution_status=OPEN")
            assert res_list.status_code == 200
            assert res_list.json()["total"] == 1

        updated_inv = {**sample_inv, "ResolutionStatus": "RESOLVED", "Outcome": "CONFIRMED_FRAUD"}
        with patch("backend.investigation_service.update_investigation", return_value=updated_inv):
            res = client.patch(
                "/api/v1/investigations/12",
                json={"resolution_status": "RESOLVED", "outcome": "CONFIRMED_FRAUD"},
            )
            assert res.status_code == 200
            assert res.json()["investigation"]["ResolutionStatus"] == "RESOLVED"
    finally:
        app.dependency_overrides.clear()


def test_scoring_routes():
    app.dependency_overrides[get_current_user] = _override_user
    app.dependency_overrides[require_csrf] = _override_session
    try:
        client = TestClient(app)
        res_models = client.get("/api/v1/scoring/models")
        assert res_models.status_code == 200
        assert "random_forest_full_disposable_33070" in {
            m["model_key"] for m in res_models.json()["models"]
        }

        sample_run = {
            "model_key": "random_forest_full_disposable_33070",
            "model_version": "random_forest_full_disposable_33070",
            "threshold": 0.21,
            "requested_count": 1,
            "scored_count": 1,
            "fraudulent_count": 1,
            "legitimate_count": 0,
            "alerts_created": 1,
            "skipped": [],
            "results": [{
                "transaction_id": 101,
                "fraud_score": 0.85,
                "fraud_prediction": "FRAUDULENT",
                "risk_status": "HIGH",
                "model_version": "random_forest_full_disposable_33070",
                "alert_id": 1,
            }],
        }
        with patch("backend.scoring_service.score_transactions", return_value=sample_run) as mock_score:
            res_run = client.post("/api/v1/scoring/run", json={"limit": 10})
            assert res_run.status_code == 200
            assert res_run.json()["scored_count"] == 1
            mock_score.assert_called_once()

            res_single = client.post("/api/v1/transactions/101/score", json={"rescore": True})
            assert res_single.status_code == 200
            assert res_single.json()["results"][0]["transaction_id"] == 101

        sample_analytics = {
            "risk_distribution": {"NOT_SCORED": 19990, "LOW": 6, "MEDIUM": 0, "HIGH": 4},
            "channel_breakdown": [],
            "alert_breakdown": {"OPEN": 3, "UNDER_REVIEW": 0, "CONFIRMED_FRAUD": 1, "FALSE_POSITIVE": 0, "CLOSED": 0, "total": 4},
            "investigation_breakdown": {"OPEN": 0, "IN_PROGRESS": 0, "RESOLVED": 1, "total": 1},
            "transaction_trends": [],
        }
        with patch("backend.overview_service.get_overview_analytics", return_value=sample_analytics):
            res_analytics = client.get("/api/v1/overview/analytics")
            assert res_analytics.status_code == 200
            assert res_analytics.json()["risk_distribution"]["HIGH"] == 4
    finally:
        app.dependency_overrides.clear()


def test_mutating_routes_enforce_csrf_when_authenticated(monkeypatch):
    import backend.auth_service as auth_service

    client = TestClient(app)
    valid_session = {
        "session_id": "a" * 64,
        "csrf_token": "b" * 64,
        "expires_at": "2099-01-01T00:00:00+00:00",
        "user": {"user_id": 1, "username": "synthetic_analyst", "role": "FRAUD_ANALYST"},
    }
    monkeypatch.setattr(auth_service, "verify_session_cookie", lambda _: "a" * 64)
    monkeypatch.setattr(auth_service, "get_session_with_user", lambda _: valid_session)

    # Without X-CSRF-Token header -> 403 Forbidden
    cookies = {auth_service.SESSION_COOKIE_NAME: "signed"}
    assert client.post("/api/v1/scoring/run", json={"limit": 5}, cookies=cookies).status_code == 403
    assert client.post("/api/v1/transactions/1/score", json={}, cookies=cookies).status_code == 403
    assert client.post("/api/v1/alerts/generate", json={"limit": 5}, cookies=cookies).status_code == 403
    assert client.patch("/api/v1/alerts/1/status", json={"new_status": "OPEN"}, cookies=cookies).status_code == 403
    assert client.post("/api/v1/investigations", json={"alert_id": 1, "investigator_name": "A"}, cookies=cookies).status_code == 403
    assert client.patch("/api/v1/investigations/1", json={"notes": "x"}, cookies=cookies).status_code == 403
