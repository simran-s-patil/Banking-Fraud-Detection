"""Owner-authorized disposable test fixtures. No implicit environment or application connection."""
import argparse
from getpass import GetPassWarning, getpass
import os
import sys
import warnings

import mysql.connector

TARGET = "banking_fraud_response_test"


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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, choices=[TARGET])
    parser.add_argument("--confirm-disposable", action="store_true", required=True)
    parser.parse_args()
    if not sys.stdin.isatty():
        raise SystemExit("Interactive terminal required")
    warnings.simplefilter("error", category=GetPassWarning)
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"
    from backend.create_user import prepare_staff_account, STAFF_INSERT

    staff = []
    seen = set()
    for name, role in [("response_maker", "FRAUD_ANALYST"),
                       ("response_checker_a", "BANK_MANAGER"), ("response_checker_b", "BANK_MANAGER")]:
        value = getpass(f"New unique password for {name}: ")
        if value in seen or value != getpass("Confirm password: "):
            raise SystemExit("Passwords must match and be distinct")
        seen.add(value)
        staff.append(prepare_staff_account(name, name + "@example.invalid", value, role))
    seen.clear()
    del value
    # Owner runs this locally on the isolated Mac using a temporary fixture-only identity.
    conn = mysql.connector.connect(host="127.0.0.1", port=3306, database=TARGET, user="fr_fixture",
                                   password=getpass("Fixture operator password: "), autocommit=False)
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT DATABASE()")
            if cur.fetchone() != (TARGET,):
                raise ValueError("Wrong schema")
            cur.execute("SELECT CURRENT_USER()")
            if cur.fetchone()[0] not in ("fr_fixture@localhost", "fr_fixture@127.0.0.1"):
                raise ValueError("Wrong principal")
            cur.executemany(STAFF_INSERT, staff)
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
