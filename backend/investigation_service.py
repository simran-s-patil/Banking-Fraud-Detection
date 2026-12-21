"""Investigation management services."""

from datetime import date

from backend.db_connection import get_connection

VALID_OUTCOMES = {
    "PENDING",
    "CONFIRMED_FRAUD",
    "FALSE_POSITIVE",
    "INCONCLUSIVE",
}

VALID_RESOLUTION_STATUSES = {
    "OPEN",
    "IN_PROGRESS",
    "RESOLVED",
}


def create_investigation(alert_id, investigator_name, notes=None):
    """Create an investigation for an existing fraud alert."""

    if (
        not isinstance(alert_id, int)
        or isinstance(alert_id, bool)
        or alert_id <= 0
    ):
        raise ValueError("alert_id must be a positive integer.")

    if not isinstance(investigator_name, str) or not investigator_name.strip():
        raise ValueError("investigator_name must be non-empty.")

    if len(investigator_name.strip()) > 100:
        raise ValueError("investigator_name cannot exceed 100 characters.")

    if notes is not None and not isinstance(notes, str):
        raise ValueError("notes must be text or None.")

    connection = get_connection()
    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT AlertID, ReviewStatus
            FROM Fraud_Alert
            WHERE AlertID = %s
            FOR UPDATE
            """,
            (alert_id,),
        )

        alert = cursor.fetchone()

        if alert is None:
            raise ValueError("Fraud alert does not exist.")

        cursor.execute(
            """
            SELECT InvestigationID
            FROM Investigation
            WHERE AlertID = %s
            """,
            (alert_id,),
        )

        if cursor.fetchone() is not None:
            raise ValueError("An investigation already exists for this alert.")

        cursor.execute(
            """
            INSERT INTO Investigation (
                AlertID,
                InvestigatorName,
                StartDate,
                Notes
            )
            VALUES (%s, %s, %s, %s)
            """,
            (alert_id, investigator_name.strip(), date.today(), notes),
        )

        investigation_id = cursor.lastrowid

        # Automatically move an OPEN alert into UNDER_REVIEW when investigation starts
        if alert[1] == "OPEN":
            cursor.execute(
                """
                UPDATE Fraud_Alert
                SET ReviewStatus = 'UNDER_REVIEW'
                WHERE AlertID = %s AND ReviewStatus = 'OPEN'
                """,
                (alert_id,),
            )

        connection.commit()

        return investigation_id

    except Exception:
        connection.rollback()
        raise

    finally:
        if cursor is not None:
            cursor.close()
        connection.close()


def get_investigation_by_id(investigation_id):
    """Retrieve an investigation with its alert and transaction details."""

    if (
        not isinstance(investigation_id, int)
        or isinstance(investigation_id, bool)
        or investigation_id <= 0
    ):
        raise ValueError("investigation_id must be a positive integer.")

    query = """
        SELECT
            i.InvestigationID,
            i.AlertID,
            i.InvestigatorName,
            i.StartDate,
            i.ResolutionDate,
            i.Notes,
            i.Outcome,
            i.ResolutionStatus,
            a.TransactionID,
            a.AlertDate,
            a.RiskScoreAtAlert,
            a.AlertReason,
            a.ReviewStatus,
            t.TransactionTimestamp,
            t.Amount,
            t.SenderAccountNumber,
            t.FraudScore,
            t.FraudPrediction,
            t.RiskStatus,
            t.ModelVersion,
            tt.TypeName AS TransactionTypeName,
            m.MerchantName
        FROM Investigation i
        JOIN Fraud_Alert a
            ON i.AlertID = a.AlertID
        JOIN `Transaction` t
            ON a.TransactionID = t.TransactionID
        JOIN TransactionType tt
            ON t.TransactionTypeID = tt.TransactionTypeID
        LEFT JOIN Merchant m
            ON t.MerchantID = m.MerchantID
        WHERE i.InvestigationID = %s
    """

    connection = get_connection()

    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute(query, (investigation_id,))
        investigation = cursor.fetchone()
        cursor.close()

        return investigation

    finally:
        connection.close()


def update_investigation(
    investigation_id,
    notes=None,
    outcome=None,
    resolution_status=None,
    resolution_date=None,
):
    """Update investigation notes, outcome, and resolution status."""

    if (
        not isinstance(investigation_id, int)
        or isinstance(investigation_id, bool)
        or investigation_id <= 0
    ):
        raise ValueError("investigation_id must be a positive integer.")

    if notes is not None and not isinstance(notes, str):
        raise ValueError("notes must be text or None.")

    if outcome is not None and outcome not in VALID_OUTCOMES:
        raise ValueError("Invalid investigation outcome.")

    if (
        resolution_status is not None
        and resolution_status not in VALID_RESOLUTION_STATUSES
    ):
        raise ValueError("Invalid resolution status.")

    if resolution_date is not None:
        if isinstance(resolution_date, str):
            try:
                resolution_date = date.fromisoformat(resolution_date)
            except ValueError as exc:
                raise ValueError("resolution_date must be a valid ISO date (YYYY-MM-DD).") from exc
        elif not isinstance(resolution_date, date):
            raise ValueError("resolution_date must be a date or ISO date string.")

    if notes is None and outcome is None and resolution_status is None:
        raise ValueError("At least one field must be provided for update.")

    connection = get_connection()
    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT InvestigationID, AlertID, StartDate, Outcome, ResolutionStatus
            FROM Investigation
            WHERE InvestigationID = %s
            FOR UPDATE
            """,
            (investigation_id,),
        )

        existing = cursor.fetchone()
        if existing is None:
            raise ValueError("Investigation does not exist.")

        _, alert_id, start_date, existing_outcome, existing_status = existing
        effective_status = resolution_status if resolution_status is not None else existing_status
        effective_outcome = outcome if outcome is not None else existing_outcome

        if effective_status == "RESOLVED" and effective_outcome == "PENDING":
            raise ValueError(
                "Outcome cannot be PENDING when resolving an investigation."
            )

        updates = []
        parameters = []

        if notes is not None:
            updates.append("Notes = %s")
            parameters.append(notes)

        if outcome is not None:
            updates.append("Outcome = %s")
            parameters.append(outcome)

        if resolution_status is not None:
            updates.append("ResolutionStatus = %s")
            parameters.append(resolution_status)

        if effective_status == "RESOLVED":
            resolved_on = resolution_date or date.today()
            if start_date is not None and resolved_on < start_date:
                raise ValueError("ResolutionDate cannot be earlier than StartDate.")
            updates.append("ResolutionDate = %s")
            parameters.append(resolved_on)
        elif resolution_status is not None and resolution_status != "RESOLVED":
            # Keep chk_investigation_resolution valid when reopening an investigation.
            updates.append("ResolutionDate = NULL")

        query = (
            "UPDATE Investigation SET "
            + ", ".join(updates)
            + " WHERE InvestigationID = %s"
        )
        parameters.append(investigation_id)

        cursor.execute(query, tuple(parameters))

        # Keep Fraud_Alert ReviewStatus synchronized on final resolution
        if effective_status == "RESOLVED":
            if effective_outcome == "CONFIRMED_FRAUD":
                cursor.execute(
                    "UPDATE Fraud_Alert SET ReviewStatus = 'CONFIRMED_FRAUD' WHERE AlertID = %s",
                    (alert_id,),
                )
            elif effective_outcome == "FALSE_POSITIVE":
                cursor.execute(
                    "UPDATE Fraud_Alert SET ReviewStatus = 'FALSE_POSITIVE' WHERE AlertID = %s",
                    (alert_id,),
                )
            elif effective_outcome == "INCONCLUSIVE":
                cursor.execute(
                    "UPDATE Fraud_Alert SET ReviewStatus = 'CLOSED' WHERE AlertID = %s",
                    (alert_id,),
                )

        connection.commit()

        return get_investigation_by_id(investigation_id)

    except Exception:
        connection.rollback()
        raise

    finally:
        if cursor is not None:
            cursor.close()
        connection.close()


