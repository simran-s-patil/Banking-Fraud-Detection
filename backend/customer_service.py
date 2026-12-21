"""Customer and account search and profile services for the banking fraud backend."""

from decimal import Decimal, InvalidOperation

from backend.db_connection import get_connection

VALID_ACCOUNT_TYPES = {"Savings", "Current"}


def _build_customer_filters(
    customer_id=None,
    account_number=None,
    account_type=None,
    min_balance=None,
    max_balance=None,
    search=None,
):
    if customer_id is not None and (
        not isinstance(customer_id, int) or isinstance(customer_id, bool) or customer_id <= 0
    ):
        raise ValueError("customer_id must be a positive integer.")

    if account_number is not None and (
        not isinstance(account_number, int) or isinstance(account_number, bool) or account_number <= 0
    ):
        raise ValueError("account_number must be a positive integer.")

    if account_type is not None and account_type not in VALID_ACCOUNT_TYPES:
        raise ValueError("account_type must be 'Savings' or 'Current'.")

    min_bal_dec = None
    if min_balance is not None:
        try:
            min_bal_dec = Decimal(str(min_balance))
        except (InvalidOperation, ValueError, TypeError) as exc:
            raise ValueError("min_balance must be a valid number.") from exc
        if not min_bal_dec.is_finite() or min_bal_dec < 0:
            raise ValueError("min_balance must be non-negative.")

    max_bal_dec = None
    if max_balance is not None:
        try:
            max_bal_dec = Decimal(str(max_balance))
        except (InvalidOperation, ValueError, TypeError) as exc:
            raise ValueError("max_balance must be a valid number.") from exc
        if not max_bal_dec.is_finite() or max_bal_dec < 0:
            raise ValueError("max_balance must be non-negative.")

    if min_bal_dec is not None and max_bal_dec is not None and max_bal_dec < min_bal_dec:
        raise ValueError("max_balance must be greater than or equal to min_balance.")

    if search is not None and not isinstance(search, str):
        raise ValueError("search must be a string.")

    conditions = []
    parameters = []

    if customer_id is not None:
        conditions.append("c.CustomerID = %s")
        parameters.append(customer_id)

    if account_number is not None:
        conditions.append("a.AccountNumber = %s")
        parameters.append(account_number)

    if account_type is not None:
        conditions.append("at.TypeName = %s")
        parameters.append(account_type)

    if min_bal_dec is not None:
        conditions.append("a.Balance >= %s")
        parameters.append(min_bal_dec)

    if max_bal_dec is not None:
        conditions.append("a.Balance <= %s")
        parameters.append(max_bal_dec)

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        conditions.append(
            "(c.FirstName LIKE %s OR c.LastName LIKE %s OR CONCAT(c.FirstName, ' ', c.LastName) LIKE %s "
            "OR c.Email LIKE %s OR c.Phone LIKE %s)"
        )
        parameters.extend([pattern, pattern, pattern, pattern, pattern])

    return conditions, parameters


