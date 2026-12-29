from dotenv import load_dotenv

load_dotenv()


from datetime import datetime, timezone
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from backend.auth_service import (
    AuthenticationError,
    RateLimitError,
    authenticate_user,
    clear_session_cookie,
    create_session,
    get_current_session,
    get_current_user,
    login_rate_limiter,
    require_csrf,
    require_analyst_write,
    revoke_session,
    set_session_cookie,
)
from backend.db_connection import get_connection, test_connection
from backend.containment_api import router as containment_router
from backend import (
    alert_service,
    customer_service,
    explainability_service,
    graph_service,
    hybrid_risk_service,
    investigation_service,
    overview_service,
    query_service,
    scoring_service,
    transaction_service,
)


app = FastAPI(
    title="Banking Fraud Detection API",
    description="Backend API for the Banking Fraud Detection System",
    version="1.0.0",
)
app.include_router(containment_router)


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=1, max_length=256)


@app.post("/api/v1/auth/login")
def login(payload: LoginRequest, request: Request, response: Response):
    """Authenticate a user and establish an HttpOnly server-backed session."""
    client_ip = request.client.host if request.client else "unknown"

    try:
        login_rate_limiter.check(client_ip, payload.identifier)
    except RateLimitError as exc:
        raise HTTPException(
            status_code=429,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc

    try:
        user = authenticate_user(payload.identifier, payload.password)
    except AuthenticationError as exc:
        login_rate_limiter.record_failure(client_ip, payload.identifier)
        raise HTTPException(status_code=401, detail=str(exc)) from exc

    login_rate_limiter.record_success(client_ip, payload.identifier)
    session = create_session(user["user_id"])
    set_session_cookie(response, session["session_id"])

    return {
        "user": user,
        "csrf_token": session["csrf_token"],
        "expires_at": session["expires_at"],
    }


@app.get("/api/v1/auth/me")
def auth_me(session: dict = Depends(get_current_session)):
    """Return the currently authenticated user and active session CSRF token."""
    return {
        **session["user"],
        "csrf_token": session["csrf_token"],
    }


@app.post("/api/v1/auth/logout")
def logout(
    response: Response,
    session: dict = Depends(require_csrf),
):
    """Revoke the active session server-side and clear the auth cookie."""
    revoke_session(session["session_id"])
    clear_session_cookie(response)
    return {"status": "logged_out"}


@app.get("/api/v1/health")
def health_check():
    """Check whether the API and MySQL database are working."""

    try:
        database_status = test_connection()

        return {
            "status": "healthy",
            "database_connected": True,
            "mysql_version": database_status["mysql_version"],
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail={
                "status": "unhealthy",
                "database_connected": False,
                "error": "Database connection failed.",
            },
        )


@app.get("/api/v1/overview/metrics")
def get_overview_metrics(current_user: dict = Depends(get_current_user)):
    """Return system-wide transaction and fraud metrics."""

    connection = None
    cursor = None

    try:
        connection = get_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            SELECT
                COUNT(*) AS total_transactions,
                SUM(
                    CASE WHEN FraudPrediction = 'FRAUDULENT'
                    THEN 1 ELSE 0 END
                ) AS fraudulent_transactions,
                SUM(
                    CASE WHEN FraudPrediction = 'LEGITIMATE'
                    THEN 1 ELSE 0 END
                ) AS legitimate_transactions,
                SUM(
                    CASE WHEN RiskStatus = 'HIGH'
                    THEN 1 ELSE 0 END
                ) AS high_risk_transactions,
                SUM(
                    CASE WHEN FraudPrediction IS NOT NULL
                    THEN 1 ELSE 0 END
                ) AS scored_transactions
            FROM `Transaction`
        """)

        transaction_metrics = cursor.fetchone()

        cursor.execute("""
            SELECT COUNT(*) AS total_customers
            FROM Customer
        """)

        customer_metrics = cursor.fetchone()

        cursor.execute("""
            SELECT COUNT(*) AS open_alerts
            FROM Fraud_Alert
            WHERE ReviewStatus = 'OPEN'
        """)

        alert_metrics = cursor.fetchone()

        total_transactions = int(transaction_metrics["total_transactions"] or 0)
        fraudulent = int(transaction_metrics["fraudulent_transactions"] or 0)
        legitimate = int(transaction_metrics["legitimate_transactions"] or 0)
        high_risk = int(transaction_metrics["high_risk_transactions"] or 0)
        scored = int(transaction_metrics["scored_transactions"] or 0)

        fraud_rate = (
            round((fraudulent / scored) * 100, 2)
            if scored > 0 else 0.0
        )

        return {
            "total_transactions": total_transactions,
            "total_customers": int(customer_metrics["total_customers"] or 0),
            "fraudulent_transactions": fraudulent,
            "legitimate_transactions": legitimate,
            "scored_transactions": scored,
            "unscored_transactions": max(0, total_transactions - scored),
            "fraud_rate": fraud_rate,
            "high_risk_transactions": high_risk,
            "open_alerts": int(alert_metrics["open_alerts"] or 0),
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Could not retrieve overview metrics: {error}",
        ) from error

    finally:
        if cursor is not None:
            cursor.close()

        if connection is not None and connection.is_connected():
            connection.close()


@app.get("/api/v1/overview/analytics")
def get_overview_analytics_endpoint(current_user: dict = Depends(get_current_user)):
    """Return risk distribution, channel breakdown, alert/investigation stats, and monthly trends."""
    try:
        return overview_service.get_overview_analytics()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not retrieve overview analytics: {exc}",
        ) from exc


class AlertStatusUpdateRequest(BaseModel):
    new_status: str = Field(..., min_length=1, max_length=32)


class AlertGenerateRequest(BaseModel):
    limit: int = Field(default=200, ge=1, le=500)


class InvestigationCreateRequest(BaseModel):
    alert_id: int = Field(..., gt=0)
    investigator_name: str = Field(..., min_length=1, max_length=100)
    notes: Optional[str] = Field(default=None, max_length=1000)


class InvestigationUpdateRequest(BaseModel):
    notes: Optional[str] = Field(default=None, max_length=1000)
    outcome: Optional[str] = Field(default=None, max_length=32)
    resolution_status: Optional[str] = Field(default=None, max_length=32)
    resolution_date: Optional[str] = Field(default=None, max_length=20)


class ScoringRunRequest(BaseModel):
    model_key: str = Field(
        default=scoring_service.DEFAULT_MODEL_KEY,
        min_length=1,
        max_length=100,
    )
    limit: int = Field(default=50, ge=1, le=1000)
    transaction_ids: Optional[list[int]] = Field(default=None)
    rescore: bool = Field(default=False)
    auto_create_alerts: bool = Field(default=True)


class SingleTransactionScoreRequest(BaseModel):
    model_key: str = Field(
        default=scoring_service.DEFAULT_MODEL_KEY,
        min_length=1,
        max_length=100,
    )
    rescore: bool = Field(default=False)
    auto_create_alerts: bool = Field(default=True)


def _handle_service_value_error(exc: ValueError) -> HTTPException:
    msg = str(exc)
    if "does not exist" in msg.lower() or "not found" in msg.lower():
        return HTTPException(status_code=404, detail=msg)
    return HTTPException(status_code=400, detail=msg)


@app.get("/api/v1/transactions")
def list_transactions(
    transaction_id: Optional[int] = Query(default=None, gt=0),
    account_number: Optional[int] = Query(default=None, gt=0),
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    min_amount: Optional[float] = Query(default=None, ge=0),
    max_amount: Optional[float] = Query(default=None, ge=0),
    risk_status: Optional[str] = Query(default=None),
    fraud_prediction: Optional[str] = Query(default=None),
    transaction_type: Optional[str] = Query(default=None),
    limit: int = Query(default=20, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(get_current_user),
):
    """Search or list transactions with filtering and pagination."""
    try:
        rows = query_service.search_transactions(
            transaction_id=transaction_id,
            account_number=account_number,
            date_from=date_from or None,
            date_to=date_to or None,
            min_amount=min_amount,
            max_amount=max_amount,
            risk_status=risk_status or None,
            fraud_prediction=fraud_prediction or None,
            transaction_type=transaction_type or None,
            limit=limit,
            offset=offset,
        )
        total = query_service.count_transactions(
            transaction_id=transaction_id,
            account_number=account_number,
            date_from=date_from or None,
            date_to=date_to or None,
            min_amount=min_amount,
            max_amount=max_amount,
            risk_status=risk_status or None,
            fraud_prediction=fraud_prediction or None,
            transaction_type=transaction_type or None,
        )
        return {
            "transactions": rows,
            "count": len(rows),
            "total": total,
            "limit": limit,
            "offset": offset,
        }
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve transactions: {exc}") from exc


@app.get("/api/v1/transactions/{transaction_id}")
def get_transaction_detail(
    transaction_id: int,
    current_user: dict = Depends(get_current_user),
):
    """Retrieve a single transaction and optional sender customer history."""
    if transaction_id <= 0:
        raise HTTPException(status_code=400, detail="transaction_id must be a positive integer.")

    try:
        txn = transaction_service.get_transaction_by_id(transaction_id)
        if txn is None:
            raise HTTPException(status_code=404, detail=f"Transaction {transaction_id} not found.")

        history = []
        try:
            hist_result = transaction_service.get_customer_transaction_history([transaction_id])
            history = hist_result.get("history", [])
        except Exception:
            history = []

        return {"transaction": txn, "history": history}
    except HTTPException:
        raise
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve transaction: {exc}") from exc


@app.get("/api/v1/customers")
def list_customers(
    customer_id: Optional[int] = Query(default=None, gt=0),
    account_number: Optional[int] = Query(default=None, gt=0),
    account_type: Optional[str] = Query(default=None),
    min_balance: Optional[float] = Query(default=None, ge=0),
    max_balance: Optional[float] = Query(default=None, ge=0),
    search: Optional[str] = Query(default=None, max_length=100),
    limit: int = Query(default=20, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(get_current_user),
):
    """Search customers and their linked accounts with pagination."""
    try:
        rows = customer_service.search_customers(
            customer_id=customer_id,
            account_number=account_number,
            account_type=account_type or None,
            min_balance=min_balance,
            max_balance=max_balance,
            search=search or None,
            limit=limit,
            offset=offset,
        )
        total = customer_service.count_customers(
            customer_id=customer_id,
            account_number=account_number,
            account_type=account_type or None,
            min_balance=min_balance,
            max_balance=max_balance,
            search=search or None,
        )
        return {
            "customers": rows,
            "count": len(rows),
            "total": total,
            "limit": limit,
            "offset": offset,
        }
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve customers: {exc}") from exc


@app.get("/api/v1/customers/{customer_id}")
def get_customer_detail_endpoint(
    customer_id: int,
    transaction_limit: int = Query(default=50, ge=1, le=200),
    transaction_offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(get_current_user),
):
    """Retrieve a single customer profile, linked accounts, and transaction history."""
    if customer_id <= 0:
        raise HTTPException(status_code=400, detail="customer_id must be a positive integer.")

    try:
        detail = customer_service.get_customer_detail(
            customer_id=customer_id,
            transaction_limit=transaction_limit,
            transaction_offset=transaction_offset,
        )
        if detail is None:
            raise HTTPException(status_code=404, detail=f"Customer {customer_id} not found.")
        return detail
    except HTTPException:
        raise
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve customer details: {exc}") from exc


@app.get("/api/v1/alerts")
def list_alerts(
    review_status: Optional[str] = Query(default=None),
    risk_status: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(get_current_user),
):
    """Retrieve fraud alerts, optionally filtered by review status and risk level."""
    try:
        rows = alert_service.get_alerts(
            review_status=review_status or None,
            risk_status=risk_status or None,
            limit=limit,
            offset=offset,
        )
        total = alert_service.count_alerts(
            review_status=review_status or None,
            risk_status=risk_status or None,
        )
        return {
            "alerts": rows,
            "count": len(rows),
            "total": total,
            "limit": limit,
            "offset": offset,
        }
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve alerts: {exc}") from exc


@app.post("/api/v1/alerts/generate")
def generate_alerts_endpoint(
    payload: AlertGenerateRequest,
    session: dict = Depends(require_analyst_write),
):
    """Generate fraud alerts idempotently for scored high-risk/fraudulent transactions."""
    try:
        return alert_service.generate_alerts_for_flagged_transactions(limit=payload.limit)
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to generate alerts: {exc}") from exc


@app.get("/api/v1/alerts/{alert_id}")
def get_alert_detail(
    alert_id: int,
    current_user: dict = Depends(get_current_user),
):
    """Retrieve a single fraud alert by ID."""
    try:
        alert = alert_service.get_alert_by_id(alert_id)
        if alert is None:
            raise HTTPException(status_code=404, detail=f"Alert {alert_id} not found.")
        return {"alert": alert}
    except HTTPException:
        raise
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve alert: {exc}") from exc


@app.patch("/api/v1/alerts/{alert_id}/status")
def update_alert_status(
    alert_id: int,
    payload: AlertStatusUpdateRequest,
    session: dict = Depends(require_analyst_write),
):
    """Update the review status of an existing fraud alert."""
    try:
        result = alert_service.update_alert_review_status(alert_id, payload.new_status)
        return result
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to update alert status: {exc}") from exc


@app.get("/api/v1/investigations")
def list_investigations(
    resolution_status: Optional[str] = Query(default=None),
    outcome: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(get_current_user),
):
    """Retrieve investigations with optional filters and pagination."""
    try:
        rows = investigation_service.get_investigations(
            resolution_status=resolution_status or None,
            outcome=outcome or None,
            limit=limit,
            offset=offset,
        )
        total = investigation_service.count_investigations(
            resolution_status=resolution_status or None,
            outcome=outcome or None,
        )
        return {
            "investigations": rows,
            "count": len(rows),
            "total": total,
            "limit": limit,
            "offset": offset,
        }
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve investigations: {exc}") from exc


@app.get("/api/v1/investigations/{investigation_id}")
def get_investigation_detail(
    investigation_id: int,
    current_user: dict = Depends(get_current_user),
):
    """Retrieve a single investigation by ID."""
    try:
        investigation = investigation_service.get_investigation_by_id(investigation_id)
        if investigation is None:
            raise HTTPException(status_code=404, detail=f"Investigation {investigation_id} not found.")
        return {"investigation": investigation}
    except HTTPException:
        raise
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve investigation: {exc}") from exc


@app.post("/api/v1/investigations", status_code=201)
def create_investigation_endpoint(
    payload: InvestigationCreateRequest,
    session: dict = Depends(require_analyst_write),
):
    """Create an investigation for an existing fraud alert."""
    try:
        investigation_id = investigation_service.create_investigation(
            alert_id=payload.alert_id,
            investigator_name=payload.investigator_name,
            notes=payload.notes,
        )
        created = investigation_service.get_investigation_by_id(investigation_id)
        return {"investigation": created}
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to create investigation: {exc}") from exc


@app.patch("/api/v1/investigations/{investigation_id}")
def update_investigation_endpoint(
    investigation_id: int,
    payload: InvestigationUpdateRequest,
    session: dict = Depends(require_analyst_write),
):
    """Update investigation notes, outcome, and resolution status."""
    try:
        updated = investigation_service.update_investigation(
            investigation_id=investigation_id,
            notes=payload.notes,
            outcome=payload.outcome,
            resolution_status=payload.resolution_status,
            resolution_date=payload.resolution_date,
        )
        return {"investigation": updated}
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to update investigation: {exc}") from exc


@app.get("/api/v1/scoring/models")
def list_scoring_models(current_user: dict = Depends(get_current_user)):
    """List available ML fraud detection models and their saved metadata."""
    try:
        models = scoring_service.list_available_models()
        return {"models": models, "default_model_key": scoring_service.DEFAULT_MODEL_KEY}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to list scoring models: {exc}") from exc


@app.post("/api/v1/scoring/run")
def run_batch_scoring(
    payload: ScoringRunRequest,
    session: dict = Depends(require_analyst_write),
):
    """Score unscored transactions (or explicitly specified IDs) using the ML pipeline."""
    try:
        return scoring_service.score_transactions(
            model_key=payload.model_key,
            limit=payload.limit,
            transaction_ids=payload.transaction_ids,
            rescore=payload.rescore,
            auto_create_alerts=payload.auto_create_alerts,
        )
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to run ML scoring: {exc}") from exc


@app.post("/api/v1/transactions/{transaction_id}/score")
def score_single_transaction(
    transaction_id: int,
    payload: SingleTransactionScoreRequest,
    session: dict = Depends(require_analyst_write),
):
    """Score or explicitly rescore a single transaction using the ML pipeline."""
    if transaction_id <= 0:
        raise HTTPException(status_code=400, detail="transaction_id must be a positive integer.")

    try:
        return scoring_service.score_transactions(
            model_key=payload.model_key,
            limit=1,
            transaction_ids=[transaction_id],
            rescore=payload.rescore,
            auto_create_alerts=payload.auto_create_alerts,
        )
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to score transaction: {exc}") from exc


@app.get("/api/v1/graph/overview")
def graph_overview_endpoint(
    as_of: Optional[str] = Query(default=None),
    window_days: Optional[int] = Query(default=None, ge=1, le=3650),
    include_external_upi: bool = Query(default=True),
    include_merchants: bool = Query(default=False),
    current_user: dict = Depends(get_current_user),
):
    """Return global NetworkX graph topology metrics, components, and cycles."""
    try:
        return graph_service.get_graph_overview(
            as_of=as_of,
            window_days=window_days,
            include_external_upi=include_external_upi,
            include_merchants=include_merchants,
        )
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to build graph overview: {exc}") from exc


@app.get("/api/v1/graph/accounts/{account_number}")
def graph_account_profile_endpoint(
    account_number: int,
    as_of: Optional[str] = Query(default=None),
    window_days: Optional[int] = Query(default=None, ge=1, le=3650),
    current_user: dict = Depends(get_current_user),
):
    """Return graph metrics, centrality, and suspicious pattern explanations for an account."""
    if account_number <= 0:
        raise HTTPException(status_code=400, detail="account_number must be a positive integer.")
    try:
        profile = graph_service.get_account_graph_profile(
            account_number=account_number,
            as_of=as_of,
            window_days=window_days,
        )
        if profile is None:
            raise HTTPException(status_code=404, detail=f"Account {account_number} not found.")
        return profile
    except HTTPException:
        raise
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to analyze account graph: {exc}") from exc


@app.get("/api/v1/graph/accounts/{account_number}/neighbors")
def graph_account_neighbors_endpoint(
    account_number: int,
    depth: int = Query(default=1, ge=1, le=2),
    as_of: Optional[str] = Query(default=None),
    window_days: Optional[int] = Query(default=None, ge=1, le=3650),
    include_merchants: bool = Query(default=True),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: dict = Depends(get_current_user),
):
    """Return ego-network nodes and directed weighted edges for an account."""
    if account_number <= 0:
        raise HTTPException(status_code=400, detail="account_number must be a positive integer.")
    try:
        return graph_service.get_account_neighbors(
            account_number=account_number,
            depth=depth,
            as_of=as_of,
            window_days=window_days,
            include_merchants=include_merchants,
            limit=limit,
        )
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve neighbor graph: {exc}") from exc


@app.get("/api/v1/graph/clusters")
def graph_clusters_endpoint(
    as_of: Optional[str] = Query(default=None),
    window_days: Optional[int] = Query(default=None, ge=1, le=3650),
    include_merchants: bool = Query(default=False),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(get_current_user),
):
    """Return detected transaction communities ranked by flagged exposure and volume."""
    try:
        return graph_service.get_graph_clusters(
            as_of=as_of,
            window_days=window_days,
            include_merchants=include_merchants,
            limit=limit,
            offset=offset,
        )
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to detect graph clusters: {exc}") from exc


@app.get("/api/v1/graph/suspicious-patterns")
def graph_suspicious_patterns_endpoint(
    as_of: Optional[str] = Query(default=None),
    window_days: Optional[int] = Query(default=None, ge=1, le=3650),
    include_merchants: bool = Query(default=False),
    pattern_type: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(get_current_user),
):
    """Return explainable suspicious account patterns detected from the transaction graph."""
    try:
        return graph_service.get_suspicious_patterns(
            as_of=as_of,
            window_days=window_days,
            include_merchants=include_merchants,
            pattern_type=pattern_type or None,
            limit=limit,
            offset=offset,
        )
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to detect suspicious patterns: {exc}") from exc


@app.get("/api/v1/graph/transactions/{transaction_id}")
def graph_transaction_context_endpoint(
    transaction_id: int,
    window_days: Optional[int] = Query(default=None, ge=1, le=3650),
    current_user: dict = Depends(get_current_user),
):
    """Return strictly prior-only graph indicators and explanations for one transaction."""
    if transaction_id <= 0:
        raise HTTPException(status_code=400, detail="transaction_id must be a positive integer.")
    try:
        ctx = graph_service.get_transaction_graph_context(
            transaction_id=transaction_id,
            window_days=window_days,
        )
        if ctx is None:
            raise HTTPException(status_code=404, detail=f"Transaction {transaction_id} not found.")
        return ctx
    except HTTPException:
        raise
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to compute transaction graph context: {exc}") from exc


@app.get("/api/v1/hybrid/transactions/{transaction_id}")
def hybrid_transaction_assessment_endpoint(
    transaction_id: int,
    ml_weight: float = Query(default=0.70, ge=0.0, le=1.0),
    behavioural_weight: float = Query(default=0.15, ge=0.0, le=1.0),
    graph_weight: float = Query(default=0.15, ge=0.0, le=1.0),
    current_user: dict = Depends(get_current_user),
):
    """Return separate ML, behavioural, graph, and combined hybrid risk assessment."""
    if transaction_id <= 0:
        raise HTTPException(status_code=400, detail="transaction_id must be a positive integer.")
    try:
        result = hybrid_risk_service.assess_transaction_hybrid_risk(
            transaction_id=transaction_id,
            ml_weight=ml_weight,
            behavioural_weight=behavioural_weight,
            graph_weight=graph_weight,
        )
        if result is None:
            raise HTTPException(status_code=404, detail=f"Transaction {transaction_id} not found.")
        return result
    except HTTPException:
        raise
    except ValueError as exc:
        raise _handle_service_value_error(exc) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to compute hybrid risk assessment: {exc}") from exc


@app.get("/api/v1/explainability/transactions/{transaction_id}")
def explain_transaction_endpoint(
    transaction_id: int,
    current_user: dict = Depends(get_current_user),
):
    """Return SHAP explanation and hybrid score ledger for a single transaction."""
    if transaction_id <= 0:
        raise HTTPException(status_code=400, detail="transaction_id must be a positive integer.")
    try:
        result = explainability_service.explain_transaction(transaction_id)
        if result is None:
            raise HTTPException(status_code=404, detail=f"Transaction {transaction_id} not found.")
        return result
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except explainability_service.ExplainerUnavailableError:
        raise HTTPException(
            status_code=503,
            detail="Explainability model or explainer is unavailable.",
        )
    except explainability_service.ExplainerVerificationError:
        raise HTTPException(
            status_code=500,
            detail="Explanation verification failed.",
        )
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Failed to generate transaction explanation.",
        )


@app.get("/api/v1/explainability/global")
def global_explainability_endpoint(
    current_user: dict = Depends(get_current_user),
):
    """Return precomputed global mean absolute SHAP feature importance."""
    try:
        return explainability_service.get_global_explainability()
    except explainability_service.ExplainerUnavailableError:
        raise HTTPException(
            status_code=503,
            detail="Global explainability artifact is unavailable.",
        )
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Failed to load global explainability.",
        )
