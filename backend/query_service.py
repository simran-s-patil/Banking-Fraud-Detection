"""Parameterized transaction search and count queries for API endpoints."""

from datetime import datetime
from decimal import Decimal, InvalidOperation

from backend import transaction_service
from backend.db_connection import get_connection

VALID_RISK_STATUSES = {"NOT_SCORED", "LOW", "MEDIUM", "HIGH"}
VALID_PREDICTIONS = {"LEGITIMATE", "FRAUDULENT"}
VALID_TRANSACTION_TYPES = {"P2P_UPI", "CNP_ECOM"}


def _parse_non_negative_decimal(value, field_name: str):
    if value is None:
        return None
    try:
        dec = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"{field_name} must be a valid number.") from exc
    if not dec.is_finite() or dec < 0:
        raise ValueError(f"{field_name} must be non-negative.")
    return dec


def _build_transaction_filters(
    transaction_id=None,
    account_number=None,
    date_from=None,
    date_to=None,
    min_amount=None,
    max_amount=None,
    risk_status=None,
    fraud_prediction=None,
    transaction_type=None,
):
    conditions = []
    parameters = []

    if transaction_id is not None:
        if (
            not isinstance(transaction_id, int)
            or isinstance(transaction_id, bool)
            or transaction_id <= 0
        ):
            raise ValueError("transaction_id must be a positive integer.")
        conditions.append("t.TransactionID = %s")
        parameters.append(transaction_id)

    if account_number is not None:
        if (
            not isinstance(account_number, int)
            or isinstance(account_number, bool)
            or account_number <= 0
        ):
            raise ValueError("account_number must be a positive integer.")
        conditions.append("(t.SenderAccountNumber = %s OR t.ReceiverAccountNumber = %s)")
        parameters.extend([account_number, account_number])

    if date_from:
        try:
            datetime.fromisoformat(date_from)
        except ValueError as exc:
            raise ValueError("date_from must be a valid ISO date (YYYY-MM-DD).") from exc
        conditions.append("t.TransactionTimestamp >= %s")
        parameters.append(f"{date_from} 00:00:00" if len(date_from) == 10 else date_from)

    if date_to:
        try:
            datetime.fromisoformat(date_to)
        except ValueError as exc:
            raise ValueError("date_to must be a valid ISO date (YYYY-MM-DD).") from exc
        conditions.append("t.TransactionTimestamp <= %s")
        parameters.append(f"{date_to} 23:59:59" if len(date_to) == 10 else date_to)

    min_amt_dec = _parse_non_negative_decimal(min_amount, "min_amount")
    max_amt_dec = _parse_non_negative_decimal(max_amount, "max_amount")
    if min_amt_dec is not None and max_amt_dec is not None and max_amt_dec < min_amt_dec:
        raise ValueError("max_amount must be greater than or equal to min_amount.")

    if min_amt_dec is not None:
        conditions.append("t.Amount >= %s")
        parameters.append(min_amt_dec)

    if max_amt_dec is not None:
        conditions.append("t.Amount <= %s")
        parameters.append(max_amt_dec)

    if risk_status:
        if risk_status not in VALID_RISK_STATUSES:
            raise ValueError("Invalid risk_status filter.")
        conditions.append("t.RiskStatus = %s")
        parameters.append(risk_status)

    if fraud_prediction:
        if fraud_prediction not in VALID_PREDICTIONS:
            raise ValueError("Invalid fraud_prediction filter.")
        conditions.append("t.FraudPrediction = %s")
        parameters.append(fraud_prediction)

    if transaction_type:
        if transaction_type not in VALID_TRANSACTION_TYPES:
            raise ValueError("Invalid transaction_type filter.")
        conditions.append("tt.TypeName = %s")
        parameters.append(transaction_type)

    return conditions, parameters


def search_transactions(
    transaction_id=None,
    account_number=None,
    date_from=None,
    date_to=None,
    min_amount=None,
    max_amount=None,
    risk_status=None,
    fraud_prediction=None,
    transaction_type=None,
    limit=20,
    offset=0,
):
    """Search transactions with optional filters and pagination."""
    if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 500:
        raise ValueError("limit must be an integer between 1 and 500.")
    if not isinstance(offset, int) or isinstance(offset, bool) or offset < 0:
        raise ValueError("offset must be a non-negative integer.")

    if (
        transaction_id is None
        and account_number is None
        and not date_from
        and not date_to
        and min_amount is None
        and max_amount is None
        and not risk_status
        and not fraud_prediction
        and not transaction_type
    ):
        if offset == 0:
            return transaction_service.get_recent_transactions(limit=limit)
        return transaction_service.get_recent_transactions(limit=limit, offset=offset)

    conditions, parameters = _build_transaction_filters(
        transaction_id=transaction_id,
        account_number=account_number,
        date_from=date_from,
        date_to=date_to,
        min_amount=min_amount,
        max_amount=max_amount,
        risk_status=risk_status,
        fraud_prediction=fraud_prediction,
        transaction_type=transaction_type,
    )

    query = """
        SELECT
            t.TransactionID,
            t.TransactionTimestamp,
            t.Amount,
            t.Status,
            t.SenderAccountNumber,
            t.ReceiverAccountNumber,
            t.ReceiverUPIID,
            t.TransactionTypeID,
            tt.TypeName AS TransactionTypeName,
            t.MerchantID,
            m.MerchantName,
            m.Category AS MerchantCategory,
            t.FraudScore,
            t.FraudPrediction,
            t.RiskStatus,
            t.ModelVersion
        FROM `Transaction` t
        JOIN TransactionType tt
            ON t.TransactionTypeID = tt.TransactionTypeID
        LEFT JOIN Merchant m
            ON t.MerchantID = m.MerchantID
    """
    if conditions:
        query += " WHERE " + " AND ".join(conditions)

    query += """
        ORDER BY t.TransactionTimestamp DESC, t.TransactionID DESC
        LIMIT %s OFFSET %s
    """
    parameters.extend([limit, offset])

    connection = get_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute(query, tuple(parameters))
        rows = cursor.fetchall()
        cursor.close()
        return rows
    finally:
        connection.close()


def count_transactions(
    transaction_id=None,
    account_number=None,
    date_from=None,
    date_to=None,
    min_amount=None,
    max_amount=None,
    risk_status=None,
    fraud_prediction=None,
    transaction_type=None,
) -> int:
    """Count total transactions matching the supplied filter criteria."""
    conditions, parameters = _build_transaction_filters(
        transaction_id=transaction_id,
        account_number=account_number,
        date_from=date_from,
        date_to=date_to,
        min_amount=min_amount,
        max_amount=max_amount,
        risk_status=risk_status,
        fraud_prediction=fraud_prediction,
        transaction_type=transaction_type,
    )

    query = """
        SELECT COUNT(*) AS total
        FROM `Transaction` t
        JOIN TransactionType tt
            ON t.TransactionTypeID = tt.TransactionTypeID
    """
    if conditions:
        query += " WHERE " + " AND ".join(conditions)

    connection = get_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute(query, tuple(parameters))
        row = cursor.fetchone()
        cursor.close()
        return int(row["total"]) if row else 0
    finally:
        connection.close()