def search_customers(
    customer_id=None,
    account_number=None,
    account_type=None,
    min_balance=None,
    max_balance=None,
    search=None,
    limit=20,
    offset=0,
):
    """Search customers joined with their accounts using parameterized SQL."""
    if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 200:
        raise ValueError("limit must be an integer between 1 and 200.")
    if not isinstance(offset, int) or isinstance(offset, bool) or offset < 0:
        raise ValueError("offset must be a non-negative integer.")

    conditions, parameters = _build_customer_filters(
        customer_id=customer_id,
        account_number=account_number,
        account_type=account_type,
        min_balance=min_balance,
        max_balance=max_balance,
        search=search,
    )

    query = """
        SELECT
            c.CustomerID,
            c.FirstName,
            c.LastName,
            c.Email,
            c.Phone,
            a.AccountNumber,
            at.TypeName AS AccountType,
            a.Balance,
            a.AccountStatus,
            a.CreatedAt
        FROM Customer c
        JOIN Account a
            ON c.CustomerID = a.CustomerID
        JOIN AccountType at
            ON a.AccountTypeID = at.AccountTypeID
    """

    if conditions:
        query += " WHERE " + " AND ".join(conditions)

    query += """
        ORDER BY c.CustomerID DESC, a.AccountNumber ASC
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


def count_customers(
    customer_id=None,
    account_number=None,
    account_type=None,
    min_balance=None,
    max_balance=None,
    search=None,
) -> int:
    """Count total customer-account rows matching filter criteria."""
    conditions, parameters = _build_customer_filters(
        customer_id=customer_id,
        account_number=account_number,
        account_type=account_type,
        min_balance=min_balance,
        max_balance=max_balance,
        search=search,
    )

    query = """
        SELECT COUNT(*) AS total
        FROM Customer c
        JOIN Account a
            ON c.CustomerID = a.CustomerID
        JOIN AccountType at
            ON a.AccountTypeID = at.AccountTypeID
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


def get_customer_detail(customer_id: int, transaction_limit: int = 50, transaction_offset: int = 0):
    """Retrieve a customer profile, linked accounts, and associated transactions."""
    if not isinstance(customer_id, int) or isinstance(customer_id, bool) or customer_id <= 0:
        raise ValueError("customer_id must be a positive integer.")
    if (
        not isinstance(transaction_limit, int)
        or isinstance(transaction_limit, bool)
        or not 1 <= transaction_limit <= 200
    ):
        raise ValueError("transaction_limit must be an integer between 1 and 200.")
    if (
        not isinstance(transaction_offset, int)
        or isinstance(transaction_offset, bool)
        or transaction_offset < 0
    ):
        raise ValueError("transaction_offset must be a non-negative integer.")

    connection = get_connection()
    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """
            SELECT
                CustomerID,
                FirstName,
                LastName,
                DateOfBirth,
                Email,
                Phone,
                Address,
                CreatedAt
            FROM Customer
            WHERE CustomerID = %s
            """,
            (customer_id,),
        )
        customer = cursor.fetchone()
        if customer is None:
            cursor.close()
            return None

        cursor.execute(
            """
            SELECT
                a.AccountNumber,
                a.CustomerID,
                at.TypeName AS AccountType,
                a.Balance,
                a.AccountStatus,
                a.CreatedAt
            FROM Account a
            JOIN AccountType at
                ON a.AccountTypeID = at.AccountTypeID
            WHERE a.CustomerID = %s
            ORDER BY a.AccountNumber ASC
            """,
            (customer_id,),
        )
        accounts = cursor.fetchall()

        if not accounts:
            cursor.close()
            return {
                "customer": customer,
                "accounts": [],
                "transactions": [],
                "transaction_total": 0,
            }

        account_numbers = [acc["AccountNumber"] for acc in accounts]
        placeholders = ", ".join(["%s"] * len(account_numbers))

        cursor.execute(
            f"""
            SELECT COUNT(*) AS total
            FROM `Transaction` t
            WHERE t.SenderAccountNumber IN ({placeholders})
               OR t.ReceiverAccountNumber IN ({placeholders})
            """,
            tuple(account_numbers + account_numbers),
        )
        total_row = cursor.fetchone()
        transaction_total = int(total_row["total"]) if total_row else 0

        cursor.execute(
            f"""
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
            WHERE t.SenderAccountNumber IN ({placeholders})
               OR t.ReceiverAccountNumber IN ({placeholders})
            ORDER BY t.TransactionTimestamp DESC, t.TransactionID DESC
            LIMIT %s OFFSET %s
            """,
            tuple(account_numbers + account_numbers + [transaction_limit, transaction_offset]),
        )
        transactions = cursor.fetchall()
        cursor.close()

        return {
            "customer": customer,
            "accounts": accounts,
            "transactions": transactions,
            "transaction_total": transaction_total,
        }
    finally:
        connection.close()