def _build_investigation_filters(resolution_status=None, outcome=None):
    if (
        resolution_status is not None
        and resolution_status not in VALID_RESOLUTION_STATUSES
    ):
        raise ValueError("Invalid resolution status.")

    if outcome is not None and outcome not in VALID_OUTCOMES:
        raise ValueError("Invalid investigation outcome.")

    conditions = []
    parameters = []

    if resolution_status is not None:
        conditions.append("i.ResolutionStatus = %s")
        parameters.append(resolution_status)

    if outcome is not None:
        conditions.append("i.Outcome = %s")
        parameters.append(outcome)

    return conditions, parameters


def get_investigations(resolution_status=None, outcome=None, limit=50, offset=0):
    """Retrieve investigations with optional filters and pagination."""

    if (
        not isinstance(limit, int)
        or isinstance(limit, bool)
        or not 1 <= limit <= 500
    ):
        raise ValueError("limit must be an integer between 1 and 500.")

    if not isinstance(offset, int) or isinstance(offset, bool) or offset < 0:
        raise ValueError("offset must be a non-negative integer.")

    conditions, parameters = _build_investigation_filters(
        resolution_status=resolution_status,
        outcome=outcome,
    )

    query = """
        SELECT
            i.InvestigationID,
            i.AlertID,
            i.InvestigatorName,
            i.StartDate,
            i.ResolutionDate,
            i.Notes,
            i.Outcome,
            i.ResolutionStatus,
            a.TransactionID,
            a.RiskScoreAtAlert,
            a.AlertReason,
            a.ReviewStatus,
            t.TransactionTimestamp,
            t.Amount,
            t.SenderAccountNumber
        FROM Investigation i
        JOIN Fraud_Alert a
            ON i.AlertID = a.AlertID
        JOIN `Transaction` t
            ON a.TransactionID = t.TransactionID
    """

    if conditions:
        query += " WHERE " + " AND ".join(conditions)

    query += """
        ORDER BY i.StartDate DESC, i.InvestigationID DESC
        LIMIT %s OFFSET %s
    """

    parameters.extend([limit, offset])

    connection = get_connection()

    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute(query, tuple(parameters))
        investigations = cursor.fetchall()
        cursor.close()

        return investigations

    finally:
        connection.close()


def count_investigations(resolution_status=None, outcome=None) -> int:
    """Count total investigations matching filters."""
    conditions, parameters = _build_investigation_filters(
        resolution_status=resolution_status,
        outcome=outcome,
    )

    query = """
        SELECT COUNT(*) AS total
        FROM Investigation i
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
