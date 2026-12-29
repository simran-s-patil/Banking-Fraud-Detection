"""Owner-authorized disposable test fixtures. No implicit environment or application connection."""
import argparse
from getpass import GetPassWarning, getpass
import os
import sys
import warnings

from rehearsal.guard import TARGET, connect, secret, require


def cases(cur):
    cur.execute("SELECT AccountNumber FROM Account ORDER BY AccountNumber LIMIT 2")
    accounts = [row[0] for row in cur.fetchall()]
    if len(accounts) != 2 or not all(0 < n < 2**53 for n in accounts):
        raise ValueError("Need two browser-safe synthetic senders")
    cur.execute("SELECT TransactionTypeID FROM TransactionType WHERE TypeName='P2P_UPI'")
    (kind,) = cur.fetchone()
    result = []
    for index, (sender, amount, outcome) in enumerate([
        (accounts[0], "1000.00", "CONFIRMED_FRAUD"),
        (accounts[0], "800.00", "CONFIRMED_FRAUD"),
        (accounts[0], "300.00", "FALSE_POSITIVE"),
        (accounts[1], "600.00", "CONFIRMED_FRAUD"),
    ], 1):
        cur.execute("""INSERT INTO `Transaction`
            (SenderAccountNumber,ReceiverUPIID,TransactionTypeID,Amount,Status)
            VALUES (%s,%s,%s,%s,'SUCCESS')""",
                    (sender, f"synthetic{index}@example.invalid", kind, amount))
        txn = cur.lastrowid
        cur.execute("""INSERT INTO Fraud_Alert (TransactionID,AlertReason,ReviewStatus)
                       VALUES (%s,'Synthetic response rehearsal',%s)""", (txn, outcome))
        alert = cur.lastrowid
        cur.execute("""INSERT INTO Investigation
            (AlertID,InvestigatorName,StartDate,ResolutionDate,Outcome,ResolutionStatus)
            VALUES (%s,'Synthetic Reviewer',UTC_DATE(),UTC_DATE(),%s,'RESOLVED')""", (alert, outcome))
        result.append(cur.lastrowid)
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, choices=[TARGET])
    parser.add_argument("--confirm-disposable", action="store_true", required=True)
    parser.parse_args(argv)
    if not sys.stdin.isatty():
        raise SystemExit("Interactive terminal required")
    warnings.simplefilter("error", category=GetPassWarning)
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"
    from backend.create_user import prepare_staff_account, STAFF_INSERT

    # The narrow fixture account cannot inspect routine metadata.
    from contextlib import closing
    with closing(connect("fixture_check", secret("fixture_check"))) as verifier:
        verifier.start_transaction(readonly=True)
        try:
            with verifier.cursor() as cur:
                for table, expected in [("users", 1), ("Investigation", 1), ("Transaction", 20000),
                                        ("Fraud_Alert", 25), ("Containment_Request", 0)]:
                    key = "user_id" if table == "users" else "*"
                    cur.execute(f"SELECT COUNT({key}) FROM `{table}`")
                    require(cur.fetchone() == (expected,), "Restore pre-fixture snapshot")
        finally:
            verifier.rollback()
    operator = secret("fixtures")
    accounts = []
    seen = set()
    for name, role in [("response_maker", "FRAUD_ANALYST"),
                       ("response_checker_a", "BANK_MANAGER"),
                       ("response_checker_b", "BANK_MANAGER"),
                       ("response_customer", "CUSTOMER")]:
        value = getpass(f"New unique password for {name}: ")
        if value in seen or value != getpass("Confirm password: "):
            raise SystemExit("Passwords must match and be distinct")
        seen.add(value)
        email = name + "@example.invalid"
        if role == "CUSTOMER":
            from backend.auth_service import hash_password
            from backend.password_policy import validate_password_policy

            validate_password_policy(value, username=name, email=email)
            accounts.append((name, email, hash_password(value), role))
        else:
            accounts.append(prepare_staff_account(name, email, value, role))
    seen.clear()
    del value
    # The operator uses the temporary fixture identity after runtime verification.
    conn = connect("fixtures", operator)
    try:
        conn.start_transaction()
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(request_id) FROM Containment_Request")
            require(cur.fetchone() == (0,), "Response baseline must be empty")
            cur.execute("SELECT COUNT(user_id) FROM users")
            require(cur.fetchone() == (1,), "Expected a clean restored baseline")
            cur.executemany(STAFF_INSERT, accounts)
            ids = cases(cur)
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        conn.close()
    print("Synthetic case IDs in fixture order", ids)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("Provisioning failed. Inspect the disposable target before retrying.") from None
