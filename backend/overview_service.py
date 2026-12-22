"""Overview analytics aggregations from live MySQL tables."""

from backend.db_connection import get_connection


def get_overview_analytics() -> dict:
    """Return risk distribution, channel breakdown, alert/investigation counts, and monthly trends."""
    connection = None
    cursor = None

    try:
        connection = get_connection()
        cursor = connection.cursor(dictionary=True)

        # 1. Risk distribution
        cursor.execute(
            """
            SELECT RiskStatus, COUNT(*) AS cnt
            FROM `Transaction`
            GROUP BY RiskStatus
            """
        )
        risk_dist = {"NOT_SCORED": 0, "LOW": 0, "MEDIUM": 0, "HIGH": 0}
        for row in cursor.fetchall():
            if row["RiskStatus"] in risk_dist:
                risk_dist[row["RiskStatus"]] = int(row["cnt"])

        # 2. Channel breakdown (P2P_UPI vs CNP_ECOM)
        cursor.execute(
            """
            SELECT
                tt.TypeName AS transaction_type,
                COUNT(*) AS total_count,
                SUM(CASE WHEN t.FraudPrediction = 'FRAUDULENT' THEN 1 ELSE 0 END) AS fraudulent_count,
                SUM(CASE WHEN t.RiskStatus = 'HIGH' THEN 1 ELSE 0 END) AS high_risk_count,
                COALESCE(SUM(t.Amount), 0) AS total_amount
            FROM `Transaction` t
            JOIN TransactionType tt
                ON t.TransactionTypeID = tt.TransactionTypeID
            GROUP BY tt.TypeName
            ORDER BY tt.TypeName ASC
            """
        )
        channel_breakdown = [
            {
                "transaction_type": row["transaction_type"],
                "total_count": int(row["total_count"]),
                "fraudulent_count": int(row["fraudulent_count"] or 0),
                "high_risk_count": int(row["high_risk_count"] or 0),
                "total_amount": float(row["total_amount"] or 0),
            }
            for row in cursor.fetchall()
        ]

        # 3. Alert status breakdown
        cursor.execute(
            """
            SELECT ReviewStatus, COUNT(*) AS cnt
            FROM Fraud_Alert
            GROUP BY ReviewStatus
            """
        )
        alert_breakdown = {
            "OPEN": 0,
            "UNDER_REVIEW": 0,
            "CONFIRMED_FRAUD": 0,
            "FALSE_POSITIVE": 0,
            "CLOSED": 0,
            "total": 0,
        }
        for row in cursor.fetchall():
            status = row["ReviewStatus"]
            cnt = int(row["cnt"])
            if status in alert_breakdown:
                alert_breakdown[status] = cnt
                alert_breakdown["total"] += cnt

        # 4. Investigation status breakdown
        cursor.execute(
            """
            SELECT ResolutionStatus, COUNT(*) AS cnt
            FROM Investigation
            GROUP BY ResolutionStatus
            """
        )
        investigation_breakdown = {
            "OPEN": 0,
            "IN_PROGRESS": 0,
            "RESOLVED": 0,
            "total": 0,
        }
        for row in cursor.fetchall():
            status = row["ResolutionStatus"]
            cnt = int(row["cnt"])
            if status in investigation_breakdown:
                investigation_breakdown[status] = cnt
                investigation_breakdown["total"] += cnt

        # 5. Monthly transaction & fraud trends
        cursor.execute(
            """
            SELECT
                DATE_FORMAT(TransactionTimestamp, '%Y-%m') AS period,
                COUNT(*) AS total_count,
                SUM(CASE WHEN FraudPrediction = 'FRAUDULENT' THEN 1 ELSE 0 END) AS fraudulent_count,
                SUM(CASE WHEN FraudPrediction = 'LEGITIMATE' THEN 1 ELSE 0 END) AS legitimate_count,
                SUM(CASE WHEN RiskStatus = 'NOT_SCORED' THEN 1 ELSE 0 END) AS unscored_count,
                COALESCE(SUM(Amount), 0) AS total_amount
            FROM `Transaction`
            GROUP BY DATE_FORMAT(TransactionTimestamp, '%Y-%m')
            ORDER BY period ASC
            """
        )
        transaction_trends = [
            {
                "period": row["period"],
                "total_count": int(row["total_count"]),
                "fraudulent_count": int(row["fraudulent_count"] or 0),
                "legitimate_count": int(row["legitimate_count"] or 0),
                "unscored_count": int(row["unscored_count"] or 0),
                "total_amount": float(row["total_amount"] or 0),
            }
            for row in cursor.fetchall()
        ]

        return {
            "risk_distribution": risk_dist,
            "channel_breakdown": channel_breakdown,
            "alert_breakdown": alert_breakdown,
            "investigation_breakdown": investigation_breakdown,
            "transaction_trends": transaction_trends,
        }
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.is_connected():
            connection.close()
